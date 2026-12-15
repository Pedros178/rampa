import express, { type NextFunction, type Request, type Response } from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { AuditEvent, AuditReport, IndexResult, IndexSummary, PublicConfig } from "../../shared/types.js";
import { runAudit } from "./audit/runAudit.js";
import { config } from "./config.js";
import { ASSET_NAME, REPORT_ID } from "./lib/assets.js";
import { badgeSvg } from "./lib/badge.js";
import { getBrowser } from "./lib/browser.js";
import { newId } from "./lib/ids.js";
import { NetGuard, normalizeUrl, UrlRejectedError, type Resolver } from "./lib/netguard.js";
import { DailyLimiter } from "./lib/rateLimit.js";
import { JobQueue } from "./jobs/queue.js";
import { isRunning, readIndex, runIndex } from "./index/runner.js";
import { getSet, loadSets, setInfo } from "./index/sets.js";


const CreateAudit = z.object({
  url: z.string().min(1).max(2048),
  lang: z.enum(["es", "en"]).default("es"),
  useAI: z.boolean().default(true),
});

export const DEMO_KEYWORD = "demo";

const ERRORS = {
  es: {
    invalid: "Esa dirección no parece válida.",
    protocol: "Solo se pueden auditar páginas http o https.",
    credentials: "La dirección no puede incluir usuario y contraseña.",
    private: "Por seguridad no se pueden auditar direcciones internas o privadas.",
    unresolvable: "No encontramos ese sitio. Revisa la dirección.",
    busy: "Hay muchas auditorías en curso. Inténtalo en unos minutos.",
    limit: "Llegaste al límite diario de auditorías. Vuelve mañana.",
    notFound: "No encontramos esa auditoría.",
  },
  en: {
    invalid: "That address doesn't look valid.",
    protocol: "Only http or https pages can be audited.",
    credentials: "The address can't include a username and password.",
    private: "For safety, internal or private addresses can't be audited.",
    unresolvable: "We couldn't find that site. Check the address.",
    busy: "Lots of audits are running. Try again in a few minutes.",
    limit: "You've reached the daily audit limit. Come back tomorrow.",
    notFound: "We couldn't find that audit.",
  },
};

