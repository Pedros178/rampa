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

/** Railway, Render y Fly.io ponen la app detrás de su proxy: en ellos se confía en X-Forwarded-For por defecto. */
const behindHostProxy = Boolean(process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RENDER || process.env.FLY_APP_NAME);

export const config = {
  port: int("PORT", 3000),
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
  /** Token para lanzar el índice público desde la API (POST /api/index/:set/run). Vacío: desactivado. */
  adminToken: process.env.RAMPA_ADMIN_TOKEN || "",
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
  /** Altura máxima de la captura de página completa (px CSS). */
  maxPageHeight: 2400,
};

export type Config = typeof config;
