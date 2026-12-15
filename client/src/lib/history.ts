import type { AuditReport, Score } from "../../../shared/types";

/**
 * Historial de informes, guardado SOLO en este navegador (localStorage). El servidor no sabe quién
 * auditó qué: así se puede ver el progreso de un sitio sin cuentas ni datos personales.
 */
export interface HistoryEntry {
  id: string;
  url: string;
  title: string;
  score: number;
  grade: Score["grade"];
  scoreAfter: number;
  issues: number;
  createdAt: string;
  mode: "ai" | "rules";
}

export const HISTORY_KEY = "rampa.history.v1";
export const HISTORY_MAX = 30;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const ID = /^[A-Za-z0-9_-]{8,32}$/;
const GRADES = new Set(["A", "B", "C", "D", "F"]);

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    // Algunos navegadores bloquean localStorage (modo privado, permisos): sin historial, sin errores.
    return null;
  }
}

function isScore(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100;
}

function isHttpUrl(s: unknown): s is string {
  if (typeof s !== "string" || s.length > 2048) return false;
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/** Lo guardado se revisa al leerlo: pudo cambiarlo otra versión de Rampa o una extensión del navegador. */
function isEntry(x: unknown): x is HistoryEntry {
  if (!x || typeof x !== "object") return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    ID.test(e.id) &&
    isHttpUrl(e.url) &&
    typeof e.title === "string" &&
    e.title.length <= 300 &&
    isScore(e.score) &&
    isScore(e.scoreAfter) &&
    typeof e.grade === "string" &&
    GRADES.has(e.grade) &&
    typeof e.issues === "number" &&
    Number.isInteger(e.issues) &&
    e.issues >= 0 &&
    typeof e.createdAt === "string" &&
    !Number.isNaN(Date.parse(e.createdAt)) &&
    (e.mode === "ai" || e.mode === "rules")
  );
}

const newestFirst = (a: HistoryEntry, b: HistoryEntry) => Date.parse(b.createdAt) - Date.parse(a.createdAt);

export function loadHistory(storage: StorageLike | null = defaultStorage()): HistoryEntry[] {
  if (!storage) return [];
  try {
    const raw: unknown = JSON.parse(storage.getItem(HISTORY_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    return raw
      .filter(isEntry)
      .filter((e) => !seen.has(e.id) && Boolean(seen.add(e.id)))
      .sort(newestFirst)
      .slice(0, HISTORY_MAX);
  } catch {
    return [];
  }
}

export function entryFrom(r: AuditReport): HistoryEntry {
  return {
    id: r.id,
    url: r.url,
    title: (r.title || "").slice(0, 300),
    score: r.scoreBefore.value,
    grade: r.scoreBefore.grade,
    scoreAfter: r.scoreAfter.value,
    issues: r.issues.length,
    createdAt: r.createdAt,
    mode: r.mode,
  };
}

/** Guarda (o actualiza) un informe en el historial. Devuelve el historial nuevo. */
export function remember(r: AuditReport, storage: StorageLike | null = defaultStorage()): HistoryEntry[] {
  const entry = entryFrom(r);
  if (!isEntry(entry)) return loadHistory(storage);
  const list = [entry, ...loadHistory(storage).filter((e) => e.id !== entry.id)].sort(newestFirst).slice(0, HISTORY_MAX);
  try {
    storage?.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {
    // Sin espacio o bloqueado: el historial es una comodidad, no se interrumpe nada.
  }
  return list;
}

export function forgetAll(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem(HISTORY_KEY);
  } catch {
    // nada que hacer
  }
}

/** La misma página: dominio sin «www.» ni mayúsculas, ruta sin «/» final y la consulta. */
export function pageKey(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, "") || "/";
    return `${u.host.toLowerCase().replace(/^www\./, "")}${path}${u.search}`;
  } catch {
    return url;
  }
}

/** La auditoría anterior más reciente de la misma página, si este navegador la vio. */
export function previousAudit(r: AuditReport, list: HistoryEntry[]): HistoryEntry | null {
  const key = pageKey(r.url);
  const created = Date.parse(r.createdAt);
  return list.filter((e) => e.id !== r.id && pageKey(e.url) === key && Date.parse(e.createdAt) < created).sort(newestFirst)[0] ?? null;
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Qué enviar para volver a auditar la misma página: «demo» para la tienda de ejemplo del propio Rampa,
 * la dirección para cualquier otro sitio, o null si no se puede volver a auditar desde la web
 * (las otras versiones de la tienda solo existen en el índice).
 */
export function reauditTarget(url: string, origin: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const ownDemo = u.origin === origin || LOOPBACK.has(u.hostname);
  if (ownDemo && u.pathname.startsWith("/demo")) return u.pathname === "/demo/" || u.pathname === "/demo" ? "demo" : null;
  return u.href;
}

/**
 * Llaves para borrar los informes que se crearon desde este navegador. Solo quien tiene la llave
 * puede borrar el informe; el servidor guarda únicamente su huella.
 */
export const OWNER_KEY = "rampa.owner.v1";
export const OWNER_MAX = 50;
const TOKEN = /^[A-Za-z0-9_-]{20,128}$/;

function loadTokens(storage: StorageLike | null): [string, string][] {
  if (!storage) return [];
  try {
    const raw: unknown = JSON.parse(storage.getItem(OWNER_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (x): x is [string, string] => Array.isArray(x) && x.length === 2 && typeof x[0] === "string" && ID.test(x[0]) && typeof x[1] === "string" && TOKEN.test(x[1]),
    );
  } catch {
    return [];
  }
}

function saveTokens(list: [string, string][], storage: StorageLike | null): void {
  try {
    if (list.length) storage?.setItem(OWNER_KEY, JSON.stringify(list.slice(0, OWNER_MAX)));
    else storage?.removeItem(OWNER_KEY);
  } catch {
    // sin espacio o bloqueado: solo se pierde la opción de borrar
  }
}

export function keepOwnerToken(id: string, token: string | undefined, storage: StorageLike | null = defaultStorage()): void {
  if (!token || !ID.test(id) || !TOKEN.test(token)) return;
  saveTokens([[id, token], ...loadTokens(storage).filter(([k]) => k !== id)], storage);
}

export function ownerToken(id: string, storage: StorageLike | null = defaultStorage()): string | null {
  return loadTokens(storage).find(([k]) => k === id)?.[1] ?? null;
}

/** Quita un informe de este navegador: del historial y su llave. */
export function forgetReport(id: string, storage: StorageLike | null = defaultStorage()): void {
  saveTokens(loadTokens(storage).filter(([k]) => k !== id), storage);
  const list = loadHistory(storage).filter((e) => e.id !== id);
  try {
    if (list.length) storage?.setItem(HISTORY_KEY, JSON.stringify(list));
    else storage?.removeItem(HISTORY_KEY);
  } catch {
    // nada que hacer
  }
}
