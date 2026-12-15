// La configuración se lee al importar: se fija antes de cargar la app.
process.env.RAMPA_AI = "1";
process.env.RAMPA_TRUST_PROXY = "1";
process.env.RAMPA_LIMIT_AI_PER_DAY = "1";
process.env.RAMPA_LIMIT_AI_GLOBAL_PER_DAY = "2";
process.env.RAMPA_LIMIT_RULES_PER_DAY = "2";

import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let server: Server;
let base = "";

beforeAll(async () => {
  const { createApp } = await import("../../server/src/app");
  const { JobQueue } = await import("../../server/src/jobs/queue");
  // Cola sin trabajadores: las auditorías quedan en espera y no abren ningún navegador.
  const { app } = createApp({ queue: new JobQueue(0, 100) });
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

afterAll(() => new Promise<void>((r) => server.close(() => r())));

async function audit(ip: string) {
  const res = await fetch(`${base}/api/audits`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ url: "demo", lang: "es", useAI: true }),
  });
  return { status: res.status, body: (await res.json()) as { mode?: string; notice?: string } };
}

describe("daily limits", () => {
  it("gives each visitor their AI audits, then falls back to rules mode", async () => {
    expect((await audit("203.0.113.1")).body).toMatchObject({ mode: "ai" });
    expect((await audit("203.0.113.1")).body).toMatchObject({ mode: "rules", notice: "ai_limit" });
  });

  it("stops AI for everyone once the global daily cap is reached", async () => {
    expect((await audit("203.0.113.2")).body).toMatchObject({ mode: "ai" });
    // Tope global (2) alcanzado: un visitante nuevo ya no recibe IA.
    expect((await audit("203.0.113.3")).body).toMatchObject({ mode: "rules", notice: "ai_global_limit" });
  });

  it("refuses with 429 when the visitor also used up rules-mode audits", async () => {
    expect((await audit("203.0.113.3")).status).toBe(202);
    expect((await audit("203.0.113.3")).status).toBe(429);
  });
});
