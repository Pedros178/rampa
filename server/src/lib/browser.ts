import { chromium, type Browser } from "playwright";
import { config } from "../config.js";

let browserPromise: Promise<Browser> | null = null;

/** Página del proyecto: aparece en el User-Agent para que los dueños de sitios sepan quién los visitó. */
export const PROJECT_URL = "https://github.com/Pedros178/rampa";

/**
 * User-Agent honesto: un Chrome normal (para que los sitios muestren lo mismo que a cualquier persona)
 * que además se identifica como Rampa, con un enlace para saber qué es.
 */
export function rampaUserAgent(version: string): string {
  const major = /^\d+/.exec(version)?.[0] ?? "140";
  return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36 Rampa/1.0 (+${PROJECT_URL})`;
}

/**
 * Variables de entorno con secretos. El navegador abre sitios ajenos: si alguno lograra explotar a
 * Chromium, no debe encontrar la clave de Anthropic ni ningún token en su entorno.
 */
const SECRET_ENV = /(KEY|TOKEN|SECRET|PASSW|CREDENTIAL|AUTH|COOKIE|SESSION|PRIVATE|DATABASE|DSN)/i;
const SECRET_PREFIX = /^(ANTHROPIC_|RAMPA_ADMIN|GITHUB_|GH_|ACTIONS_|RAILWAY_|AWS_|GOOGLE_|AZURE_)/i;

export function browserEnv(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (v !== undefined && !SECRET_ENV.test(k) && !SECRET_PREFIX.test(k)) out[k] = v;
  }
  return out;
}

const ARGS = [
  "--disable-dev-shm-usage",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-extensions",
  "--mute-audio",
  // Nada sale del navegador sin pasar por el proxy de salida de cada auditoría:
  // WebRTC no puede usar UDP directo y no se usa QUIC (HTTP/3 va por UDP).
  "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--disable-quic",
  // Sin precarga de DNS fuera del proxy ni sincronización o servicios de Google.
  "--disable-features=DnsOverHttps,NetworkPrediction,OptimizationHints,MediaRouter",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--metrics-recording-only",
  "--no-pings",
];

/** true si el Chromium en uso corre con su sandbox (aísla cada página del sistema). */
export let browserSandboxed = false;
let warnedSandbox = false;

function launch(sandbox: boolean): Promise<Browser> {
  return chromium.launch({ headless: true, executablePath: config.chromiumPath, chromiumSandbox: sandbox, env: browserEnv(), args: ARGS });
}

/**
 * Arranca Chromium con su sandbox si el sistema lo permite (RAMPA_CHROMIUM_SANDBOX=auto, por defecto).
 * En contenedores sin espacios de nombres de usuario el sandbox no puede arrancar: entonces se usa sin él
 * y se avisa una vez. Con RAMPA_CHROMIUM_SANDBOX=1 es obligatorio (si no arranca, falla).
 */
async function launchBest(): Promise<Browser> {
  const mode = config.chromiumSandbox;
  if (mode === "off") {
    browserSandboxed = false;
    return launch(false);
  }
  try {
    const b = await launch(true);
    browserSandboxed = true;
    return b;
  } catch (err) {
    if (mode === "on") throw err;
    if (!warnedSandbox) {
      warnedSandbox = true;
      console.warn(
        "Chromium no pudo usar su sandbox en este sistema; corre sin él (el contenedor y el usuario sin privilegios siguen aislándolo). " +
          "Para activarlo, permite espacios de nombres de usuario en el contenedor.",
      );
    }
    browserSandboxed = false;
    return launch(false);
  }
}

/** Un solo Chromium compartido; cada auditoría usa su propio contexto aislado. Se relanza si se cae. */
export async function getBrowser(): Promise<Browser> {
  if (browserPromise) {
    const b = await browserPromise.catch(() => null);
    if (b?.isConnected()) return b;
  }
  browserPromise = launchBest();
  const browser = await browserPromise;
  browser.on("disconnected", () => {
    browserPromise = null;
  });
  return browser;
}

export async function closeBrowser(): Promise<void> {
  if (!browserPromise) return;
  const b = await browserPromise.catch(() => null);
  browserPromise = null;
  await b?.close().catch(() => undefined);
}
