import { IMPACTS, type AuditReport, type Issue, type Lang } from "../../../shared/types";
import { mdCell, mdText, mdUrl } from "../../../shared/markdown";
import { wcagLabel } from "../../../shared/wcag";
import { impactLabel, personaLabel } from "./i18n";

/**
 * Lo que una persona se lleva del informe a su trabajo diario: un plan priorizado, una lista de
 * tareas para pegar en GitHub, Jira o Trello, una hoja de cálculo y un borrador de declaración
 * de accesibilidad. Todo se genera en el navegador a partir del informe; el texto que viene del
 * sitio auditado o de la IA se neutraliza antes de ponerlo en Markdown o CSV.
 */

const RANK = Object.fromEntries(IMPACTS.map((imp, i) => [imp, i])) as Record<Issue["impact"], number>;

/** ¿Rampa ya tiene la corrección lista (aplicada y medida, o el código de antes y después)? */
export function isQuickFix(i: Issue): boolean {
  return i.autoFixed || Boolean(i.codeAfter?.trim());
}

/** Primero lo más grave; luego lo que afecta a más personas y aparece en más elementos. */
export function byPriority(a: Issue, b: Issue): number {
  return RANK[a.impact] - RANK[b.impact] || b.personas.length - a.personas.length || b.count - a.count || a.title.localeCompare(b.title);
}

export interface ActionPlan {
  /** Rampa ya tiene la corrección: se puede hacer hoy. */
  quick: Issue[];
  /** Necesitan criterio humano (un texto alternativo, un nombre, una decisión de diseño). */
  human: Issue[];
}

export function actionPlan(r: AuditReport): ActionPlan {
  const sorted = [...r.issues].sort(byPriority);
  return { quick: sorted.filter(isQuickFix), human: sorted.filter((i) => !isQuickFix(i)) };
}

const T = {
  es: {
    planTitle: (site: string) => `Plan de accesibilidad: ${site}`,
    meta: (date: string, score: number, grade: string) => `Rampa, ${date} · puntaje ${score}/100 (${grade})`,
    full: "Informe completo",
    quick: "Arreglos rápidos (Rampa ya tiene la corrección)",
    human: "Necesitan revisión de una persona",
    elements: (n: number) => `${n} ${n === 1 ? "elemento" : "elementos"}`,
    none: "No se encontraron barreras con las pruebas automáticas. Falta la revisión con personas.",
    csv: ["Prioridad", "Gravedad", "Problema", "Elementos", "WCAG", "A quién afecta", "Corrección lista", "Verificada", "Cómo arreglarlo", "Selectores"],
    yes: "sí",
    no: "no",
  },
  en: {
    planTitle: (site: string) => `Accessibility plan: ${site}`,
    meta: (date: string, score: number, grade: string) => `Rampa, ${date} · score ${score}/100 (${grade})`,
    full: "Full report",
    quick: "Quick fixes (Rampa already has the fix)",
    human: "Need a person to review",
    elements: (n: number) => `${n} ${n === 1 ? "element" : "elements"}`,
    none: "The automated tests found no barriers. Testing with people is still needed.",
    csv: ["Priority", "Severity", "Problem", "Elements", "WCAG", "Who it affects", "Fix ready", "Verified", "How to fix", "Selectors"],
    yes: "yes",
    no: "no",
  },
} satisfies Record<Lang, unknown>;

function siteName(url: string): string {
  try {
    const u = new URL(url);
    return u.host.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname);
  } catch {
    return url;
  }
}

const day = (iso: string, lang: Lang) => new Intl.DateTimeFormat(lang, { dateStyle: "long" }).format(new Date(iso));

function taskLine(i: Issue, lang: Lang): string[] {
  const t = T[lang];
  const wcag = i.wcag.length ? ` · WCAG ${i.wcag.map((w) => wcagLabel(w, lang)).join(", ")}` : "";
  return [`- [ ] **${impactLabel[lang][i.impact]}** · ${mdCell(i.title)} (${t.elements(i.count)}${wcag})`, `  ${mdCell(i.howToFix)}`];
}

