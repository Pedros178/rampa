import type { AuditReport, Issue, Lang } from "../../../shared/types.js";
import type { PendingIssue } from "./safe.js";
import type { FixChange } from "./workspace.js";
import { mdCell, mdInlineCode, mdUrl } from "../lib/markdown.js";

const T = {
  es: {
    title: "♿ Correcciones de accesibilidad de Rampa",
    intro: (url: string, s: number, g: string, n: number, files: number) =>
      `Rampa auditó **${url}** (puntaje **${s}/100**, ${g}) y aplicó **${n} ${n === 1 ? "cambio" : "cambios"}** en **${files} ${files === 1 ? "archivo" : "archivos"}** del código fuente.`,
    estimate: (a: number) => `Con estas correcciones, la vista previa de Rampa estima **${a}/100**.`,
    changes: "Qué cambia",
    barrier: "Barrera",
    file: "Archivo",
    change: "Cambio",
    ai: "IA",
    review: "Necesita una persona",
    reviewIntro: "Estas barreras no se pueden corregir con seguridad de forma automática. Cómo arreglarlas:",
    notFound: "(Rampa tenía la corrección, pero no encontró el código que la produce)",
    none: "Rampa no encontró cambios seguros que aplicar en este código.",
    more: (n: number) => `…y ${n} más`,
    footer:
      "Revisa los cambios antes de fusionar: Rampa los verificó en el navegador, pero tú conoces tu sitio. Los marcados con «IA» los propuso Claude.",
  },
  en: {
    title: "♿ Rampa accessibility fixes",
    intro: (url: string, s: number, g: string, n: number, files: number) =>
      `Rampa audited **${url}** (score **${s}/100**, ${g}) and applied **${n} ${n === 1 ? "change" : "changes"}** across **${files} ${files === 1 ? "file" : "files"}** of the source code.`,
    estimate: (a: number) => `With these fixes, Rampa's preview estimates **${a}/100**.`,
    changes: "What changes",
    barrier: "Barrier",
    file: "File",
    change: "Change",
    ai: "AI",
    review: "Needs a person",
    reviewIntro: "These barriers can't be fixed safely and automatically. How to fix them:",
    notFound: "(Rampa had a fix, but couldn't find the code that produces it)",
    none: "Rampa found no safe changes to apply to this code.",
    more: (n: number) => `…and ${n} more`,
    footer: "Review the changes before merging: Rampa verified them in the browser, but you know your site. Changes marked “AI” were proposed by Claude.",
  },
};

const cell = mdCell;

/** Texto del pull request (y resumen en la terminal) con lo que se corrigió y lo que falta. */
export function fixSummaryMarkdown(report: AuditReport, changes: FixChange[], pending: PendingIssue[]): string {
  const lang: Lang = report.lang;
  const t = T[lang];
  const issues = new Map<string, Issue>(report.issues.map((i) => [i.id, i]));
  const files = new Set(changes.map((c) => c.file));
  const lines: string[] = [`## ${t.title}`, ""];
  if (!changes.length) {
    lines.push(t.none, "");
  } else {
    lines.push(t.intro(mdUrl(report.url), report.scoreBefore.value, report.scoreBefore.grade, changes.length, files.size));
    if (report.scoreAfter.value > report.scoreBefore.value) lines.push(t.estimate(report.scoreAfter.value));
    lines.push("", `### ${t.changes}`, "", `| ${t.barrier} | WCAG | ${t.file} | ${t.change} |`, "|---|---|---|---|");
    const groups = new Map<string, FixChange[]>();
    for (const c of changes) groups.set(c.issueId, [...(groups.get(c.issueId) ?? []), c]);
    const PER_ROW = 5;
    for (const [id, list] of groups) {
      const issue = issues.get(id);
      const name = issue?.title ?? id;
      const wcag = issue?.wcag.join(", ") || "—";
      const where = [...new Set(list.map((c) => mdInlineCode(c.file).replace(/\|/g, "\\|")))].join(", ");
      const what = [...new Set(list.map((c) => cell(c.summary) + (c.origin === "ai" ? ` _(${t.ai})_` : "")))];
      const shown = what.slice(0, PER_ROW).join("<br>") + (what.length > PER_ROW ? `<br>${t.more(what.length - PER_ROW)}` : "");
      lines.push(`| ${cell(name)} | ${wcag} | ${where} | ${shown} |`);
    }
    lines.push("");
  }
  if (pending.length) {
    lines.push(`### ${t.review}`, "", t.reviewIntro, "");
    for (const p of pending) {
      const wcag = p.issue.wcag.length ? ` (WCAG ${p.issue.wcag.join(", ")})` : "";
      lines.push(`- **${mdCell(p.issue.title)}**${wcag}: ${mdCell(p.issue.howToFix)}${p.reason === "not_found" ? ` ${t.notFound}` : ""}`);
    }
    lines.push("");
  }
  lines.push(`<sub>${t.footer}</sub>`, "");
  return lines.join("\n");
}
