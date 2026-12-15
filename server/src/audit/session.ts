import type { Browser, BrowserContext, CDPSession, Page } from "playwright";
import type { AuditEvent, Lang, LogKind } from "../../../shared/types.js";
import { config } from "../config.js";
import type { AssetStore } from "../lib/assets.js";
import { rampaUserAgent } from "../lib/browser.js";
import { t, type MessageKey } from "../lib/messages.js";
import { EgressProxy } from "../lib/egress.js";
import type { NetGuard } from "../lib/netguard.js";
import { INPAGE_HELPERS } from "./inpage.js";

export interface AuditSink {
  emit(event: AuditEvent): void;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Una auditoría = un contexto de navegador aislado (sin cookies compartidas) con:
 * - filtro de red anti-SSRF y modo "solo lectura" (bloquea POST/PUT/DELETE: el agente nunca envía formularios reales),
 * - transmisión en vivo de la pantalla (CDP screencast) hacia la interfaz.
 */
export class AuditSession {
  context!: BrowserContext;
  page!: Page;
  cdp!: CDPSession;
  private lastFrameAt = 0;
  private blockedLogged = 0;
  private closed = false;
  private egress: EgressProxy | null = null;

  constructor(
    readonly lang: Lang,
    readonly sink: AuditSink,
    readonly assets: AssetStore,
    private readonly guard: NetGuard,
    readonly signal: AbortSignal,
  ) {}

  log(key: MessageKey, params: Record<string, string | number> = {}, kind: LogKind = "info"): void {
    this.sink.emit({ type: "log", text: t(this.lang, key, params), kind, at: Date.now() });
  }

  logText(text: string, kind: LogKind = "info"): void {
    this.sink.emit({ type: "log", text, kind, at: Date.now() });
  }

  async open(browser: Browser, opts: { targetUrl?: string } = {}): Promise<void> {
    // Todo el tráfico del navegador sale por el proxy de salida, que fija la IP validada (ver egress.ts).
    const targetPort = opts.targetUrl ? Number(new URL(opts.targetUrl).port) || undefined : undefined;
    this.egress = await EgressProxy.start({ guard: this.guard, extraPorts: targetPort ? [targetPort] : [], maxBytes: config.maxAuditBytes });
    this.context = await browser.newContext({
      proxy: { server: this.egress.url },
      viewport: config.viewport,
      deviceScaleFactor: 1,
      userAgent: rampaUserAgent(browser.version()),
      bypassCSP: true,
      locale: this.lang === "es" ? "es-ES" : "en-US",
      acceptDownloads: false,
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    this.context.setDefaultTimeout(10_000);
    this.context.setDefaultNavigationTimeout(config.navigationTimeoutMs);
    await this.context.route("**/*", async (route) => {
      const request = route.request();
      const url = request.url();
      const allowed = SAFE_METHODS.has(request.method()) && (await this.guard.isAllowedUrl(url));
      if (allowed) return route.continue();
      if (this.blockedLogged < 3 && request.isNavigationRequest()) {
        this.blockedLogged++;
        this.log("blockedRequest", { url: url.slice(0, 80) }, "warn");
      }
      return route.abort("blockedbyclient");
    });
    await this.newPage();
  }

  /** Abre una pestaña limpia (se usa al inicio y antes de aplicar correcciones). */
  async newPage(): Promise<void> {
    const old = this.page;
    this.page = await this.context.newPage();
    if (old) await old.close().catch(() => undefined);
    this.world = null;
    this.page.on("dialog", (d) => void d.dismiss().catch(() => undefined));
    // Ventanas emergentes (target=_blank, window.open): se cierran, la auditoría sigue en la pestaña principal.
    this.page.on("popup", (p) => void p.close().catch(() => undefined));
    // Al navegar, el mundo aislado desaparece: se vuelve a crear en la siguiente evaluación.
    this.page.on("framenavigated", (f) => {
      if (f === this.page.mainFrame()) this.world = null;
    });
    this.cdp = await this.context.newCDPSession(this.page);
    await this.startScreencast();
  }

  async goto(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: "domcontentloaded" });
    await this.page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
    await this.installHelpers();
  }

  /**
   * Todo el JavaScript de Rampa (axe, las ayudas, las mediciones) corre en un «mundo aislado», como Lighthouse:
   * ve el mismo DOM que la página, pero no su JavaScript. Así la página no puede reemplazar axe, cambiar
   * prototipos ni fingir resultados para subir su puntaje.
   */
  private world: { id: number; scripts: Set<string> } | null = null;

