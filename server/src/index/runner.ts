import fs from "node:fs";
import path from "node:path";
import type { AuditReport, Grade, IndexEntry, IndexResult, IndexStats, Lang } from "../../../shared/types.js";
import { config } from "../config.js";
import { auditTarget } from "../headless/run.js";
import { UserFacingError } from "../lib/errors.js";
import { setInfo, type IndexSet } from "./sets.js";

export function indexPath(id: string): string {
  return path.join(config.dataDir, "index", `${id}.json`);
}

export function readIndex(id: string): IndexResult | null {
  try {
    return JSON.parse(fs.readFileSync(indexPath(id), "utf8")) as IndexResult;
  } catch {
    return null;
  }
}

function writeIndex(result: IndexResult): void {
  const file = indexPath(result.set.id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(result));
  fs.renameSync(tmp, file);
}

export function computeStats(entries: IndexEntry[]): IndexStats {
  const ok = entries.filter((e) => e.ok && typeof e.score === "number");
  const scores = ok.map((e) => e.score!).sort((a, b) => a - b);
  const grades: Record<Grade, number> = { A: 0, B: 0, C: 0, D: 0, F: 0 };
  for (const e of ok) if (e.grade) grades[e.grade]++;
  const counts = new Map<string, { id: string; title: string; sites: number }>();
  for (const e of ok) {
    for (const b of new Map((e.barriers ?? []).map((x) => [x.id, x])).values()) {
      const c = counts.get(b.id) ?? { id: b.id, title: b.title, sites: 0 };
      c.sites++;
      counts.set(b.id, c);
    }
  }
  const mid = scores.length >> 1;
  return {
    audited: ok.length,
    failed: entries.length - ok.length,
    average: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    median: scores.length ? (scores.length % 2 ? scores[mid] : Math.round((scores[mid - 1] + scores[mid]) / 2)) : null,
    grades,
    common: [...counts.values()].sort((a, b) => b.sites - a.sites || a.title.localeCompare(b.title)).slice(0, 8),
    keyboardBlocked: ok.filter((e) => e.keyboardOutcome === "blocked").length,
  };
}

export function entryFromReport(name: string, url: string, r: AuditReport): IndexEntry {
  return {
    name,
    url,
    ok: true,
    reportId: r.id,
    score: r.scoreBefore.value,
    grade: r.scoreBefore.grade,
    counts: r.scoreBefore.counts,
    issues: r.issues.length,
    barriers: r.issues.map((i) => ({ id: i.id, title: i.title, impact: i.impact })),
    keyboardOutcome: r.experience?.before.outcome,
    auditedAt: r.createdAt,
  };
}

export function failureText(err: unknown, lang: Lang): string {
  // Los errores pensados para el público (p. ej. «el sitio tardó demasiado») se muestran tal cual.
  if (err instanceof UserFacingError) return err.message;
  const raw = err instanceof Error ? err.message.split("\n")[0] : String(err);
  const es = lang === "es";
  if (/timeout|tardó|took too long/i.test(raw)) return es ? "El sitio tardó demasiado en responder." : "The site took too long to respond.";
  if (/ERR_NAME_NOT_RESOLVED|ENOTFOUND|unresolvable|No encontramos/i.test(raw)) return es ? "No se encontró el sitio (¿cambió la dirección?)." : "The site wasn't found (did the address change?).";
  if (/ERR_CONNECTION|ECONNREFUSED|ERR_TUNNEL|ERR_PROXY|403/i.test(raw)) return es ? "El sitio rechazó la conexión." : "The site refused the connection.";
  if (/private|internas|privadas|internal/i.test(raw)) return es ? "La dirección no está permitida." : "The address isn't allowed.";
  // El detalle técnico no se publica en el índice: queda en el registro del servidor.
  console.error("Índice: no se pudo auditar un sitio:", raw);
  return es ? "No se pudo auditar el sitio en esta corrida." : "The site couldn't be audited in this run.";
}

export interface RunIndexOptions {
  useAI?: boolean;
  signal?: AbortSignal;
  onProgress?: (entry: IndexEntry, done: number, total: number) => void;
  /** Para pruebas. */
  audit?: typeof auditTarget;
}

const running = new Map<string, Promise<IndexResult>>();

export function isRunning(id: string): boolean {
  return running.has(id);
}

/**
 * Audita uno por uno los sitios de un conjunto y guarda el ranking en data/index/<id>.json.
 * Mientras corre, el archivo se actualiza en cada sitio (con los resultados anteriores de los que faltan).
 */
export function runIndex(set: IndexSet, opts: RunIndexOptions = {}): Promise<IndexResult> {
  const existing = running.get(set.id);
  if (existing) return existing;
  const job = (async () => {
    const audit = opts.audit ?? auditTarget;
    const previous = readIndex(set.id);
    const prevByUrl = new Map((previous?.entries ?? []).map((e) => [e.url, e]));
    const fresh: IndexEntry[] = [];
    const snapshot = (current?: string): IndexResult => {
      const done = new Set(fresh.map((e) => e.url));
      const entries = [...fresh, ...set.sites.filter((s) => !done.has(s.url)).flatMap((s) => (prevByUrl.has(s.url) ? [prevByUrl.get(s.url)!] : []))];
      return {
        set: setInfo(set),
        updatedAt: new Date().toISOString(),
        entries,
        stats: computeStats(entries),
        ...(current !== undefined ? { running: { done: fresh.length, total: set.sites.length, current } } : {}),
      };
    };
    writeIndex(snapshot(set.sites[0]?.name ?? ""));
    for (const site of set.sites) {
      if (opts.signal?.aborted) break;
      let entry: IndexEntry;
      try {
        const report = await audit(site.url, { lang: set.lang, useAI: opts.useAI ?? false, allowPrivate: false });
        entry = entryFromReport(site.name, site.url, report);
      } catch (err) {
        entry = { name: site.name, url: site.url, ok: false, error: failureText(err, set.lang), auditedAt: new Date().toISOString() };
      }
      fresh.push(entry);
      opts.onProgress?.(entry, fresh.length, set.sites.length);
      const next = set.sites[fresh.length];
      writeIndex(snapshot(next ? next.name : undefined));
    }
    const final = snapshot();
    writeIndex(final);
    return final;
  })();
  running.set(set.id, job);
  return job.finally(() => running.delete(set.id));
}
