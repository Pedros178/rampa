import type { AxeViolation, Box, Impact, Issue, KeyboardResult, Lang, Patch, Persona, ScreenReaderResult } from "../../../shared/types.js";
import { isBestPractice } from "./axe.js";
import { entry } from "./catalog.js";
import { fixForeground, parseColor, toHex } from "./contrast.js";

/** Problemas detectados por pruebas automáticas (reproducibles). De aquí sale el puntaje. */
export interface RuleFindings {
  axe: AxeViolation[];
  keyboard: KeyboardResult;
  screenReader: ScreenReaderResult;
  /** Idioma detectado del contenido (para la corrección de lang). */
  contentLang: string;
  /** Texto del h1 o del dominio, para la corrección del título. */
  titleHint: string;
}

const PERSONAS_BY_TAG: Record<string, Persona[]> = {
  "1.1.1": ["screen_reader"],
  "1.3.1": ["screen_reader"],
  "1.4.3": ["low_vision", "color_blind"],
  "2.1.1": ["keyboard"],
  "2.4.4": ["screen_reader"],
  "2.4.7": ["keyboard"],
  "4.1.2": ["screen_reader"],
};

function personasFor(v: AxeViolation): Persona[] {
  const set = new Set<Persona>();
  for (const w of v.wcag) PERSONAS_BY_TAG[w]?.forEach((p) => set.add(p));
  return set.size ? [...set] : ["screen_reader"];
}

const truncate = (s: string, n = 320) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function attr(html: string, name: string): string | null {
  const m = html.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return m ? (m[2] ?? m[3] ?? "") : null;
}

