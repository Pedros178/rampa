import path from "node:path";
import { parseArgs } from "node:util";
import { config } from "../config.js";
import { indexPath, runIndex } from "./runner.js";
import { getSet, loadSets } from "./sets.js";

/** rampa index <conjunto> [--out data] [--ai] */
export async function cmdIndex(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: "string" },
      ai: { type: "boolean", default: false },
      list: { type: "boolean", default: false },
    },
  });
  const sets = loadSets();
  const id = positionals[0];
  if (!id || values.list) {
    process.stdout.write("Conjuntos disponibles (server/index-sets):\n");
    for (const s of sets) process.stdout.write(`  ${s.id.padEnd(16)} ${s.sites.length} sitios · ${s.title.es}\n`);
    return id ? 0 : 2;
  }
  const set = getSet(id);
  if (!set) {
    process.stderr.write(`rampa: no existe el conjunto «${id}». Usa: rampa index --list\n`);
    return 2;
  }
  if (values.out) config.dataDir = path.resolve(values.out);
  const useAI = Boolean(values.ai) && config.ai.apiKeyPresent;
  process.stderr.write(`Auditando ${set.sites.length} sitios de «${set.title.es}»…\n`);
  const result = await runIndex(set, {
    useAI,
    onProgress: (e, done, total) => {
      const status = e.ok ? `${String(e.score).padStart(3)}/100 ${e.grade}` : `  —     ${e.error}`;
      process.stderr.write(`  [${String(done).padStart(2)}/${total}] ${status}  ${e.name}\n`);
    },
  });
  const s = result.stats!;
  process.stdout.write(
    `Listo: ${s.audited} auditados, ${s.failed} sin auditar · promedio ${s.average ?? "—"} · mediana ${s.median ?? "—"}\nResultados: ${indexPath(set.id)}\n`,
  );
  return 0;
}
