import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { IndexSetInfo, IndexSite } from "../../../shared/types.js";
import { config } from "../config.js";

export interface IndexSet extends IndexSetInfo {
  sites: IndexSite[];
}

const Text = z.object({ es: z.string().min(1), en: z.string().min(1) });
const SetFile = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,40}$/),
  lang: z.enum(["es", "en"]).default("es"),
  title: Text,
  description: Text,
  note: Text.optional(),
  sites: z.array(z.object({ name: z.string().min(1).max(120), url: z.string().min(1).max(2048) })).min(1).max(500),
});

export const SET_ID = /^[a-z0-9-]{2,40}$/;

export function setsDir(): string {
  return process.env.RAMPA_INDEX_SETS_DIR ?? path.join(config.rootDir, "server/index-sets");
}

/** Conjuntos de sitios definidos en server/index-sets/*.json. */
export function loadSets(dir = setsDir()): IndexSet[] {
  let files: string[] = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  } catch {
    return [];
  }
  const out: IndexSet[] = [];
  for (const f of files) {
    try {
      const parsed = SetFile.parse(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
      out.push(parsed);
    } catch (err) {
      console.warn(`rampa: conjunto de índice inválido ${f}: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
    }
  }
  return out;
}

export function getSet(id: string, dir = setsDir()): IndexSet | undefined {
  if (!SET_ID.test(id)) return undefined;
  return loadSets(dir).find((s) => s.id === id);
}

export function setInfo(s: IndexSet): IndexSetInfo {
  return { id: s.id, lang: s.lang, title: s.title, description: s.description, note: s.note };
}
