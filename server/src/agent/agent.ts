import Anthropic from "@anthropic-ai/sdk";
import type { Issue, Journey, KeyboardResult, ScreenReaderResult, Usage } from "../../../shared/types.js";
import { config, type Effort } from "../config.js";
import type { AuditSession } from "../audit/session.js";
import { findingsMessage, systemPrompt } from "./prompt.js";
import { executeTool, INPUT_SCHEMAS, narrationOf, SubmitReportInput, TOOLS, type SubmitReport, type ToolContext } from "./tools.js";

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;
type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaToolResultBlockParam = Anthropic.Beta.Messages.BetaToolResultBlockParam;
type BetaToolUseBlock = Anthropic.Beta.Messages.BetaToolUseBlock;
type StreamParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

export interface AgentInput {
  url: string;
  title: string;
  ruleIssues: Issue[];
  keyboard: KeyboardResult;
  screenReader: ScreenReaderResult;
}

export interface AgentResult {
  summary: string;
  journey: Journey;
  issues: Issue[];
  usage: Usage;
}

/** Lo mínimo que el agente necesita del SDK (permite reemplazarlo por un cliente falso en las pruebas). */
export interface AgentClient {
  beta: {
    messages: {
      stream(params: StreamParams, options?: { signal?: AbortSignal }): { finalMessage(): Promise<BetaMessage> };
    };
  };
}

export interface AgentOptions {
  client?: AgentClient;
  model?: string;
  effort?: Effort;
  maxTurns?: number;
  timeoutMs?: number;
}

export class AgentError extends Error {}

/** Haiku no tiene respaldo automático del lado del servidor; el resto de modelos actuales sí. */
function supportsServerFallback(model: string): boolean {
  return !model.startsWith("claude-haiku");
}

/**
 * Bucle del agente escrito a mano (sin framework) para controlar cada paso:
 * límite de turnos y de tiempo, narración en vivo, validación estricta de cada entrada de herramienta
 * y un historial que solo crece (requisito para conservar el razonamiento entre turnos y la caché).
 */
