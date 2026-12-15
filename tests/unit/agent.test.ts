/**
 * El bucle del agente contra la página real de demostración, con un cliente de Claude simulado:
 * prueba las herramientas de verdad (teclado, lector de pantalla) y el manejo de entradas inválidas,
 * sin gastar tokens ni necesitar clave de API.
 */
import type Anthropic from "@anthropic-ai/sdk";
import express from "express";
import fs from "node:fs/promises";
import type { Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuditEvent } from "../../shared/types";
import { AgentError, runAgent, type AgentClient, type AgentInput } from "../../server/src/agent/agent";
import { AuditSession } from "../../server/src/audit/session";
import { AssetStore } from "../../server/src/lib/assets";
import { NetGuard } from "../../server/src/lib/netguard";

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;
type Params = Parameters<AgentClient["beta"]["messages"]["stream"]>[0];

let browser: Browser;
let server: Server;
let port = 0;
let dataDir = "";

beforeAll(async () => {
  const app = express();
  app.use("/demo", express.static(path.resolve("server/demo-site")));
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  port = (server.address() as { port: number }).port;
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "rampa-test-"));
  browser = await chromium.launch({ executablePath: process.env.RAMPA_CHROMIUM_PATH || undefined });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await new Promise((r) => server?.close(r));
  await fs.rm(dataDir, { recursive: true, force: true });
});

function message(content: BetaMessage["content"], stop: BetaMessage["stop_reason"] = "tool_use"): BetaMessage {
  return {
    id: `msg_${Math.random().toString(36).slice(2)}`,
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 900, cache_creation_input_tokens: 100 },
  } as unknown as BetaMessage;
}

function toolUse(id: string, name: string, input: unknown) {
  return { type: "tool_use", id, name, input } as BetaMessage["content"][number];
}

/** Cliente falso: devuelve respuestas guionizadas y guarda una copia de cada petición. */
function scriptedClient(script: BetaMessage[]): AgentClient & { calls: Params[] } {
  const calls: Params[] = [];
  return {
    calls,
    beta: {
      messages: {
        stream(params) {
          calls.push(structuredClone(params));
          const next = script.shift();
          return { finalMessage: async () => (next ? next : message([{ type: "text", text: "…" } as BetaMessage["content"][number]], "end_turn")) };
        },
      },
    },
  };
}

async function openSession(events: AuditEvent[]): Promise<AuditSession> {
  const assets = new AssetStore(dataDir, `test${Date.now()}`);
  await assets.init();
  const session = new AuditSession("es", { emit: (e) => events.push(e) }, assets, new NetGuard({ allowLoopbackPort: port }), new AbortController().signal);
  await session.open(browser);
  await session.goto(`http://127.0.0.1:${port}/demo/`);
  return session;
}

const input: AgentInput = {
  url: "https://aurora.example/",
  title: "",
  ruleIssues: [],
  keyboard: { steps: [], reachedEnd: true, trapped: false, skipLink: false, unreachable: [], missingIndicator: 0 },
  screenReader: { lines: [], headings: [], landmarks: [], problems: 0, truncated: false },
};

const validReport = {
  summary: "La tienda no se puede usar sin mouse: el botón para comprar no recibe el foco.",
  journey: {
    goal: "Añadir una taza al carrito",
    outcome: "blocked",
    steps: [
      { action: "Tab por el menú", observation: "El foco no se ve en ningún enlace", ok: false },
      { action: "Buscar el botón Añadir al carrito", observation: "Es un div con onclick: el teclado no llega", ok: false },
    ],
  },
  issues: [
    {
      title: "No se puede comprar con el teclado",
      impact: "critical",
      personas: ["keyboard", "screen_reader", "keyboard"],
      wcag: ["2.1.1"],
      explanation: "Los botones de compra son divs: el teclado los salta.",
      how_to_fix: "Usa <button type=\"button\"> en lugar del div.",
      selectors: ["div.btn-cart"],
      rule_ids: ["rampa-keyboard-unreachable"],
      patches: [{ op: "set_attribute", selector: "div.btn-cart", name: "tabindex", value: "0" }],
    },
  ],
};

