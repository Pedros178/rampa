import fs from "node:fs/promises";
import path from "node:path";
import { REPORT_ID } from "./assets.js";

export interface RetentionOptions {
  dataDir: string;
  /** Días que se guarda un informe terminado (0: para siempre). */
  maxAgeDays: number;
  /** Máximo de informes guardados (0: sin tope); se borran los más viejos primero. */
  maxReports: number;
  now?: number;
}

export interface RetentionResult {
  removed: string[];
  kept: number;
}

/** Una auditoría que no terminó deja imágenes sin report.json; pasado este tiempo, ya no va a terminar. */
const PARTIAL_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Informes que el índice público enlaza: no se borran mientras sigan en algún ranking. */
async function referencedByIndex(dataDir: string): Promise<Set<string>> {
  const keep = new Set<string>();
  const dir = path.join(dataDir, "index");
  let files: string[] = [];
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json"));
  } catch {
    return keep;
  }
  for (const file of files) {
    try {
      const data = JSON.parse(await fs.readFile(path.join(dir, file), "utf8")) as { entries?: { reportId?: unknown }[] };
      for (const e of data.entries ?? []) if (typeof e.reportId === "string") keep.add(e.reportId);
    } catch {
      // Un archivo a medio escribir o dañado no debe frenar la limpieza.
    }
  }
  return keep;
}

/**
 * Borra los informes viejos (y los de auditorías que no terminaron) para que el disco no se llene
 * y no se guarden datos de más. Solo toca carpetas con nombre de informe válido, nunca enlaces simbólicos.
 */
export async function sweepReports(opts: RetentionOptions): Promise<RetentionResult> {
  const now = opts.now ?? Date.now();
  const root = path.join(opts.dataDir, "reports");
  let dirents;
  try {
    dirents = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return { removed: [], kept: 0 };
  }
  const keep = await referencedByIndex(opts.dataDir);
  const finished: { id: string; at: number }[] = [];
  const doomed: string[] = [];
  let protectedByIndex = 0;

  for (const d of dirents) {
    if (!d.isDirectory() || !REPORT_ID.test(d.name)) continue;
    const dir = path.join(root, d.name);
    let at: number;
    let complete = true;
    try {
      at = (await fs.stat(path.join(dir, "report.json"))).mtimeMs;
    } catch {
      complete = false;
      try {
        at = (await fs.stat(dir)).mtimeMs;
      } catch {
        continue;
      }
    }
    if (keep.has(d.name)) {
      protectedByIndex++;
      continue;
    }
    if (!complete) {
      if (now - at > PARTIAL_MAX_AGE_MS) doomed.push(d.name);
      continue;
    }
    if (opts.maxAgeDays > 0 && now - at > opts.maxAgeDays * DAY_MS) doomed.push(d.name);
    else finished.push({ id: d.name, at });
  }

  if (opts.maxReports > 0 && finished.length > opts.maxReports) {
    finished.sort((a, b) => a.at - b.at);
    for (const f of finished.splice(0, finished.length - opts.maxReports)) doomed.push(f.id);
  }

  const removed: string[] = [];
  for (const id of doomed) {
    try {
      await fs.rm(path.join(root, id), { recursive: true, force: true });
      removed.push(id);
    } catch (err) {
      console.error(`No se pudo borrar el informe ${id}:`, err);
    }
  }
  return { removed, kept: finished.length + protectedByIndex };
}
