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
import type { AuditEvent, AuditReport, IndexResult, IndexSummary } from "../../shared/types";

let server: ChildProcess;
let base = "";
let dataDir = "";
let browser: Browser;
const ADMIN_TOKEN = "e2e-admin-token-0123456789";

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
    env: {
      ...process.env,
      PORT: String(port),
      RAMPA_DATA_DIR: dataDir,
      ANTHROPIC_API_KEY: "",
      RAMPA_LIMIT_RULES_PER_DAY: "50",
      // El índice se lanza a mano en su prueba (así no compite con las demás auditorías).
      RAMPA_INDEX_AUTORUN: "0",
      RAMPA_ADMIN_TOKEN: ADMIN_TOKEN,
    },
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
    expect(phases).toEqual(["load", "rules", "keyboard", "screenreader", "vision", "adapt", "agent", "fixes", "report"]);
    expect(events.some((e) => e.type === "frame")).toBe(true);
    expect(events.some((e) => e.type === "focus" && !e.visible)).toBe(true);

    const report = (await (await fetch(`${base}/api/reports/${id}`)).json()) as AuditReport;
    const ruleIds = new Set(report.issues.flatMap((i) => i.ruleIds));
    // Las barreras plantadas en la tienda de demostración se detectan todas.
    for (const rule of [
      "image-alt",
      "button-name",
      "color-contrast",
      "html-has-lang",
      "document-title",
      "meta-viewport",
      "rampa-focus-visible",
      "rampa-keyboard-unreachable",
      "rampa-generic-link",
      "rampa-bad-alt",
      "rampa-reflow",
      "rampa-text-spacing",
      "rampa-reading-level",
      "target-size",
    ]) {
      expect(ruleIds.has(rule), rule).toBe(true);
    }
    expect(report.scoreBefore.value).toBeLessThan(40);
    expect(report.scoreAfter.value).toBeGreaterThan(report.scoreBefore.value);
    expect(report.issues.some((i) => i.resolvedAfter === true)).toBe(true);
    expect(report.keyboard.unreachable.length).toBeGreaterThan(0);
    expect(report.screenReader.problems).toBeGreaterThan(0);
    expect(report.vision).toHaveLength(6);

    // Zoom al 400 %: el CSS que propone Rampa se probó en la página y elimina el scroll horizontal.
    expect(report.adapt?.reflow.overflowPx).toBeGreaterThan(0);
    expect(report.adapt?.reflow.after).toMatchObject({ overflowPx: 0, clipped: 0 });
    expect(report.adapt?.touch.counts.fail).toBeGreaterThan(0);
    // Vívelo: con teclado no se puede comprar; con las correcciones, sí.
    expect(report.experience?.before.outcome).toBe("blocked");
    expect(report.experience?.after?.outcome).toBe("success");

    // Insignia para el README.
    const badge = await fetch(`${base}/api/reports/${id}/badge.svg`);
    expect(badge.headers.get("content-type")).toContain("image/svg+xml");
    expect(await badge.text()).toContain(`${report.scoreBefore.value} · ${report.scoreBefore.grade}`);

    // Tarjeta para compartir: el enlace del informe muestra su puntaje al pegarlo en redes y chats.
    const card = await fetch(`${base}/api/reports/${id}/assets/card.png`);
    expect(card.headers.get("content-type")).toBe("image/png");
    expect((await card.arrayBuffer()).byteLength).toBeGreaterThan(10_000);
    const shared = await (await fetch(`${base}/a/${id}`)).text();
    expect(shared).toContain(`/api/reports/${id}/assets/card.png" />`);
    expect(shared).toContain(`${report.scoreBefore.value}/100 (${report.scoreBefore.grade})`);
    expect(shared).toContain('<meta name="robots" content="noindex, nofollow" />');

    // Las imágenes del informe existen y no se puede salir de la carpeta del informe.
    expect((await fetch(`${base}${report.page.before}`)).headers.get("content-type")).toBe("image/jpeg");
    expect((await fetch(`${base}/api/reports/${id}/assets/..%2F..%2Fpackage.json`)).status).toBe(404);
  });
});

