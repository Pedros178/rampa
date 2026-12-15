import type { Browser, BrowserContext, CDPSession, Page } from "playwright";
import type { AuditEvent, Lang, LogKind } from "../../../shared/types.js";
import { config } from "../config.js";
import type { AssetStore } from "../lib/assets.js";
import { t, type MessageKey } from "../lib/messages.js";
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

  async open(browser: Browser): Promise<void> {
    this.context = await browser.newContext({
      viewport: config.viewport,
      deviceScaleFactor: 1,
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
    this.page.on("dialog", (d) => void d.dismiss().catch(() => undefined));
    // Ventanas emergentes (target=_blank, window.open): se cierran, la auditoría sigue en la pestaña principal.
    this.page.on("popup", (p) => void p.close().catch(() => undefined));
    this.cdp = await this.context.newCDPSession(this.page);
    await this.startScreencast();
  }

  async goto(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: "domcontentloaded" });
    await this.page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
    await this.installHelpers();
  }

  async installHelpers(): Promise<void> {
    await this.page.evaluate(INPAGE_HELPERS);
  }

  /** Evalúa una expresión JS que usa window.__rampa (reinstala las ayudas si la página navegó). */
  async run<T>(expression: string): Promise<T> {
    try {
      return (await this.page.evaluate(expression)) as T;
    } catch (err) {
      if (err instanceof Error && /__rampa/.test(err.message)) {
        await this.installHelpers();
        return (await this.page.evaluate(expression)) as T;
      }
      throw err;
    }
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
    await this.page.evaluate("window.scrollTo(0, 0)");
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
    const pos = await this.page.evaluate<{ x: number; y: number }>("({ x: window.scrollX, y: window.scrollY })");
    const { data } = await this.cdp.send("Page.captureScreenshot", {
      format: "jpeg",
      quality: 62,
      clip: { x: pos.x, y: pos.y, width: config.viewport.width, height: config.viewport.height, scale },
    });
    return this.assets.save(name, Buffer.from(data, "base64"));
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.context?.close().catch(() => undefined);
  }
}
