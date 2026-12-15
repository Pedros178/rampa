#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import type { AuditReport, Lang } from "../../shared/types.js";
import { config } from "./config.js";
import { auditTarget } from "./headless/run.js";
import { badgeSvg } from "./lib/badge.js";
import { closeBrowser } from "./lib/browser.js";
import { reportMarkdown } from "./lib/markdown.js";

const HELP = `Rampa: auditoría de accesibilidad desde la terminal o CI

Uso:
  rampa audit <url | carpeta | archivo.html | demo> [opciones]
  rampa fix <informe.json> --repo <carpeta> [opciones]
  rampa index <conjunto> [opciones]

audit:
  --lang es|en          Idioma del informe (es)
  --ai                  Usa el agente de IA (necesita ANTHROPIC_API_KEY)
  --min-score <n>       Termina con código 1 si el puntaje queda por debajo de n
  --out <carpeta>       Dónde guardar report.json, report.md y badge.svg (rampa-report)
  --allow-private       Permite localhost y direcciones internas (solo en tu máquina o CI)
  --quiet               Sin el registro en vivo

fix:
  --repo <carpeta>      Repositorio con el código fuente del sitio (.)
  --ai                  Además de los arreglos seguros, pide a Claude ediciones exactas
  --dry-run             Muestra los cambios sin escribir archivos

index:
  --out <carpeta>       Dónde guardar los resultados (data/index)
  --ai                  Usa el agente de IA en cada sitio
`;

function fail(message: string, code = 2): never {
  process.stderr.write(`rampa: ${message}\n`);
  process.exit(code);
}

function langOf(raw: string | undefined): Lang {
  return raw === "en" ? "en" : "es";
}

async function cmdAudit(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      lang: { type: "string", default: "es" },
      ai: { type: "boolean", default: false },
      "min-score": { type: "string" },
      out: { type: "string", default: "rampa-report" },
      "allow-private": { type: "boolean", default: false },
      quiet: { type: "boolean", default: false },
    },
  });
  const input = positionals[0];
  if (!input) fail("falta la dirección o carpeta a auditar.\n\n" + HELP);
  const minScore = values["min-score"] !== undefined ? Number(values["min-score"]) : undefined;
  if (minScore !== undefined && !(minScore >= 0 && minScore <= 100)) fail("--min-score debe ser un número entre 0 y 100.");
  const lang = langOf(values.lang);

  const outDir = path.resolve(values.out!);
  fs.mkdirSync(outDir, { recursive: true });
  config.dataDir = outDir;

  let useAI = values.ai ?? false;
  if (useAI && !config.ai.apiKeyPresent) {
    process.stderr.write("rampa: sin ANTHROPIC_API_KEY; se usa el modo reglas.\n");
    useAI = false;
  }

  const report = await auditTarget(input, {
    lang,
    useAI,
    allowPrivate: values["allow-private"],
    onEvent: (e) => {
      if (e.type === "log" && !values.quiet) process.stderr.write(`  ${e.text}\n`);
    },
  });
  writeOutputs(report, outDir);

  const s = report.scoreBefore;
  const a = report.scoreAfter;
  process.stdout.write(
    lang === "es"
      ? `Rampa: ${s.value}/100 (${s.grade}) · ${report.issues.length} barreras · con las correcciones de Rampa: ${a.value}/100\nInforme: ${path.join(outDir, "report.md")}\n`
      : `Rampa: ${s.value}/100 (${s.grade}) · ${report.issues.length} barriers · with Rampa's fixes: ${a.value}/100\nReport: ${path.join(outDir, "report.md")}\n`,
  );
  if (minScore !== undefined && s.value < minScore) {
    process.stderr.write(
      lang === "es" ? `rampa: el puntaje ${s.value} está por debajo del mínimo (${minScore}).\n` : `rampa: score ${s.value} is below the minimum (${minScore}).\n`,
    );
    return 1;
  }
  return 0;
}

export function writeOutputs(report: AuditReport, outDir: string): void {
  fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(outDir, "badge.svg"), badgeSvg(report.scoreBefore, report.lang));
  const md = reportMarkdown(report, { badge: `![${report.lang === "es" ? "Puntaje de accesibilidad" : "Accessibility score"}](badge.svg)` });
  fs.writeFileSync(path.join(outDir, "report.md"), md);
  // Versión sin imagen local, para comentar en el pull request.
  fs.writeFileSync(path.join(outDir, "comment.md"), reportMarkdown(report) + "\n<!-- rampa-report -->\n");
  // En GitHub Actions: resumen del trabajo y salidas para los pasos siguientes.
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, reportMarkdown(report) + "\n");
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `score=${report.scoreBefore.value}\ngrade=${report.scoreBefore.grade}\nscore-after=${report.scoreAfter.value}\nissues=${report.issues.length}\nreport=${path.join(outDir, "report.json")}\n`,
    );
  }
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  let code = 0;
  try {
    switch (command) {
      case "audit":
        code = await cmdAudit(rest);
        break;
      case "fix": {
        const { cmdFix } = await import("./fixer/cli.js");
        code = await cmdFix(rest);
        break;
      }
      case "index": {
        const { cmdIndex } = await import("./index/cli.js");
        code = await cmdIndex(rest);
        break;
      }
      case undefined:
      case "help":
      case "--help":
      case "-h":
        process.stdout.write(HELP);
        break;
      default:
        fail(`comando desconocido: ${command}\n\n${HELP}`);
    }
  } catch (err) {
    process.stderr.write(`rampa: ${err instanceof Error ? err.message : String(err)}\n`);
    code = 2;
  } finally {
    await closeBrowser();
  }
  process.exit(code);
}

void main();