export async function runAgent(session: AuditSession, input: AgentInput, options: AgentOptions = {}): Promise<AgentResult> {
  const client: AgentClient = options.client ?? new Anthropic({ maxRetries: 3 });
  const model = options.model ?? config.ai.model;
  const effort = options.effort ?? config.ai.effort;
  const maxTurns = options.maxTurns ?? config.ai.maxTurns;
  const timeoutMs = options.timeoutMs ?? config.ai.timeoutMs;
  const lang = session.lang;

  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = AbortSignal.any([timeout, session.signal]);

  const screenshot = await session.page.screenshot({ type: "jpeg", quality: 70, animations: "disabled", caret: "hide" });
  const messages: BetaMessageParam[] = [
    {
      role: "user",
      content: [
        { type: "text", text: findingsMessage(input) },
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: screenshot.toString("base64") } },
      ],
    },
  ];

  const fallback = supportsServerFallback(model);
  const baseParams = {
    model,
    max_tokens: 32_000,
    system: systemPrompt(lang, maxTurns),
    tools: TOOLS,
    thinking: { type: "adaptive" as const },
    output_config: { effort },
    cache_control: { type: "ephemeral" as const },
    ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  };

  const usage: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, turns: 0 };
  const ctx: ToolContext = { session, origin: new URL(session.page.url()).origin, navigations: 0 };
  let report: SubmitReport | null = null;
  let nudged = false;
  let jsonRetries = 0;

  for (let turn = 1; turn <= maxTurns + 1 && !report; turn++) {
    if (signal.aborted) break;
    const lastTurn = turn >= maxTurns;
    if (lastTurn && !nudged) {
      nudged = true;
      appendUserText(messages, lang === "es"
        ? "Llegaste al límite de pasos. Llama a submit_report ahora con lo que encontraste."
        : "You've reached the step limit. Call submit_report now with what you found.");
    }

    let message: BetaMessage;
    try {
      message = await client.beta.messages.stream({ ...baseParams, messages } as StreamParams, { signal }).finalMessage();
      jsonRetries = 0;
    } catch (err) {
      if (signal.aborted) break;
      // Entrada de herramienta ilegible o conexión cortada: se reintenta el mismo turno. Los errores de la API se propagan.
      if (err instanceof Anthropic.APIError || jsonRetries++ >= 2) throw err;
      turn--;
      continue;
    }

    usage.turns++;
    usage.inputTokens += message.usage.input_tokens;
    usage.outputTokens += message.usage.output_tokens;
    usage.cacheReadTokens += message.usage.cache_read_input_tokens ?? 0;
    usage.cacheWriteTokens += message.usage.cache_creation_input_tokens ?? 0;

    if (message.stop_reason === "refusal") throw new AgentError("the model declined the request");

    messages.push({ role: "assistant", content: message.content });
    const toolUses = message.content.filter((b): b is BetaToolUseBlock => b.type === "tool_use");

    if (toolUses.length === 0) {
      if (!nudged) {
        nudged = true;
        appendUserText(messages, lang === "es" ? "Entrega el informe llamando a submit_report." : "Deliver the report by calling submit_report.");
        continue;
      }
      break;
    }

    const results: BetaToolResultBlockParam[] = [];
    for (const call of toolUses) {
      if (message.stop_reason === "max_tokens") {
        results.push(errorResult(call.id, "Your output was cut off (max_tokens) before this call was complete. Send it again, shorter."));
        continue;
      }
      const schema = INPUT_SCHEMAS[call.name];
      const parsed = schema?.safeParse(call.input);
      if (!schema || !parsed?.success) {
        const detail = parsed && !parsed.success ? parsed.error.issues.slice(0, 6).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : "unknown tool";
        results.push(errorResult(call.id, JSON.stringify({ INVALID_INPUT: detail })));
        continue;
      }
      const said = narrationOf(parsed.data);
      if (said) session.logText(said, "agent");

      if (call.name === "submit_report") {
        report = SubmitReportInput.parse(parsed.data);
        results.push({ type: "tool_result", tool_use_id: call.id, content: "Report received. Thank you." });
        continue;
      }
      try {
        const outcome = await executeTool(call.name, parsed.data, ctx);
        results.push({ type: "tool_result", tool_use_id: call.id, content: outcome.content, ...(outcome.isError ? { is_error: true } : {}) });
      } catch (err) {
        results.push(errorResult(call.id, `Tool failed: ${err instanceof Error ? err.message.split("\n")[0] : "error"}`));
      }
    }
    messages.push({ role: "user", content: results });
  }

  if (!report) {
    if (timeout.aborted) throw new AgentError(lang === "es" ? "se agotó el tiempo del agente" : "the agent ran out of time");
    throw new AgentError(lang === "es" ? "el agente no entregó un informe" : "the agent didn't deliver a report");
  }
  return { summary: report.summary, journey: report.journey, issues: toIssues(report), usage };
}

function appendUserText(messages: BetaMessageParam[], textContent: string): void {
  const last = messages[messages.length - 1];
  if (last?.role === "user" && Array.isArray(last.content)) {
    last.content.push({ type: "text", text: textContent });
  } else {
    messages.push({ role: "user", content: textContent });
  }
}

function errorResult(id: string, content: string): BetaToolResultBlockParam {
  return { type: "tool_result", tool_use_id: id, is_error: true, content };
}

export function toIssues(report: SubmitReport): Issue[] {
  return report.issues.map((i, n) => ({
    id: `ai-${n + 1}`,
    source: "ai" as const,
    title: i.title,
    impact: i.impact,
    personas: [...new Set(i.personas)],
    wcag: i.wcag,
    explanation: i.explanation,
    howToFix: i.how_to_fix,
    codeBefore: i.code_before,
    codeAfter: i.code_after,
    selectors: i.selectors,
    ruleIds: i.rule_ids,
    count: Math.max(1, i.selectors.length),
    boxes: [],
    patches: i.patches,
    autoFixed: false,
  }));
}
