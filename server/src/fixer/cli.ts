import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import type { AuditReport } from "../../../shared/types.js";
import { config } from "../config.js";
import { fixRepo } from "./index.js";

const clip = (s: string, n = 160) => {
  const one = s.replace(/\s*\n\s*/g, " ⏎ ");
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

/** rampa fix <report.json> --repo <carpeta> [--ai] [--dry-run] */
export async function cmdFix(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      repo: { type: "string", default: "." },
      ai: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      changed: { type: "string" },
      "pr-body": { type: "string" },
      quiet: { type: "boolean", default: false },
    },
  });
  const reportPath = positionals[0] ?? "rampa-report/report.json";
  if (!fs.existsSync(reportPath)) {
    process.stderr.write(`rampa: no encuentro el informe ${reportPath}. Primero corre: rampa audit <sitio>\n`);
    return 2;
  }
  const report = JSON.parse(fs.readFileSync(reportPath, "utf8")) as AuditReport;
  if (!Array.isArray(report.issues) || !report.scoreBefore) {
    process.stderr.write(`rampa: ${reportPath} no parece un informe de Rampa.\n`);
    return 2;
  }
  const repo = path.resolve(values.repo!);
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) {
    process.stderr.write(`rampa: la carpeta ${repo} no existe.\n`);
    return 2;
  }
  const es = report.lang === "es";
  let useAI = values.ai ?? false;
  if (useAI && !config.ai.apiKeyPresent) {
    process.stderr.write(es ? "rampa: sin ANTHROPIC_API_KEY; solo se aplican los arreglos seguros.\n" : "rampa: no ANTHROPIC_API_KEY; only safe fixes are applied.\n");
    useAI = false;
  }

  const dry = values["dry-run"] ?? false;
  const result = await fixRepo(report, repo, { ai: useAI, write: !dry });

  if (!values.quiet) {
    for (const c of result.changes) {
      process.stderr.write(`  ✓ ${c.file}: ${c.summary}${c.origin === "ai" ? " (IA)" : ""}\n`);
      if (dry) {
        if (c.before) process.stderr.write(`      - ${clip(c.before)}\n`);
        process.stderr.write(`      + ${clip(c.after)}\n`);
      }
    }
    if (result.ai?.error) process.stderr.write(`  ! IA: ${result.ai.error}\n`);
    for (const r of result.ai?.rejected ?? []) process.stderr.write(`  ! IA (${r.issueId}): edición descartada en ${r.path || "?"} (${r.reason})\n`);
  }
  if (values.changed) fs.writeFileSync(values.changed, result.files.map((f) => path.join(repo, f)).join("\n") + (result.files.length ? "\n" : ""));
  if (values["pr-body"]) fs.writeFileSync(values["pr-body"], result.markdown);

  const n = result.changes.length;
  process.stdout.write(
    es
      ? `Rampa: ${n} ${n === 1 ? "corrección" : "correcciones"} en ${result.files.length} ${result.files.length === 1 ? "archivo" : "archivos"}${dry ? " (simulación: no se escribió nada)" : ""} · ${result.pending.length} barreras necesitan revisión humana\n`
      : `Rampa: ${n} ${n === 1 ? "fix" : "fixes"} in ${result.files.length} ${result.files.length === 1 ? "file" : "files"}${dry ? " (dry run: nothing written)" : ""} · ${result.pending.length} barriers need human review\n`,
  );
  return 0;
}