  private async worldContext(): Promise<{ id: number; scripts: Set<string> }> {
    if (this.world) return this.world;
    const { frameTree } = await this.cdp.send("Page.getFrameTree");
    const { executionContextId } = await this.cdp.send("Page.createIsolatedWorld", {
      frameId: frameTree.frame.id,
      worldName: "rampa",
      grantUniveralAccess: false,
    });
    this.world = { id: executionContextId, scripts: new Set() };
    return this.world;
  }

  private async evaluateIn<T>(contextId: number, expression: string): Promise<T> {
    const r = await this.cdp.send("Runtime.evaluate", { expression, contextId, returnByValue: true, awaitPromise: true, silent: true });
    if (r.exceptionDetails) {
      const detail = r.exceptionDetails.exception?.description ?? r.exceptionDetails.text;
      throw new Error(detail.split("\n")[0]);
    }
    return r.result.value as T;
  }

  /** Ejecuta un script una sola vez por mundo (las ayudas de Rampa, axe-core). */
  async ensureScript(name: string, source: string): Promise<void> {
    await this.isolated(async (world) => {
      if (world.scripts.has(name)) return;
      await this.evaluateIn(world.id, source);
      world.scripts.add(name);
    });
  }

  /** Evalúa una expresión en el mundo aislado; si la página navegó en medio, lo recrea y reintenta una vez. */
  async evaluate<T>(expression: string, needs: { name: string; source: string }[] = []): Promise<T> {
    return this.isolated(async (world) => {
      for (const s of needs) {
        if (!world.scripts.has(s.name)) {
          await this.evaluateIn(world.id, s.source);
          world.scripts.add(s.name);
        }
      }
      return this.evaluateIn<T>(world.id, expression);
    });
  }

  private async isolated<T>(fn: (world: { id: number; scripts: Set<string> }) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const world = await this.worldContext();
      try {
        return await fn(world);
      } catch (err) {
        const stale = err instanceof Error && /Cannot find context|context was destroyed|Execution context|Inspected target navigated/i.test(err.message);
        if (!stale || attempt >= 2) throw err;
        if (this.world === world) this.world = null;
      }
    }
  }

  async installHelpers(): Promise<void> {
    await this.ensureScript("helpers", INPAGE_HELPERS);
  }

  /** Evalúa una expresión JS que usa window.__rampa (en el mundo aislado, con las ayudas instaladas). */
  async run<T>(expression: string): Promise<T> {
    return this.evaluate<T>(expression, [{ name: "helpers", source: INPAGE_HELPERS }]);
  }

  private async startScreencast(): Promise<void> {
    const cdp = this.cdp;
    cdp.on("Page.screencastFrame", (frame) => {
      void cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => undefined);
      const now = Date.now();
      if (now - this.lastFrameAt < 140) return; // ~7 imágenes por segundo como máximo
      this.lastFrameAt = now;
      this.sink.emit({ type: "frame", data: `data:image/jpeg;base64,${frame.data}` });
    });
    await cdp
      .send("Page.startScreencast", { format: "jpeg", quality: 55, maxWidth: 1024, maxHeight: 640, everyNthFrame: 1 })
      .catch(() => undefined);
  }

  async screenshotPage(name: string): Promise<{ url: string; width: number; height: number }> {
    const size = await this.run<{ width: number; height: number }>("window.__rampa.docSize()");
    const height = Math.max(config.viewport.height, Math.min(size.height, config.maxPageHeight));
    await this.evaluate("window.scrollTo(0, 0)");
    const buffer = await this.page.screenshot({
      type: "jpeg",
      quality: 72,
      fullPage: true,
      clip: { x: 0, y: 0, width: config.viewport.width, height },
      animations: "disabled",
      caret: "hide",
    });
    const url = await this.assets.save(name, buffer);
    return { url, width: config.viewport.width, height };
  }

  async screenshotViewport(name: string): Promise<string> {
    const buffer = await this.page.screenshot({ type: "jpeg", quality: 70, animations: "disabled", caret: "hide" });
    return this.assets.save(name, buffer);
  }

  /** Captura reducida de lo que se ve en pantalla en este momento (para «Vívelo»). */
  async screenshotFrame(name: string, scale = 0.6): Promise<string> {
    const pos = await this.evaluate<{ x: number; y: number }>("({ x: window.scrollX, y: window.scrollY })");
    const { data } = await this.cdp.send("Page.captureScreenshot", {
      format: "jpeg",
      quality: 62,
      clip: { x: pos.x, y: pos.y, width: config.viewport.width, height: config.viewport.height, scale },
    });
    return this.assets.save(name, Buffer.from(data, "base64"));
  }

  /** Lo que pasó por el proxy de salida (bytes descargados, conexiones bloqueadas). */
  get network() {
    return this.egress?.stats ?? { bytes: 0, blocked: 0, connections: 0 };
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.context?.close().catch(() => undefined);
    await this.egress?.close().catch(() => undefined);
  }
}
