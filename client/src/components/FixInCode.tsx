import { Bot, GitPullRequest, Terminal, Wrench } from "lucide-react";
import { codeFixable } from "../../../shared/fixable";
import type { AuditReport } from "../../../shared/types";
import { useI18n } from "../lib/i18n";
import { CodeBlock } from "./IssueCard";

const REPO = "Pedros178/rampa";

const TXT = {
  es: {
    count: (n: number, total: number) => `${n} de ${total} barreras se corrigen solas en el código fuente`,
    countSub: "Rampa encuentra la línea exacta que las produce (el color en tu CSS, la etiqueta en tu HTML o JSX) y la cambia.",
    auto: "Se corrigen solas",
    manual: "Necesitan una persona o la IA",
    manualSub: "Con --ai (o ai: true en la Action), Claude propone ediciones exactas y Rampa solo aplica las que puede verificar.",
    actionTitle: "En GitHub: un pull request con las correcciones",
    actionSub: "Agrega este archivo como .github/workflows/accesibilidad.yml. En cada pull request comenta el informe; en main abre un pull request con los arreglos.",
    actionLabel: "Flujo de GitHub Actions",
    cliTitle: "En tu computadora",
    cliSub: "Descarga el informe (botón «Descargar JSON» de arriba), guárdalo en la carpeta de Rampa y aplica las correcciones a la carpeta de tu sitio:",
    cliLabel: "Terminal",
    siteDir: "../mi-sitio",
  },
  en: {
    count: (n: number, total: number) => `${n} of ${total} barriers are fixed automatically in the source code`,
    countSub: "Rampa finds the exact line that causes them (the color in your CSS, the tag in your HTML or JSX) and changes it.",
    auto: "Fixed automatically",
    manual: "Need a person or the AI",
    manualSub: "With --ai (or ai: true in the Action), Claude proposes exact edits and Rampa only applies the ones it can verify.",
    actionTitle: "On GitHub: a pull request with the fixes",
    actionSub: "Add this file as .github/workflows/accessibility.yml. It comments the report on every pull request and opens a pull request with the fixes on main.",
    actionLabel: "GitHub Actions workflow",
    cliTitle: "On your computer",
    cliSub: "Download the report (the “Download JSON” button above), save it in the Rampa folder and apply the fixes to your site's folder:",
    cliLabel: "Terminal",
    siteDir: "../my-site",
  },
};

export function FixInCode({ report }: { report: AuditReport }) {
  const { lang } = useI18n();
  const x = TXT[lang];
  const auto = report.issues.filter(codeFixable);
  const manual = report.issues.filter((i) => !codeFixable(i));
  const target = /^https?:\/\//.test(report.url) ? report.url : "./";

  const workflow = `name: ${lang === "es" ? "Accesibilidad" : "Accessibility"}
on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: write
  pull-requests: write

jobs:
  rampa:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: ${REPO}@v1
        with:
          target: ${target}
          lang: ${lang}
          min-score: 80
          fix: \${{ github.event_name == 'push' }}`;

  const cli = `git clone https://github.com/${REPO} && cd rampa
npm ci && npx playwright install chromium
npm run rampa -- fix rampa-${report.id}.json --repo ${x.siteDir} --dry-run
npm run rampa -- fix rampa-${report.id}.json --repo ${x.siteDir}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
      <div className="card space-y-5 p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ok/15 text-ok">
            <Wrench size={20} aria-hidden="true" />
          </span>
          <div>
            <p className="font-display text-lg font-semibold">{x.count(auto.length, report.issues.length)}</p>
            <p className="mt-1 text-sm text-mist-300">{x.countSub}</p>
          </div>
        </div>
        {auto.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-ok">{x.auto}</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {auto.map((i) => (
                <li key={i.id} className="rounded-full border border-ok/30 bg-ok/10 px-3 py-1 text-xs text-mist-100">
                  {i.title}
                </li>
              ))}
            </ul>
          </div>
        )}
        {manual.length > 0 && (
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-mist-200">
              <Bot size={15} aria-hidden="true" /> {x.manual}
            </h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {manual.map((i) => (
                <li key={i.id} className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-mist-300">
                  {i.title}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-mist-400">{x.manualSub}</p>
          </div>
        )}
      </div>

      <div className="space-y-6">
        <div className="card space-y-3 p-6">
          <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
            <GitPullRequest size={18} aria-hidden="true" /> {x.actionTitle}
          </h3>
          <p className="text-sm text-mist-300">{x.actionSub}</p>
          <CodeBlock label={x.actionLabel} code={workflow} tone="plain" />
        </div>
        <div className="card space-y-3 p-6">
          <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
            <Terminal size={18} aria-hidden="true" /> {x.cliTitle}
          </h3>
          <p className="text-sm text-mist-300">{x.cliSub}</p>
          <CodeBlock label={x.cliLabel} code={cli} tone="plain" />
        </div>
      </div>
    </div>
  );
}