describe("Índice público", () => {
  it("protects the run endpoint with the admin token", async () => {
    const run = (token?: string) =>
      fetch(`${base}/api/index/muestra/run`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: "{}" });
    expect((await run()).status).toBe(401);
    expect((await run("wrong-token")).status).toBe(401);
    const missing = await fetch(`${base}/api/index/no-existe/run`, { method: "POST", headers: { authorization: `Bearer ${ADMIN_TOKEN}` } });
    expect(missing.status).toBe(404);
  });

  it("audits the sample set and ranks the three versions of the store", async () => {
    const list = (await (await fetch(`${base}/api/index`)).json()) as IndexSummary[];
    expect(list.map((s) => s.set.id)).toContain("muestra");

    const res = await fetch(`${base}/api/index/muestra/run`, { method: "POST", headers: { authorization: `Bearer ${ADMIN_TOKEN}` } });
    expect(res.status).toBe(202);
    let index: IndexResult | null = null;
    for (let i = 0; i < 300; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      index = (await (await fetch(`${base}/api/index/muestra`)).json()) as IndexResult;
      if (index.stats && !index.running) break;
    }
    expect(index?.stats?.audited).toBe(3);
    const scores = Object.fromEntries(index!.entries.map((e) => [e.url, e.score ?? -1]));
    // Original < después de «rampa fix» < corregida por completo.
    expect(scores["demo"]).toBeLessThan(scores["demo:/a-medias/"]);
    expect(scores["demo:/a-medias/"]).toBeLessThan(scores["demo:/mejorada/"]);
    expect(scores["demo:/mejorada/"]).toBeGreaterThanOrEqual(90);
    expect(index!.stats!.keyboardBlocked).toBeGreaterThanOrEqual(1);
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
    for (const name of [
      "Live it: walk in their shoes",
      "Where to start",
      "What your page sounds like with a screen reader",
      "The keyboard path",
      "How other people see your page",
      "Zoom, reading and motor",
      "Before and after the fixes",
      "Fix it in your code",
      "Technical details",
    ]) {
      expect(await page.getByRole("heading", { name }).count(), name).toBe(1);
    }
    expect(await page.getByRole("article").count()).toBeGreaterThan(8);

    // Filtrar por persona deja solo los problemas que la afectan.
    const all = await page.getByRole("article").count();
    await page.getByRole("button", { name: /Keyboard only/ }).click();
    const filtered = await page.getByRole("article").count();
    expect(filtered).toBeGreaterThan(0);
    expect(filtered).toBeLessThan(all);

    // Plan de acción: hoja de cálculo y declaración de accesibilidad, generadas en el navegador.
    const csv = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download CSV" }).click();
    const file = await csv;
    expect(file.suggestedFilename()).toMatch(/^rampa-.+\.csv$/);
    const rows = (await fs.readFile(await file.path(), "utf8")).trim().split("\r\n");
    expect(rows[0]).toContain("Priority,Severity,Problem");
    const shown = (await (await fetch(`${base}/api/reports/${page.url().split("/a/")[1]}`)).json()) as AuditReport;
    expect(rows.length).toBe(shown.issues.length + 1);
    await page.getByRole("button", { name: "Accessibility statement" }).click();
    await page.getByLabel("Organization (optional)").fill("Test City Hall");
    const preview = await page.getByRole("region", { name: "Statement preview" }).textContent();
    expect(preview).toContain("Test City Hall is committed to making");
    expect(preview).toContain("**Partially conformant**");

    // Volver a auditar: el informe nuevo se compara con el anterior de la misma página.
    const firstUrl = page.url();
    await page.getByRole("button", { name: "Audit again" }).click();
    await page.waitForURL((u) => u.href !== firstUrl && /\/a\/[A-Za-z0-9_-]+$/.test(u.pathname));
    await page.getByRole("heading", { name: "Issues found" }).waitFor({ timeout: 120_000 });
    expect(await page.getByText("Your previous audit of this page").count()).toBe(1);
    expect(await page.getByText("same score").count()).toBe(1);

    // Quien creó el informe puede borrarlo del servidor (con confirmación).
    const secondId = new URL(page.url()).pathname.split("/a/")[1];
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Delete report" }).click();
    await page.waitForURL((u) => u.pathname === "/");
    expect((await fetch(`${base}/api/reports/${secondId}`)).status).toBe(404);

    // La portada muestra los informes recientes de este navegador (el borrado ya no), y se pueden quitar.
    await page.goto(base);
    await page.getByRole("heading", { name: "Your recent reports" }).waitFor();
    expect(await page.locator("section[aria-labelledby=recent-title] li").count()).toBe(1);
    await page.getByRole("button", { name: "Clear history" }).click();
    expect(await page.getByRole("heading", { name: "Your recent reports" }).count()).toBe(0);
    expect(errors).toEqual([]);
    await page.close();
  });

  it("Rampa's own interface passes axe-core (WCAG 2.2 AA)", async () => {
    // bypassCSP: la política de Rampa no permite scripts en línea y axe se inyecta así.
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, bypassCSP: true });
    await page.goto(base);
    expect(await axeViolations(page)).toEqual([]);

    // Un informe auditado desde la web (los del índice usan direcciones internas como «demo:/mejorada/»).
    const reports: string[] = [];
    for (const dir of await fs.readdir(path.join(dataDir, "reports"))) {
      const r = JSON.parse(await fs.readFile(path.join(dataDir, "reports", dir, "report.json"), "utf8").catch(() => "{}")) as Partial<AuditReport>;
      if (r.url?.startsWith("http")) reports.push(dir);
    }
    await page.goto(`${base}/a/${reports[0]}`);
    await page.getByRole("heading", { name: /Problemas encontrados|Issues found/ }).waitFor();
    expect(await axeViolations(page)).toEqual([]);
    // Con el panel de la declaración abierto (formulario y vista previa desplazable).
    await page.getByRole("button", { name: /Declaración de accesibilidad|Accessibility statement/ }).click();
    expect(await axeViolations(page)).toEqual([]);
    // La portada con la lista de informes recientes.
    await page.goto(base);
    await page.getByRole("heading", { name: /Tus informes recientes|Your recent reports/ }).waitFor();
    expect(await axeViolations(page)).toEqual([]);

    await page.goto(`${base}/indice`);
    await page.getByRole("heading", { level: 1 }).waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await page.goto(`${base}/indice/muestra`);
    await page.getByRole("region", { name: /Ranking/ }).waitFor();
    expect(await axeViolations(page)).toEqual([]);

    for (const route of ["/metodologia", "/privacidad"]) {
      await page.goto(`${base}${route}`);
      await page.getByRole("heading", { level: 1 }).waitFor();
      expect(await page.getByRole("heading", { level: 2 }).count(), route).toBeGreaterThan(2);
      expect(await axeViolations(page), route).toEqual([]);
    }
    await page.close();
  });
});
