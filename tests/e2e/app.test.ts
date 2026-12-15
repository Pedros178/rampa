/**
 * De punta a punta: levanta el servidor compilado (npm run build), audita la tienda de demostración
 * por la API y por la interfaz, y comprueba que la propia interfaz de Rampa pasa axe-core.
 */
import axe from "axe-core";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuditEvent, AuditReport } from "../../shared/types";

let server: ChildProcess;
let base = "";
let dataDir = "";
let browser: Browser;

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

beforeAll(async () => {
  await fs.access("dist/server/src/index.js").catch(() => {
    throw new Error("Run `npm run build` first (npm run test:e2e does it for you).");
  });
  const port = await freePort();
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "rampa-e2e-"));
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["dist/server/src/index.js"], {
    env: { ...process.env, PORT: String(port), RAMPA_DATA_DIR: dataDir, ANTHROPIC_API_KEY: "", RAMPA_LIMIT_RULES_PER_DAY: "50" },
    stdio: "inherit",
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/api/health`).then((r) => r.ok).catch(() => false)) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  browser = await chromium.launch({ executablePath: process.env.RAMPA_CHROMIUM_PATH || undefined });
});

afterAll(async () => {
  await browser?.close();
  server?.kill("SIGTERM");
  await fs.rm(dataDir, { recursive: true, force: true });
});

/** Lee el flujo SSE hasta "done" o "error". */
async function collectEvents(id: string): Promise<AuditEvent[]> {
  const res = await fetch(`${base}/api/audits/${id}/events`);
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  const events: AuditEvent[] = [];
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const data = chunk.split("\n").find((l) => l.startsWith("data: "));
      if (!data) continue;
      const event = JSON.parse(data.slice(6)) as AuditEvent;
      events.push(event);
      if (event.type === "done" || event.type === "error") {
        await reader.cancel();
        return events;
      }
    }
  }
  return events;
}

async function axeViolations(page: Page) {
  await page.addScriptTag({ content: axe.source });
  return page.evaluate(async () => {
    const result = await (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    });
    return result.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 3) }));
  });
}

describe("API", () => {
  it("rejects private and malformed addresses before doing any work", async () => {
    for (const url of ["http://127.0.0.1:22", "http://169.254.169.254/latest", "file:///etc/passwd", "localhost"]) {
      const res = await fetch(`${base}/api/audits`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, lang: "en" }) });
      expect(res.status, url).toBe(400);
    }
  });

  it("serves security headers", async () => {
    const res = await fetch(`${base}/`);
    expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("audits the demo shop end to end and stores a consistent report", async () => {
    const res = await fetch(`${base}/api/audits`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: "demo", lang: "es" }) });
    expect(res.status).toBe(202);
    const { id, mode } = (await res.json()) as { id: string; mode: string };
    expect(mode).toBe("rules");

    const events = await collectEvents(id);
    expect(events.at(-1)).toEqual({ type: "done", reportId: id });
    const phases = events.filter((e) => e.type === "phase" && e.state !== "start").map((e) => (e as { phase: string }).phase);
    expect(phases).toEqual(["load", "rules", "keyboard", "screenreader", "vision", "agent", "fixes", "report"]);
    expect(events.some((e) => e.type === "frame")).toBe(true);
    expect(events.some((e) => e.type === "focus" && !e.visible)).toBe(true);

    const report = (await (await fetch(`${base}/api/reports/${id}`)).json()) as AuditReport;
    const ruleIds = new Set(report.issues.flatMap((i) => i.ruleIds));
    // Las barreras plantadas en la tienda de demostración se detectan todas.
    for (const rule of ["image-alt", "button-name", "color-contrast", "html-has-lang", "document-title", "meta-viewport", "rampa-focus-visible", "rampa-keyboard-unreachable", "rampa-generic-link", "rampa-bad-alt"]) {
      expect(ruleIds.has(rule), rule).toBe(true);
    }
    expect(report.scoreBefore.value).toBeLessThan(40);
    expect(report.scoreAfter.value).toBeGreaterThan(report.scoreBefore.value);
    expect(report.issues.some((i) => i.resolvedAfter === true)).toBe(true);
    expect(report.keyboard.unreachable.length).toBeGreaterThan(0);
    expect(report.screenReader.problems).toBeGreaterThan(0);
    expect(report.vision).toHaveLength(6);

    // Las imágenes del informe existen y no se puede salir de la carpeta del informe.
    expect((await fetch(`${base}${report.page.before}`)).headers.get("content-type")).toBe("image/jpeg");
    expect((await fetch(`${base}/api/reports/${id}/assets/..%2F..%2Fpackage.json`)).status).toBe(404);
  });
});

describe("UI", () => {
  it("runs an audit from the home page and shows the full report", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(base);
    await page.getByRole("button", { name: /sample shop/i }).click();
    await page.waitForURL(/\/a\/[A-Za-z0-9_-]+$/);
    await page.getByRole("heading", { name: "Issues found" }).waitFor({ timeout: 120_000 });
    for (const name of ["What your page sounds like with a screen reader", "The keyboard path", "How other people see your page", "Before and after the fixes", "Technical details"]) {
      expect(await page.getByRole("heading", { name }).count(), name).toBe(1);
    }
    expect(await page.getByRole("article").count()).toBeGreaterThan(8);

    // Filtrar por persona deja solo los problemas que la afectan.
    const all = await page.getByRole("article").count();
    await page.getByRole("button", { name: /Keyboard only/ }).click();
    const filtered = await page.getByRole("article").count();
    expect(filtered).toBeGreaterThan(0);
    expect(filtered).toBeLessThan(all);
    expect(errors).toEqual([]);
    await page.close();
  });

  it("Rampa's own interface passes axe-core (WCAG 2.2 AA)", async () => {
    // bypassCSP: la política de Rampa no permite scripts en línea y axe se inyecta así.
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, bypassCSP: true });
    await page.goto(base);
    expect(await axeViolations(page)).toEqual([]);

    const reports = await fs.readdir(path.join(dataDir, "reports"));
    await page.goto(`${base}/a/${reports[0]}`);
    await page.getByRole("heading", { name: /Problemas encontrados|Issues found/ }).waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await page.close();
  });
});
