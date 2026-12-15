import fs from "node:fs";
import path from "node:path";

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

function effort(): Effort {
  const raw = process.env.RAMPA_EFFORT as Effort | undefined;
  return raw && EFFORTS.includes(raw) ? raw : "medium";
}

const rootDir = process.env.RAMPA_ROOT ?? process.cwd();

/** Versión publicada (de package.json). */
function appVersion(): string {
  try {
    const { version } = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8")) as { version?: unknown };
    return typeof version === "string" && /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version) ? version : "0.0.0";
  } catch {
    return "0.0.0";
  }
}

/** Railway, Render y Fly.io ponen la app detrás de su proxy: en ellos se confía en X-Forwarded-For por defecto. */
const behindHostProxy = Boolean(process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RENDER || process.env.FLY_APP_NAME);

/** Dirección pública de la app (para enlaces absolutos y tarjetas al compartir). Railway la da en RAILWAY_PUBLIC_DOMAIN. */
function publicUrl(): string | null {
  const raw = process.env.RAMPA_PUBLIC_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "");
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Un token corto se podría adivinar: por debajo de 24 caracteres se ignora (y se avisa al arrancar). */
export const MIN_ADMIN_TOKEN = 24;
function adminToken(): string {
  const raw = (process.env.RAMPA_ADMIN_TOKEN || "").trim();
  if (raw && raw.length < MIN_ADMIN_TOKEN) {
    console.warn(`RAMPA_ADMIN_TOKEN es demasiado corto (mínimo ${MIN_ADMIN_TOKEN} caracteres): la API del índice queda desactivada.`);
    return "";
  }
  return raw;
}

function sandboxMode(v: string | undefined): "auto" | "on" | "off" {
  if (v === "1" || v === "on") return "on";
  if (v === "0" || v === "off") return "off";
  return "auto";
}

export const config = {
  version: appVersion(),
  port: int("PORT", 3000),
  publicUrl: publicUrl(),
  rootDir,
  dataDir: path.resolve(rootDir, process.env.RAMPA_DATA_DIR ?? "data"),
  clientDir: path.resolve(rootDir, "dist/client"),
  demoDir: path.resolve(rootDir, "server/demo-site"),
  trustProxy: int("RAMPA_TRUST_PROXY", behindHostProxy ? 1 : 0),
  maxConcurrent: Math.max(1, int("RAMPA_MAX_CONCURRENT", 2)),
  maxQueue: int("RAMPA_MAX_QUEUE", 20),
  limitAiPerDay: int("RAMPA_LIMIT_AI_PER_DAY", 3),
  /** Tope total de auditorías con IA por día, sumando a todos los visitantes (protege tu factura). */
  limitAiGlobalPerDay: int("RAMPA_LIMIT_AI_GLOBAL_PER_DAY", 40),
  limitRulesPerDay: int("RAMPA_LIMIT_RULES_PER_DAY", 20),
  chromiumPath: process.env.RAMPA_CHROMIUM_PATH || undefined,
  /** Sandbox de Chromium: auto (si el sistema lo permite), on (obligatorio) u off. */
  chromiumSandbox: sandboxMode(process.env.RAMPA_CHROMIUM_SANDBOX),
  /** Token para lanzar el índice público desde la API (POST /api/index/:set/run). Vacío: desactivado. */
  adminToken: adminToken(),
  /** Audita sola la muestra del índice al arrancar si aún no hay resultados. */
  indexAutorun: process.env.RAMPA_INDEX_AUTORUN !== "0",
  navigationTimeoutMs: int("RAMPA_NAV_TIMEOUT_S", 25) * 1000,
  auditTimeoutMs: int("RAMPA_AUDIT_TIMEOUT_S", 480) * 1000,
  ai: {
    /**
     * Hay credenciales para Claude: una clave en el entorno, o RAMPA_AI=1 si el SDK debe usar
     * la sesión guardada por `ant auth login` (desarrollo local).
     */
    get apiKeyPresent() {
      return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.RAMPA_AI === "1");
    },
    model: process.env.RAMPA_MODEL || "claude-opus-5-5",
    effort: effort(),
    maxTurns: Math.max(4, int("RAMPA_AGENT_MAX_TURNS", 24)),
    timeoutMs: int("RAMPA_AGENT_TIMEOUT_S", 300) * 1000,
  },
  viewport: { width: 1280, height: 800 },
  /** Bytes máximos que puede descargar el navegador en una auditoría (protege la red y la memoria). */
  maxAuditBytes: int("RAMPA_MAX_AUDIT_MB", 300) * 1024 * 1024,
  /** Días que se guardan los informes (0: para siempre). Los que usa el índice público no se borran. */
  retentionDays: int("RAMPA_RETENTION_DAYS", 30),
  /** Máximo de informes guardados: si se pasa, se borran los más viejos primero. */
  maxReports: int("RAMPA_MAX_REPORTS", 5000),
  /** Peticiones por minuto a la API por visitante (0: sin límite). */
  requestsPerMinute: int("RAMPA_REQUESTS_PER_MIN", 240),
  /** Conexiones en vivo (SSE) abiertas a la vez por visitante y en total. */
  maxStreamsPerClient: Math.max(1, int("RAMPA_MAX_STREAMS_PER_CLIENT", 8)),
  maxStreams: Math.max(1, int("RAMPA_MAX_STREAMS", 400)),
  /** Segundos que se espera a las auditorías en curso al apagar (Railway/Docker mandan SIGTERM antes de cerrar). */
  shutdownGraceMs: int("RAMPA_SHUTDOWN_GRACE_S", 20) * 1000,
  /** Altura máxima de la captura de página completa (px CSS). */
  maxPageHeight: 2400,
};

export type Config = typeof config;
