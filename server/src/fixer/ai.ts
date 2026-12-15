import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { AuditReport, Lang, Usage } from "../../../shared/types.js";
import type { AgentClient } from "../agent/agent.js";
import { config } from "../config.js";
import { locateElement } from "./locate.js";
import type { PendingIssue } from "./safe.js";
import type { Workspace } from "./workspace.js";

const Edits = z.object({
  edits: z.array(
    z.object({
      path: z.string().min(1).max(400),
      issue_id: z.string().min(1).max(120),
      search: z.string().min(1).max(6000),
      replace: z.string().max(12000),
      explanation: z.string().min(1).max(600),
    }),
  ),
});

const EDITS_SCHEMA = {
  type: "object",
  properties: {
    edits: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: { type: "string" },
          issue_id: { type: "string" },
          search: { type: "string" },
          replace: { type: "string" },
          explanation: { type: "string" },
        },
        required: ["path", "issue_id", "search", "replace", "explanation"],
        additionalProperties: false,
      },
    },
  },
  required: ["edits"],
  additionalProperties: false,
} as const;

const SYSTEM = `You fix web accessibility barriers directly in a website's source code. You receive barriers found by an automated audit (with the rendered HTML of affected elements) and the relevant source files.

Return exact search/replace edits:
- "search" must be copied verbatim from the file (same whitespace and quotes) and must occur exactly once in it. Include enough surrounding text to make it unique, but keep it short.
- Only edit files you were given, using the exact path shown.
- Make the smallest change that removes the barrier and keep the visual design the same. Prefer native semantic HTML (button, nav, main, header, footer, label) over ARIA when the change is local and safe; when you change an element type, also change its closing tag in the same edit and keep its classes.
- Match the framework of the file (JSX uses className, htmlFor, aria-* as strings, tabIndex={0}).
- Write alt text, labels and link text in the page's language. Base them on visible context in the code (file names, nearby headings, prices, product names). Decorative images get alt="".
- Never invent facts. If a barrier can't be fixed safely from the code you see, skip it.
- "explanation" is one short sentence, in the language requested, saying what changed and who it helps.`;

export interface AiFixResult {
  applied: number;
  rejected: { path: string; issueId: string; reason: string }[];
  usage: Usage;
}

const MAX_CONTEXT_CHARS = 150_000;

/**
 * Contenido que una corrección de accesibilidad nunca necesita agregar. La IA lee texto del sitio
 * auditado (que puede intentar darle órdenes): si una edición introduce algo de esto, se rechaza.
 * Solo cuenta lo NUEVO: si ya estaba en el fragmento original, no es obra de la edición.
 */