export function createApp(deps: { queue?: JobQueue; limiter?: DailyLimiter; resolver?: Resolver } = {}) {
  const app = express();
  const queue = deps.queue ?? new JobQueue(config.maxConcurrent, config.maxQueue);
  const limiter = deps.limiter ?? new DailyLimiter();
  if (config.trustProxy) app.set("trust proxy", config.trustProxy);
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    if (!req.path.startsWith("/demo")) {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'",
      );
    }
    next();
  });
  app.use(express.json({ limit: "10kb" }));

  // Sitio de demostración (a propósito, con muchos problemas de accesibilidad).
  app.use("/demo", express.static(config.demoDir, { maxAge: "1h" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/config", (_req, res) => {
    const body: PublicConfig = {
      aiEnabled: config.ai.apiKeyPresent,
      model: config.ai.apiKeyPresent ? config.ai.model : null,
      limits: { aiPerDay: config.limitAiPerDay, rulesPerDay: config.limitRulesPerDay },
      demoPath: "/demo/",
    };
    res.json(body);
  });

  app.post("/api/audits", async (req: Request, res: Response) => {
    const parsed = CreateAudit.safeParse(req.body);
    const lang = parsed.success ? parsed.data.lang : "es";
    if (!parsed.success) return res.status(400).json({ error: ERRORS[lang].invalid });
    const { url: rawUrl } = parsed.data;

    let displayUrl: string;
    let navigateUrl: string;
    let guard: NetGuard;
    if (rawUrl.trim().toLowerCase() === DEMO_KEYWORD) {
      displayUrl = `${req.protocol}://${req.get("host")}/demo/`;
      navigateUrl = `http://127.0.0.1:${config.port}/demo/`;
      guard = new NetGuard({ allowLoopbackPort: config.port, resolver: deps.resolver });
    } else {
      try {
        const url = normalizeUrl(rawUrl);
        guard = new NetGuard({ resolver: deps.resolver });
        if (!(await guard.isAllowedUrl(url.href))) throw new UrlRejectedError("private");
        displayUrl = navigateUrl = url.href;
      } catch (err) {
        const code = err instanceof UrlRejectedError ? err.code : "invalid";
        return res.status(400).json({ error: ERRORS[lang][code] });
      }
    }

    if (queue.isFull()) return res.status(503).json({ error: ERRORS[lang].busy });

    const ip = req.ip ?? "unknown";
    let useAI = parsed.data.useAI && config.ai.apiKeyPresent;
    let notice: string | undefined;
    if (useAI && limiter.remaining("ai:global", config.limitAiGlobalPerDay) === 0) {
      useAI = false;
      notice = "ai_global_limit";
    } else if (useAI && !limiter.take(`ai:${ip}`, config.limitAiPerDay)) {
      useAI = false;
      notice = "ai_limit";
    } else if (useAI) {
      limiter.take("ai:global", config.limitAiGlobalPerDay);
    }
    if (!useAI && !limiter.take(`rules:${ip}`, config.limitRulesPerDay)) {
      return res.status(429).json({ error: ERRORS[lang].limit });
    }

    const id = newId();
    const job = queue.enqueue(id, async (job) => {
      const sink = { emit: (event: AuditEvent) => queue.emit(job, event) };
      const timer = setTimeout(() => job.controller.abort(), config.auditTimeoutMs);
      try {
        const browser = await getBrowser();
        await runAudit(browser, { id, url: displayUrl, navigateUrl, lang, useAI, sink, guard, signal: job.controller.signal });
        job.status = "done";
        queue.emit(job, { type: "done", reportId: id });
      } catch (err) {
        job.status = "error";
        const message = job.controller.signal.aborted
          ? lang === "es" ? "La auditoría tardó demasiado y se detuvo." : "The audit took too long and was stopped."
          : err instanceof Error ? err.message.split("\n")[0].slice(0, 240) : "error";
        queue.emit(job, { type: "error", message });
      } finally {
        clearTimeout(timer);
      }
    });
    queue.emit(job, { type: "meta", url: displayUrl, mode: useAI ? "ai" : "rules" });
    res.status(202).json({ id, mode: useAI ? "ai" : "rules", notice });
  });

  app.get("/api/audits/:id/events", async (req, res) => {
    const id = String(req.params.id);
    const job = queue.get(id);
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    const send = (event: AuditEvent) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    if (!job) {
      if (REPORT_ID.test(id) && fs.existsSync(reportPath(id))) send({ type: "done", reportId: id });
      else send({ type: "error", message: "not_found" });
      return res.end();
    }
    for (const event of job.history) send(event);
    if (job.lastFrame && job.status === "running") send(job.lastFrame);
    if (job.status === "done" || job.status === "error") return res.end();
    const unsubscribe = queue.subscribe(job, (event) => {
      send(event);
      if (event.type === "done" || event.type === "error") res.end();
    });
    const heartbeat = setInterval(() => res.write(": ping\n\n"), 15_000);
    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  app.get("/api/reports/:id", async (req, res) => {
    const id = String(req.params.id);
    if (!REPORT_ID.test(id)) return res.status(404).json({ error: "not_found" });
    try {
      const raw = await fsp.readFile(reportPath(id), "utf8");
      res.setHeader("Cache-Control", "public, max-age=300");
      res.type("application/json").send(raw);
    } catch {
      res.status(404).json({ error: "not_found" });
    }
  });

  // Insignia para el README: ![accesibilidad](https://tu-rampa/api/reports/<id>/badge.svg)
  app.get("/api/reports/:id/badge.svg", async (req, res) => {
    const id = String(req.params.id);
    const lang = req.query.lang === "en" ? "en" : req.query.lang === "es" ? "es" : null;
    res.type("image/svg+xml");
    res.setHeader("Cache-Control", "public, max-age=300");
    if (!REPORT_ID.test(id)) return res.status(404).send(badgeSvg(null, lang ?? "es"));
    try {
      const report = JSON.parse(await fsp.readFile(reportPath(id), "utf8")) as AuditReport;
      res.send(badgeSvg(report.scoreBefore, lang ?? report.lang));
    } catch {
      res.status(404).send(badgeSvg(null, lang ?? "es"));
    }
  });

  // Índice público de accesibilidad: rankings de conjuntos de sitios (server/index-sets).
  app.get("/api/index", (_req, res) => {
    const body: IndexSummary[] = loadSets().map((s) => {
      const r = readIndex(s.id);
      return {
        set: setInfo(s),
        sites: s.sites.length,
        updatedAt: r?.updatedAt ?? null,
        stats: r?.stats ?? null,
        running: r?.running && isRunning(s.id) ? r.running : undefined,
      };
    });
    res.setHeader("Cache-Control", "no-cache");
    res.json(body);
  });

  app.get("/api/index/:set", (req, res) => {
    const set = getSet(String(req.params.set));
    if (!set) return res.status(404).json({ error: "not_found" });
    const r = readIndex(set.id);
    const body: IndexResult = r
      ? { ...r, set: setInfo(set), running: r.running && isRunning(set.id) ? r.running : undefined }
      : { set: setInfo(set), updatedAt: null, entries: [], stats: null };
    res.setHeader("Cache-Control", "no-cache");
    res.json(body);
  });

  app.post("/api/index/:set/run", (req, res) => {
    if (!config.adminToken) return res.status(404).json({ error: "not_found" });
    const given = (req.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!sameSecret(given, config.adminToken)) return res.status(401).json({ error: "unauthorized" });
    const set = getSet(String(req.params.set));
    if (!set) return res.status(404).json({ error: "not_found" });
    if (isRunning(set.id)) return res.status(409).json({ error: "already_running" });
    const useAI = req.body?.ai === true && config.ai.apiKeyPresent;
    void runIndex(set, { useAI }).catch((err) => console.error(`Índice ${set.id}:`, err));
    res.status(202).json({ ok: true, sites: set.sites.length, mode: useAI ? "ai" : "rules" });
  });

  app.get("/api/reports/:id/assets/:file", (req, res) => {
    const id = String(req.params.id);
    const file = String(req.params.file);
    if (!REPORT_ID.test(id) || !ASSET_NAME.test(file)) return res.status(404).end();
    res.sendFile(path.join(config.dataDir, "reports", id, file), { maxAge: "7d", immutable: true }, (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  });

  // Interfaz (compilada con Vite) + navegación de una sola página.
  if (fs.existsSync(config.clientDir)) {
    app.use(express.static(config.clientDir, { index: false, maxAge: "1h" }));
    app.get(/^\/(?!api\/|demo\/).*/, (_req, res) => {
      res.sendFile(path.join(config.clientDir, "index.html"));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: "internal_error" });
  });

  return { app, queue };
}

/** Compara secretos en tiempo constante. */
function sameSecret(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return a.length > 0 && crypto.timingSafeEqual(ha, hb);
}

function reportPath(id: string): string {
  return path.join(config.dataDir, "reports", id, "report.json");
}

export type { AuditReport };