const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Ejemplo de código corregido a partir del fragmento original. */
function exampleAfter(ruleId: string, html: string, lang: Lang, extra: { color?: string; contentLang?: string } = {}): string | undefined {
  const firstTag = html.match(/^<([a-z0-9-]+)/i)?.[1] ?? "";
  const es = lang === "es";
  switch (ruleId) {
    case "image-alt":
      return html.replace(/^<img/i, `<img alt="${es ? "Describe aquí lo que muestra la imagen" : "Describe what the image shows"}"`);
    case "button-name":
    case "link-name":
      return html.replace(/^<([a-z0-9-]+)/i, `<$1 aria-label="${es ? "Acción que realiza" : "What it does"}"`);
    case "label":
    case "select-name": {
      const id = attr(html, "id") ?? "campo";
      const placeholder = attr(html, "placeholder");
      const withId = attr(html, "id") ? html : html.replace(/^<([a-z]+)/i, `<$1 id="${id}"`);
      return `<label for="${id}">${escapeAttr(placeholder ?? (es ? "Nombre del campo" : "Field name"))}</label>\n${withId}`;
    }
    case "color-contrast":
      return extra.color ? `/* ${es ? "mismo tono, contraste suficiente" : "same hue, enough contrast"} */\ncolor: ${extra.color};` : undefined;
    case "html-has-lang":
    case "html-lang-valid":
      return `<html lang="${extra.contentLang ?? (es ? "es" : "en")}">`;
    case "document-title":
      return `<title>${es ? "Nombre de la página | Nombre del sitio" : "Page name | Site name"}</title>`;
    case "meta-viewport":
      return `<meta name="viewport" content="width=device-width, initial-scale=1">`;
    case "tabindex":
      return html.replace(/tabindex\s*=\s*["']?\d+["']?/i, 'tabindex="0"');
    case "rampa-focus-visible":
      return ":focus-visible {\n  outline: 3px solid #2563eb;\n  outline-offset: 2px;\n}";
    case "rampa-keyboard-unreachable":
      if (!firstTag) return undefined;
      return html
        .replace(new RegExp(`^<${firstTag}`, "i"), '<button type="button"')
        .replace(/\sonclick\s*=\s*("[^"]*"|'[^']*')/i, "")
        .replace(new RegExp(`</${firstTag}>$`, "i"), "</button>");
    case "heading-order":
      return html.replace(/^<h[1-6]/i, "<h2").replace(/<\/h[1-6]>$/i, "</h2>");
    case "landmark-one-main":
    case "region":
      return "<header>…</header>\n<main>…</main>\n<footer>…</footer>";
    case "link-in-text-block":
      return "p a {\n  text-decoration: underline;\n}";
    case "rampa-bad-alt":
      return `<img src="…" alt="${es ? "Taza de gres verde mar de 350 ml con asa redonda" : "350 ml sea-green stoneware mug with a round handle"}">`;
    case "rampa-generic-link":
      return es ? `<a href="…">Leer más<span class="sr-only"> sobre [tema del enlace]</span></a>` : `<a href="…">Read more<span class="sr-only"> about [link topic]</span></a>`;
    default:
      return undefined;
  }
}

/**
 * Lo mismo que hace «rampa fix» en el código: el elemento entra en el orden del Tab como botón.
 * (En el código también se agrega la activación con Enter o Espacio; aquí no, porque los atributos on* no se aplican en la página.)
 */
function unreachablePatches(u: { selector: string; html: string }): Patch[] {
  const open = u.html.match(/^<([a-zA-Z][\w-]*)([^>]*)>?/);
  if (!open) return [];
  const tag = open[1].toLowerCase();
  const attrs = open[2] ?? "";
  if (["button", "input", "select", "textarea"].includes(tag) || /\stabindex\s*=/i.test(attrs)) return [];
  const patches: Patch[] = [{ op: "set_attribute", selector: u.selector, name: "tabindex", value: "0" }];
  if (!/\srole\s*=/i.test(attrs)) patches.push({ op: "set_attribute", selector: u.selector, name: "role", value: "button" });
  return patches;
}

const FOCUS_CSS = ":focus-visible{outline:3px solid #2563eb !important;outline-offset:2px !important;box-shadow:0 0 0 6px rgba(37,99,235,.25) !important}";

/** Correcciones seguras que se pueden aplicar sin IA. */
function autoPatches(v: AxeViolation, f: RuleFindings): Patch[] {
  const patches: Patch[] = [];
  switch (v.id) {
    case "color-contrast":
      for (const n of v.nodes) {
        const fg = n.contrast && parseColor(n.contrast.fg);
        const bg = n.contrast && parseColor(n.contrast.bg);
        if (!fg || !bg || !n.target || !n.contrast) continue;
        const target = (Number.isFinite(n.contrast.expected) ? n.contrast.expected : 4.5) + 0.15;
        patches.push({ op: "set_style", selector: n.target, name: "color", value: toHex(fixForeground(fg, bg, target)) });
      }
      break;
    case "html-has-lang":
    case "html-lang-valid":
      patches.push({ op: "set_attribute", selector: "html", name: "lang", value: f.contentLang });
      break;
    case "document-title":
      patches.push({ op: "insert_html", selector: "head", position: "beforeend", html: `<title>${escapeAttr(f.titleHint)}</title>` });
      break;
    case "label":
    case "select-name":
      for (const n of v.nodes) {
        const ph = attr(n.html, "placeholder") ?? attr(n.html, "title");
        if (ph && n.target) patches.push({ op: "set_attribute", selector: n.target, name: "aria-label", value: ph });
      }
      break;
    case "meta-viewport":
      patches.push({ op: "set_attribute", selector: 'meta[name="viewport"]', name: "content", value: "width=device-width, initial-scale=1" });
      break;
    case "tabindex":
      for (const n of v.nodes) if (n.target) patches.push({ op: "set_attribute", selector: n.target, name: "tabindex", value: "0" });
      break;
    case "scrollable-region-focusable":
      for (const n of v.nodes) if (n.target) patches.push({ op: "set_attribute", selector: n.target, name: "tabindex", value: "0" });
      break;
    case "link-in-text-block":
      for (const n of v.nodes) if (n.target) patches.push({ op: "set_style", selector: n.target, name: "text-decoration", value: "underline" });
      break;
  }
  return patches;
}

function boxes(list: (Box | null)[]): Box[] {
  return list.filter((b): b is Box => Boolean(b)).slice(0, 25);
}

export function buildRuleIssues(f: RuleFindings, lang: Lang): Issue[] {
  const issues: Issue[] = [];

  for (const v of f.axe) {
    const cat = entry(v.id, lang);
    const first = v.nodes[0];
    let color: string | undefined;
    if (v.id === "color-contrast" && first?.contrast) {
      const fg = parseColor(first.contrast.fg);
      const bg = parseColor(first.contrast.bg);
      if (fg && bg) color = toHex(fixForeground(fg, bg, (Number.isFinite(first.contrast.expected) ? first.contrast.expected : 4.5) + 0.15));
    }
    const impact: Impact = isBestPractice(v) && v.impact === "critical" ? "serious" : v.impact;
    issues.push({
      id: v.id,
      source: "rules",
      title: cat?.title ?? v.help,
      impact: cat?.impact ?? impact,
      personas: cat?.personas ?? personasFor(v),
      wcag: v.wcag,
      explanation: cat?.explanation ?? v.description,
      howToFix: cat?.fix ?? (first?.summary || v.help),
      codeBefore: first ? truncate(first.html) : undefined,
      codeAfter: first ? exampleAfter(v.id, first.html, lang, { color, contentLang: f.contentLang }) : undefined,
      selectors: v.nodes.map((n) => n.target).filter(Boolean),
      ruleIds: [v.id],
      count: v.total,
      boxes: boxes(v.nodes.map((n) => n.box)),
      patches: autoPatches(v, f),
      autoFixed: false,
    });
  }

  const k = f.keyboard;
  const noIndicator = k.steps.filter((s) => !s.visibleIndicator);
  if (noIndicator.length > 0) {
    const cat = entry("rampa-focus-visible", lang)!;
    issues.push({
      id: "rampa-focus-visible",
      source: "rules",
      title: cat.title,
      impact: noIndicator.length >= Math.max(3, k.steps.length * 0.3) ? "serious" : "moderate",
      personas: cat.personas,
      wcag: ["2.4.7"],
      explanation: cat.explanation,
      howToFix: cat.fix,
      codeBefore: "*:focus { outline: none; }",
      codeAfter: exampleAfter("rampa-focus-visible", "", lang),
      selectors: noIndicator.map((s) => s.selector),
      ruleIds: ["rampa-focus-visible"],
      count: noIndicator.length,
      boxes: boxes(noIndicator.map((s) => s.box)),
      patches: [{ op: "add_css", css: FOCUS_CSS }],
      autoFixed: false,
    });
  }

  if (k.unreachable.length > 0) {
    const cat = entry("rampa-keyboard-unreachable", lang)!;
    const sample = k.unreachable[0];
    issues.push({
      id: "rampa-keyboard-unreachable",
      source: "rules",
      title: cat.title,
      impact: "critical",
      personas: cat.personas,
      wcag: ["2.1.1"],
      explanation: cat.explanation + (sample.text ? (lang === "es" ? ` Por ejemplo: «${sample.text}».` : ` For example: “${sample.text}”.`) : ""),
      howToFix: cat.fix,
      codeBefore: sample.html,
      codeAfter: exampleAfter("rampa-keyboard-unreachable", sample.html, lang),
      selectors: k.unreachable.map((u) => u.selector),
      ruleIds: ["rampa-keyboard-unreachable"],
      count: k.unreachable.length,
      boxes: boxes(k.unreachable.map((u) => u.box)),
      patches: k.unreachable.flatMap(unreachablePatches),
      autoFixed: false,
    });
  }

  if (k.trapped && k.trapSelector) {
    const cat = entry("rampa-keyboard-trap", lang)!;
    const step = k.steps.find((s) => s.selector === k.trapSelector);
    issues.push({
      id: "rampa-keyboard-trap",
      source: "rules",
      title: cat.title,
      impact: "critical",
      personas: cat.personas,
      wcag: ["2.1.2"],
      explanation: cat.explanation,
      howToFix: cat.fix,
      selectors: [k.trapSelector],
      ruleIds: ["rampa-keyboard-trap"],
      count: 1,
      boxes: boxes([step?.box ?? null]),
      patches: [],
      autoFixed: false,
    });
  }

  const sr = f.screenReader;
  const generic = sr.lines.filter((l) => l.problemCode === "generic_link");
  if (generic.length) {
    const cat = entry("rampa-generic-link", lang)!;
    issues.push({
      id: "rampa-generic-link",
      source: "rules",
      title: cat.title,
      impact: "moderate",
      personas: cat.personas,
      wcag: ["2.4.4"],
      explanation: cat.explanation,
      howToFix: cat.fix,
      codeBefore: generic[0].text,
      codeAfter: exampleAfter("rampa-generic-link", "", lang),
      selectors: [],
      ruleIds: ["rampa-generic-link"],
      count: generic.length,
      boxes: boxes(generic.map((l) => l.box)),
      patches: [],
      autoFixed: false,
    });
  }

  const badAlt = sr.lines.filter((l) => l.problemCode === "bad_alt");
  if (badAlt.length) {
    const cat = entry("rampa-bad-alt", lang)!;
    issues.push({
      id: "rampa-bad-alt",
      source: "rules",
      title: cat.title,
      impact: "serious",
      personas: cat.personas,
      wcag: ["1.1.1"],
      explanation: cat.explanation,
      howToFix: cat.fix,
      codeBefore: badAlt[0].text,
      codeAfter: exampleAfter("rampa-bad-alt", "", lang),
      selectors: [],
      ruleIds: ["rampa-bad-alt"],
      count: badAlt.length,
      boxes: boxes(badAlt.map((l) => l.box)),
      patches: [],
      autoFixed: false,
    });
  }

  return sortIssues(issues);
}

const ORDER: Record<Impact, number> = { critical: 0, serious: 1, moderate: 2, minor: 3 };

export function sortIssues(issues: Issue[]): Issue[] {
  return issues.sort((a, b) => ORDER[a.impact] - ORDER[b.impact] || b.count - a.count);
}