const UNSAFE: [string, RegExp][] = [
  ["script", /<\s*script\b/gi],
  ["javascript_url", /javascript\s*:/gi],
  ["embed", /<\s*(?:iframe|object|embed|frame|base|meta)\b/gi],
  ["srcdoc", /\bsrcdoc\s*=/gi],
  ["eval", /\b(?:eval|Function|setTimeout|setInterval)\s*\(\s*["'`]/g],
  ["new_function", /\bnew\s+Function\b/g],
  ["dynamic_import", /\bimport\s*\(/g],
  ["network", /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/g],
  ["storage", /\b(?:document\.cookie|localStorage|sessionStorage|indexedDB)\b/g],
  ["html_injection", /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/g],
  ["url", /(?:\bhttps?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}/gi],
];

function occurrences(text: string, re: RegExp): Map<string, number> {
  const found = new Map<string, number>();
  for (const m of text.matchAll(re)) found.set(m[0].toLowerCase(), (found.get(m[0].toLowerCase()) ?? 0) + 1);
  return found;
}

/** Devuelve el motivo si la edición agrega contenido peligroso que no estaba en el fragmento original. */
export function unsafeEdit(search: string, replace: string): string | null {
  for (const [name, re] of UNSAFE) {
    const before = occurrences(search, re);
    for (const [token, n] of occurrences(replace, re)) if (n > (before.get(token) ?? 0)) return `unsafe_${name}`;
  }
  return null;
}

/** Elementos afectados por un problema, como HTML del DOM. */
function elementsOf(report: AuditReport, p: PendingIssue): string[] {
  const out: string[] = [];
  for (const v of report.axe) if (p.issue.ruleIds.includes(v.id)) for (const n of v.nodes.slice(0, 6)) out.push(n.html);
  if (p.issue.id === "rampa-keyboard-unreachable") for (const u of report.keyboard?.unreachable.slice(0, 6) ?? []) out.push(u.html);
  if (!out.length && p.issue.codeBefore) out.push(p.issue.codeBefore);
  return out.map((h) => (h.length > 500 ? `${h.slice(0, 499)}…` : h));
}

/**
 * Pide a Claude ediciones exactas para las barreras que Rampa no corrige sola (textos alternativos,
 * nombres de botones, estructura…). Cada edición se valida antes de aplicarla: el fragmento debe
 * existir una sola vez en un archivo que se le mostró.
 */
export async function aiFixes(
  ws: Workspace,
  report: AuditReport,
  pending: PendingIssue[],
  options: { client?: AgentClient; model?: string; signal?: AbortSignal; mainHtml?: string; mainCss?: string } = {},
): Promise<AiFixResult> {
  const lang: Lang = report.lang;
  const usage: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, turns: 0 };
  const todo = pending.slice(0, 14);
  if (!todo.length) return { applied: 0, rejected: [], usage };

  // Archivos relevantes: donde están los elementos afectados, más la página y la hoja principales.
  const files = new Set<string>();
  const issuesText: string[] = [];
  for (const p of todo) {
    const els = elementsOf(report, p);
    for (const html of els) {
      const tag = locateElement(ws, html);
      if (tag) files.add(tag.file);
    }
    issuesText.push(
      [
        `### ${p.issue.id} — ${p.issue.title} (WCAG ${p.issue.wcag.join(", ") || "—"}, ${p.issue.impact})`,
        p.issue.explanation,
        `How to fix: ${p.issue.howToFix}`,
        els.length ? `Affected elements (rendered HTML):\n${els.map((h) => `- ${h}`).join("\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }
  if (options.mainHtml) files.add(options.mainHtml);
  if (options.mainCss) files.add(options.mainCss);

  let budget = MAX_CONTEXT_CHARS;
  const shown: string[] = [];
  const sources: string[] = [];
  for (const rel of files) {
    const f = ws.get(rel);
    if (!f || f.text.length > budget) continue;
    budget -= f.text.length;
    shown.push(rel);
    sources.push(`<file path="${rel}">\n${f.text}\n</file>`);
  }
  if (!sources.length) return { applied: 0, rejected: todo.map((p) => ({ path: "", issueId: p.issue.id, reason: "source_not_found" })), usage };

  const prompt = [
    `Website: ${report.url}. Page language: ${report.lang === "es" ? "Spanish" : "English"}. Write explanations in ${lang === "es" ? "Spanish" : "English"}.`,
    "",
    "## Barriers still present",
    issuesText.join("\n\n"),
    "",
    "## Source files",
    sources.join("\n\n"),
  ].join("\n");

  const client: AgentClient = options.client ?? new Anthropic({ maxRetries: 2 });
  const model = options.model ?? config.ai.model;
  const fallback = !model.startsWith("claude-haiku");
  const params = {
    model,
    max_tokens: 16000,
    system: SYSTEM,
    thinking: { type: "adaptive" as const },
    output_config: { effort: config.ai.effort, format: { type: "json_schema" as const, schema: EDITS_SCHEMA } },
    messages: [{ role: "user" as const, content: prompt }],
    ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  };
  const message = await client.beta.messages.stream(params, { signal: options.signal }).finalMessage();
  const u = message.usage;
  Object.assign(usage, {
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    turns: 1,
  });
  if (message.stop_reason === "refusal") throw new Error(lang === "es" ? "el modelo rechazó la solicitud" : "the model declined the request");
  if (message.stop_reason === "max_tokens") throw new Error(lang === "es" ? "respuesta incompleta" : "incomplete response");
  const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const parsed = Edits.parse(JSON.parse(text));

  const known = new Set(todo.map((p) => p.issue.id));
  const allowed = new Set(shown);
  let applied = 0;
  const rejected: AiFixResult["rejected"] = [];
  for (const e of parsed.edits) {
    if (!allowed.has(e.path)) {
      rejected.push({ path: e.path, issueId: e.issue_id, reason: "file_not_shown" });
      continue;
    }
    if (!known.has(e.issue_id)) {
      rejected.push({ path: e.path, issueId: e.issue_id, reason: "unknown_issue" });
      continue;
    }
    const unsafe = unsafeEdit(e.search, e.replace);
    if (unsafe) {
      rejected.push({ path: e.path, issueId: e.issue_id, reason: unsafe });
      continue;
    }
    const r = ws.replaceOnce(e.path, e.search, e.replace, { issueId: e.issue_id, summary: e.explanation.trim(), origin: "ai" });
    if (r.ok) applied++;
    else rejected.push({ path: e.path, issueId: e.issue_id, reason: r.reason });
  }
  return { applied, rejected, usage };
}