describe("runAgent (simulated Claude, real browser)", () => {
  it("runs real tools, rejects invalid input, and returns the validated report", async () => {
    const events: AuditEvent[] = [];
    const session = await openSession(events);
    try {
      const client = scriptedClient([
        message([
          toolUse("t1", "press_key", { key: "Tab", times: 3, narration: "Recorro el menú con Tab." }),
          toolUse("t2", "read_page", { view: "headings", narration: "Reviso los encabezados." }),
        ]),
        message([toolUse("t3", "press_key", { key: "F13", narration: "Tecla inexistente" })]),
        message([toolUse("t4", "submit_report", validReport)]),
      ]);

      const result = await runAgent(session, input, { client, model: "claude-opus-5-5", effort: "medium", maxTurns: 8, timeoutMs: 60_000 });

      // Petición: modelo, razonamiento adaptativo, caché, respaldo del servidor y herramientas con streaming de entrada.
      const first = client.calls[0] as Params & Record<string, unknown>;
      expect(first.model).toBe("claude-opus-5-5");
      expect(first.thinking).toEqual({ type: "adaptive" });
      expect(first.output_config).toEqual({ effort: "medium" });
      expect(first.cache_control).toEqual({ type: "ephemeral" });
      expect(first.betas).toEqual(["server-side-fallback-2026-07-01"]);
      expect(first.fallbacks).toBe("default");
      expect(first.tools!.every((t) => "eager_input_streaming" in t && t.eager_input_streaming === true)).toBe(true);

      // Las herramientas corrieron en el navegador real.
      const secondCall = client.calls[1].messages;
      const results = secondCall[secondCall.length - 1].content as Anthropic.Beta.Messages.BetaToolResultBlockParam[];
      const keys = JSON.stringify(results.find((r) => r.tool_use_id === "t1")!.content);
      expect(keys).toMatch(/Colecci/);
      const headings = JSON.stringify(results.find((r) => r.tool_use_id === "t2")!.content);
      expect(headings).toMatch(/Cerámica hecha a mano/);

      // La entrada inválida vuelve como error al modelo, sin ejecutarse.
      const thirdCall = client.calls[2].messages;
      const invalid = (thirdCall[thirdCall.length - 1].content as Anthropic.Beta.Messages.BetaToolResultBlockParam[])[0];
      expect(invalid.is_error).toBe(true);
      expect(JSON.stringify(invalid.content)).toMatch(/INVALID_INPUT/);

      // El historial solo crece: cada petición empieza con la anterior completa.
      expect(client.calls[2].messages.slice(0, client.calls[1].messages.length)).toEqual(client.calls[1].messages);

      // Resultado validado y normalizado.
      expect(result.journey.outcome).toBe("blocked");
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0]).toMatchObject({ id: "ai-1", source: "ai", impact: "critical", personas: ["keyboard", "screen_reader"] });
      expect(result.usage).toMatchObject({ turns: 3, inputTokens: 3600, outputTokens: 900, cacheReadTokens: 2700 });

      // La narración del agente llega a la vista en vivo.
      const said = events.filter((e) => e.type === "log" && e.kind === "agent").map((e) => (e as { text: string }).text);
      expect(said).toContain("Recorro el menú con Tab.");
    } finally {
      await session.close();
    }
  }, 60_000);

  it("nudges once for the report, then fails cleanly if none arrives", async () => {
    const session = await openSession([]);
    try {
      const client = scriptedClient([]);
      await expect(runAgent(session, input, { client, maxTurns: 4, timeoutMs: 30_000 })).rejects.toBeInstanceOf(AgentError);
      expect(client.calls).toHaveLength(2);
      const nudge = client.calls[1].messages.at(-1)!;
      expect(JSON.stringify(nudge.content)).toMatch(/submit_report/);
    } finally {
      await session.close();
    }
  }, 60_000);

  it("stops on a refusal and does not send the fallback beta to Haiku", async () => {
    const session = await openSession([]);
    try {
      const client = scriptedClient([message([], "refusal")]);
      await expect(runAgent(session, input, { client, model: "claude-haiku-5-5", maxTurns: 4, timeoutMs: 30_000 })).rejects.toThrow(/declined/);
      expect((client.calls[0] as Record<string, unknown>).betas).toBeUndefined();
    } finally {
      await session.close();
    }
  }, 60_000);
});