/** Lista de tareas en Markdown, lista para pegar en un issue de GitHub, Jira o Trello. */
export function planMarkdown(r: AuditReport, lang: Lang, reportUrl?: string): string {
  const t = T[lang];
  const plan = actionPlan(r);
  const out = [`## ${mdCell(t.planTitle(siteName(r.url)))}`, "", t.meta(day(r.createdAt, lang), r.scoreBefore.value, r.scoreBefore.grade)];
  if (reportUrl) out.push(`${t.full}: ${mdUrl(reportUrl)}`);
  out.push("");
  if (!r.issues.length) return [...out, t.none, ""].join("\n");
  for (const [title, list] of [
    [t.quick, plan.quick],
    [t.human, plan.human],
  ] as const) {
    if (!list.length) continue;
    out.push(`### ${title}`, "", ...list.flatMap((i) => taskLine(i, lang)), "");
  }
  return out.join("\n");
}

/**
 * Celda CSV. Además de las comillas, evita la inyección de fórmulas: una celda que empieza con
 * = + - @ (o tabulador/retorno) la ejecutaría Excel o Sheets; se antepone un apóstrofo.
 */
export function csvCell(value: string | number): string {
  let s = String(value).replace(/\r\n?/g, "\n");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n;]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Hoja de cálculo con una fila por barrera (UTF-8 con BOM para que Excel respete los acentos). */
export function issuesCsv(r: AuditReport, lang: Lang): string {
  const t = T[lang];
  const rows: (string | number)[][] = [t.csv];
  [...r.issues].sort(byPriority).forEach((i, n) => {
    rows.push([
      n + 1,
      impactLabel[lang][i.impact],
      i.title,
      i.count,
      i.wcag.map((w) => wcagLabel(w, lang)).join("; "),
      i.personas.map((p) => personaLabel[lang][p]).join(", "),
      isQuickFix(i) ? t.yes : t.no,
      i.resolvedAfter === true ? t.yes : t.no,
      i.howToFix,
      i.selectors.slice(0, 5).join(" | "),
    ]);
  });
  return "﻿" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export interface StatementOptions {
  /** Nombre de la organización (opcional; si falta, queda un espacio para completar). */
  org?: string;
  /** Correo o formulario de contacto (opcional). */
  contact?: string;
  reportUrl?: string;
}

const S = {
  es: {
    title: (s: string) => `Declaración de accesibilidad de ${s}`,
    draft: (d: string) =>
      `> **Borrador generado por Rampa** a partir de una evaluación automática del ${d}. Revísalo y complétalo antes de publicarlo: las pruebas automáticas encuentran solo una parte de las barreras y no bastan para declarar conformidad.`,
    commit: (org: string, s: string) => `${org} se compromete a que ${s} pueda usarlo cualquier persona, incluidas las personas con discapacidad.`,
    orgBlank: "[Nombre de la organización]",
    standardTitle: "Estándar de referencia",
    standard: "Pautas de Accesibilidad para el Contenido Web (WCAG) 2.2, nivel AA.",
    statusTitle: "Estado de cumplimiento",
    partial: "**Parcialmente conforme**: algunas partes del sitio todavía no cumplen el estándar. Abajo están las barreras conocidas.",
    unknown: "Las pruebas automáticas no encontraron barreras. **Falta una evaluación manual** (con lectores de pantalla y con personas con discapacidad) para poder declarar conformidad.",
    knownTitle: "Barreras conocidas",
    affects: "afecta a",
    planTitle: "Qué estamos haciendo",
    plan: (q: number, h: number) =>
      [
        q ? `Tenemos lista la corrección de ${q} ${q === 1 ? "barrera" : "barreras"}.` : "",
        h ? `${h === 1 ? "Una barrera necesita" : `${h} barreras necesitan`} la revisión de una persona.` : "",
        "Fecha prevista para corregirlas: [fecha].",
      ]
        .filter(Boolean)
        .join(" "),
    methodTitle: "Cómo se evaluó",
    method: (score: number, grade: string) =>
      `Evaluación automática con Rampa: reglas WCAG de axe-core, recorrido solo con teclado, lector de pantalla, simulaciones de baja visión y daltonismo, zoom al 400 %, espaciado de texto, legibilidad y tamaño de los objetivos táctiles. Puntaje: ${score}/100 (${grade}).`,
    report: "Informe completo",
    contactTitle: "Comentarios y contacto",
    contact: (c: string) => `Si encuentras una barrera de accesibilidad en este sitio, escríbenos a ${c}. Te responderemos en un plazo de [número] días hábiles.`,
    contactBlank: "[correo o formulario de contacto]",
    dateTitle: "Fecha de esta declaración",
    date: "[fecha de publicación]. Se revisará al menos una vez al año.",
  },
  en: {
    title: (s: string) => `Accessibility statement for ${s}`,
    draft: (d: string) =>
      `> **Draft generated by Rampa** from an automated evaluation on ${d}. Review and complete it before publishing: automated tests only find some barriers and are not enough to claim conformance.`,
    commit: (org: string, s: string) => `${org} is committed to making ${s} usable by everyone, including people with disabilities.`,
    orgBlank: "[Organization name]",
    standardTitle: "Standard",
    standard: "Web Content Accessibility Guidelines (WCAG) 2.2, level AA.",
    statusTitle: "Conformance status",
    partial: "**Partially conformant**: some parts of the site do not yet meet the standard. The known barriers are listed below.",
    unknown: "The automated tests found no barriers. **A manual evaluation is still needed** (with screen readers and with disabled people) before claiming conformance.",
    knownTitle: "Known barriers",
    affects: "affects",
    planTitle: "What we are doing",
    plan: (q: number, h: number) =>
      [
        q ? `We have the fix ready for ${q} ${q === 1 ? "barrier" : "barriers"}.` : "",
        h ? `${h === 1 ? "One barrier needs" : `${h} barriers need`} a person to review it.` : "",
        "Target date to fix them: [date].",
      ]
        .filter(Boolean)
        .join(" "),
    methodTitle: "How it was evaluated",
    method: (score: number, grade: string) =>
      `Automated evaluation with Rampa: axe-core WCAG rules, keyboard-only walk, screen reader, low vision and color blindness simulations, 400% zoom, text spacing, readability and touch target size. Score: ${score}/100 (${grade}).`,
    report: "Full report",
    contactTitle: "Feedback and contact",
    contact: (c: string) => `If you find an accessibility barrier on this site, write to us at ${c}. We will reply within [number] business days.`,
    contactBlank: "[email or contact form]",
    dateTitle: "Date of this statement",
    date: "[publication date]. It will be reviewed at least once a year.",
  },
} satisfies Record<Lang, unknown>;

/**
 * Texto que escribe la propia persona (su organización, su correo): se escapa el HTML y la sintaxis de
 * enlaces, pero no se tocan @ ni # para que el correo siga funcionando al pegarlo en su sitio.
 */
function ownText(raw: string, max: number): string {
  return raw
    .trim()
    .slice(0, max)
    .replace(/\\/g, "\\\\")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([[\]!])/g, "\\$1")
    .replace(/\s+/g, " ");
}

