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
import { injectMeta, pageMeta } from "./lib/meta.js";
import { newId } from "./lib/ids.js";
import { NetGuard, normalizeUrl, UrlRejectedError, type Resolver } from "./lib/netguard.js";
import { publicErrorMessage, UserFacingError } from "./lib/errors.js";
import { clientKey, ConnectionCap, DailyLimiter, RequestLimiter } from "./lib/rateLimit.js";
import { JobQueue, SHUTDOWN } from "./jobs/queue.js";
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

/** Política de contenido de la interfaz: solo recursos propios, sin incrustarse en otros sitios. */
export const CSP = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "connect-src 'self'",
  "script-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

/** Funciones del navegador que la interfaz no usa: se apagan para todo el sitio. */
export const PERMISSIONS_POLICY = [
  "accelerometer=()",
  "camera=()",
  "display-capture=()",
  "geolocation=()",
  "gyroscope=()",
  "hid=()",
  "magnetometer=()",
  "microphone=()",
  "midi=()",
  "payment=()",
  "serial=()",
  "usb=()",
  "browsing-topics=()",
  "clipboard-write=(self)",
  "fullscreen=(self)",
].join(", ");

export interface AppDeps {
  queue?: JobQueue;
  limiter?: DailyLimiter;
  resolver?: Resolver;
  requests?: RequestLimiter;
  streams?: ConnectionCap;
}