/** Borrador de declaración de accesibilidad (modelo del W3C), con las barreras conocidas del informe. */
export function statementMarkdown(r: AuditReport, lang: Lang, opts: StatementOptions = {}): string {
  const s = S[lang];
  const name = siteName(r.url);
  const org = opts.org?.trim() ? ownText(opts.org, 120) : s.orgBlank;
  const contact = opts.contact?.trim() ? ownText(opts.contact, 200) : s.contactBlank;
  const plan = actionPlan(r);
  const out = [
    `# ${mdCell(s.title(name))}`,
    "",
    s.draft(day(r.createdAt, lang)),
    "",
    s.commit(org, mdText(name)),
    "",
    `## ${s.standardTitle}`,
    "",
    s.standard,
    "",
    `## ${s.statusTitle}`,
    "",
    r.issues.length ? s.partial : s.unknown,
    "",
  ];
  if (r.issues.length) {
    out.push(`## ${s.knownTitle}`, "");
    for (const i of [...r.issues].sort(byPriority)) {
      const wcag = i.wcag.length ? ` (WCAG ${i.wcag.map((w) => wcagLabel(w, lang)).join(", ")})` : "";
      const who = i.personas.length ? ` — ${s.affects} ${i.personas.map((p) => personaLabel[lang][p].toLowerCase()).join(", ")}` : "";
      out.push(`- ${mdCell(i.title)}${wcag}${who}.`);
    }
    out.push("", `## ${s.planTitle}`, "", s.plan(plan.quick.length, plan.human.length), "");
  }
  out.push(`## ${s.methodTitle}`, "", s.method(r.scoreBefore.value, r.scoreBefore.grade));
  if (opts.reportUrl) out.push("", `${s.report}: ${mdUrl(opts.reportUrl)}`);
  out.push("", `## ${s.contactTitle}`, "", s.contact(contact), "", `## ${s.dateTitle}`, "", s.date, "");
  return out.join("\n");
}