export function createApp(deps: AppDeps = {}) {
  const app = express();
  const queue = deps.queue ?? new JobQueue(config.maxConcurrent, config.maxQueue);
  const limiter = deps.limiter ?? new DailyLimiter();
  const requests = deps.requests ?? new RequestLimiter(config.requestsPerMinute);
  const streams = deps.streams ?? new ConnectionCap(config.maxStreamsPerClient, config.maxStreams);
  if (config.trustProxy) app.set("trust proxy", config.trustProxy);
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", PERMISSIONS_POLICY);
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    if (!req.path.startsWith("/demo")) res.setHeader("Content-Security-Policy", CSP);
    // Los informes son privados por enlace: no deben aparecer en buscadores.
    if (req.path.startsWith("/a/") || req.path.startsWith("/api/reports/") || req.path.startsWith("/api/audits")) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
    }
    next();
  });

  // Límite general por visitante. Las imágenes de los informes y la insignia son archivos baratos y
  // se piden en ráfaga (una página de informe trae decenas), así que no cuentan.
  app.use("/api", (req, res, next) => {
    if (req.path === "/health" || /^\/reports\/[^/]+\/(assets\/|badge\.svg$)/.test(req.path)) return next();
    const wait = requests.hit(clientKey(req.ip));
    if (!wait) return next();
    res.setHeader("Retry-After", String(wait));
    res.status(429).json({ error: "too_many_requests" });
  });
  app.use(express.json({ limit: "10kb" }));

  // Sitio de demostración (a propósito, con muchos problemas de accesibilidad).
  app.use("/demo", express.static(config.demoDir, { maxAge: "1h" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, version: config.version });
  });

  app.get("/api/config", (_req, res) => {
    const body: PublicConfig = {
      aiEnabled: config.ai.apiKeyPresent,
      model: config.ai.apiKeyPresent ? config.ai.model : null,
      limits: { aiPerDay: config.limitAiPerDay, rulesPerDay: config.limitRulesPerDay },
      demoPath: "/demo/",
      retentionDays: config.retentionDays,
      version: config.version,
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
      displayUrl = `${publicOrigin(req)}/demo/`;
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

    const ip = clientKey(req.ip);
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
    // Quien crea la auditoría recibe una llave para borrarla después. En disco solo queda su huella
    // (sha256), en un archivo que la ruta de recursos nunca sirve.
    const deleteToken = await saveOwnerToken(id);
    const queued = queue.enqueue(id, async (job) => {
      const sink = { emit: (event: AuditEvent) => queue.emit(job, event) };
      const timer = setTimeout(() => job.controller.abort(), config.auditTimeoutMs);
      try {
        const browser = await getBrowser();
        await runAudit(browser, { id, url: displayUrl, navigateUrl, lang, useAI, sink, guard, signal: job.controller.signal });
        job.status = "done";
        queue.emit(job, { type: "done", reportId: id });
      } catch (err) {
        job.status = "error";
        const aborted = job.controller.signal.aborted;
        const shuttingDown = job.controller.signal.reason === SHUTDOWN;
        // El detalle técnico se queda en el registro del servidor; la persona ve un mensaje claro.
        if (!aborted && !(err instanceof UserFacingError)) console.error(`Auditoría ${id} falló:`, err);
        const message = shuttingDown
          ? queue.restartingMessage(lang)
          : aborted
            ? lang === "es" ? "La auditoría tardó demasiado y se detuvo." : "The audit took too long and was stopped."
            : publicErrorMessage(err, lang);
        queue.emit(job, { type: "error", message });
      } finally {
        clearTimeout(timer);
      }
    }, lang);
    queue.emit(queued, { type: "meta", url: displayUrl, mode: useAI ? "ai" : "rules" });
    res.status(202).json({ id, mode: useAI ? "ai" : "rules", notice, deleteToken });
  });

  // Borrar un informe: solo con la llave que recibió quien lo creó. Los informes del índice no tienen
  // llave, así que nadie puede borrarlos desde fuera.
  app.delete("/api/reports/:id", async (req, res) => {
    const id = req.params.id;
    if (!REPORT_ID.test(id)) return res.status(404).json({ error: "not_found" });
    const dir = path.join(config.dataDir, "reports", id);
    if (!fs.existsSync(dir)) return res.status(404).json({ error: "not_found" });
    const given = /^Bearer ([A-Za-z0-9_-]{20,128})$/.exec(req.get("authorization") ?? "")?.[1];
    let stored = "";
    try {
      stored = (await fsp.readFile(path.join(dir, OWNER_FILE), "utf8")).trim();
    } catch {
      // sin archivo de dueño: nadie puede borrarlo
    }
    if (!given || !/^[0-9a-f]{64}$/.test(stored) || !crypto.timingSafeEqual(Buffer.from(stored, "hex"), sha256(given))) {
      return res.status(403).json({ error: "forbidden" });
    }
    const job = queue.get(id);
    if (job && (job.status === "queued" || job.status === "running")) return res.status(409).json({ error: "busy" });
    await fsp.rm(dir, { recursive: true, force: true });
    queue.forget(id);
    res.status(204).end();
  });

  app.get("/api/audits/:id/events", async (req, res) => {
    const id = req.params.id;
    const job = queue.get(id);
    // Cada conexión en vivo ocupa memoria y un socket: se limita por visitante y en total.
    const release = streams.acquire(clientKey(req.ip));
    if (!release) {
      res.setHeader("Retry-After", "30");
      return res.status(429).json({ error: "too_many_streams" });
    }
    res.on("close", release);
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
    const id = req.params.id;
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
    const id = req.params.id;
    const lang = req.query.lang === "en" ? "en" : req.query.lang === "es" ? "es" : null;
    res.type("image/svg+xml");
    res.setHeader("Cache-Control", "public, max-age=300");
    // La insignia se incrusta en README de otros sitios.
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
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
    const set = getSet(req.params.set);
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
    const set = getSet(req.params.set);
    if (!set) return res.status(404).json({ error: "not_found" });
    if (isRunning(set.id)) return res.status(409).json({ error: "already_running" });
    const useAI = req.body?.ai === true && config.ai.apiKeyPresent;
    void runIndex(set, { useAI }).catch((err) => console.error(`Índice ${set.id}:`, err));
    res.status(202).json({ ok: true, sites: set.sites.length, mode: useAI ? "ai" : "rules" });
  });

  app.get("/api/reports/:id/assets/:file", (req, res) => {
    const id = req.params.id;
    const file = req.params.file;
    if (!REPORT_ID.test(id) || !ASSET_NAME.test(file)) return res.status(404).end();
    // La tarjeta del informe la piden redes y apps de mensajería desde otros orígenes.
    if (file === "card.png") res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.sendFile(path.join(config.dataDir, "reports", id, file), { maxAge: "7d", immutable: true }, (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  });

  // Interfaz (compilada con Vite) + navegación de una sola página. Cada ruta recibe sus metadatos
  // (título, descripción, tarjeta para compartir) ya en el HTML, para buscadores y vistas previas.
  if (fs.existsSync(config.clientDir)) {
    const indexHtml = fs.readFileSync(path.join(config.clientDir, "index.html"), "utf8");
    app.use(express.static(config.clientDir, { index: false, maxAge: "1h" }));
    app.get(/^\/(?!api\/|demo\/).*/, async (req, res) => {
      const meta = await pageMeta(req.path);
      res.setHeader("Cache-Control", "no-cache");
      res.type("html").send(injectMeta(indexHtml, meta, publicOrigin(req)));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    // Errores del cliente (JSON mal formado, cuerpo demasiado grande): 4xx sin detalles internos.
    const status = typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : 500;
    if (status >= 400 && status < 500) {
      if (!res.headersSent) res.status(status).json({ error: status === 413 ? "too_large" : "bad_request" });
      return;
    }
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: "internal_error" });
  });

  return { app, queue, streams };
}

/**
 * Origen público para enlaces absolutos. Se prefiere el configurado (RAMPA_PUBLIC_URL o el dominio de
 * Railway); si no hay, se usa el de la petición, validando la cabecera Host para no reflejar basura.
 */
export function publicOrigin(req: Request): string {
  if (config.publicUrl) return config.publicUrl;
  const host = req.get("host") ?? "";
  const valid = /^(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i.test(host);
  return `${req.protocol}://${valid ? host : `localhost:${config.port}`}`;
}

/** Compara secretos en tiempo constante. */
function sameSecret(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return a.length > 0 && crypto.timingSafeEqual(ha, hb);
}

const OWNER_FILE = "owner.sha256";

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value).digest();
}

/** Crea la carpeta del informe con la huella de su llave de borrado. Si falla, el informe sigue sin llave. */
async function saveOwnerToken(id: string): Promise<string | undefined> {
  const token = crypto.randomBytes(24).toString("base64url");
  try {
    const dir = path.join(config.dataDir, "reports", id);
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(path.join(dir, OWNER_FILE), sha256(token).toString("hex"), { mode: 0o600 });
    return token;
  } catch (err) {
    console.error(`No se pudo guardar la llave del informe ${id}:`, err);
    return undefined;
  }
}

function reportPath(id: string): string {
  return path.join(config.dataDir, "reports", id, "report.json");
}

export type { AuditReport };
