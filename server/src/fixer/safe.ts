import path from "node:path";
import type { AuditReport, Issue, Lang } from "../../../shared/types.js";
import { contrastRatio, fixForeground, parseColor, toHex, type RGB } from "../audit/contrast.js";
import { cssDecls, cssRules, cssScopes, prettyCss, type CssDecl, type CssRule } from "./css.js";
import { hasAttr, isJsx, locateElement, locateText, parseElement, removeAttr, setAttr, startTags, type FoundTag } from "./locate.js";
import type { ChangeMeta, SourceFile, Workspace } from "./workspace.js";

/** Barrera que Rampa no pudo corregir sola en el código. */
export interface PendingIssue {
  issue: Issue;
  /** not_found: había arreglo, pero no se encontró el código; manual: necesita criterio humano (o la IA). */
  reason: "not_found" | "manual";
}

export interface SafeFixResult {
  pending: PendingIssue[];
  mainHtml?: string;
  mainCss?: string;
}

const T = {
  es: {
    lang: (v: string) => `Idioma de la página: lang="${v}"`,
    title: (t: string) => `Título de la página: «${t}»`,
    viewport: "Se quitó el bloqueo del zoom",
    color: (sel: string, a: string, b: string, r: string) => `${sel}: color ${a} → ${b} (contraste ${r}:1)`,
    focusRule: (sel: string) => `${sel}: el contorno se oculta solo al hacer clic, no con teclado`,
    focusDecl: (sel: string) => `${sel}: ya no se oculta el contorno del foco`,
    css: "CSS agregado",
    tabindexRemove: "Se quitó el tabindex positivo: ahora se sigue el orden del documento",
    tabindexZero: 'tabindex positivo → tabindex="0"',
    attr: (n: string, v: string) => `${n}="${v}"`,
    attrRemove: (n: string) => `Se quitó ${n}`,
    keyboard: (t: string) => `«${t}» ahora se alcanza con Tab y funciona con Enter y Espacio`,
    text: "Párrafo reescrito en lectura fácil",
    header: "Rampa: correcciones de accesibilidad",
  },
  en: {
    lang: (v: string) => `Page language: lang="${v}"`,
    title: (t: string) => `Page title: "${t}"`,
    viewport: "Zoom is no longer blocked",
    color: (sel: string, a: string, b: string, r: string) => `${sel}: color ${a} → ${b} (contrast ${r}:1)`,
    focusRule: (sel: string) => `${sel}: the outline is hidden only on mouse click, not for keyboard users`,
    focusDecl: (sel: string) => `${sel}: the focus outline is no longer hidden`,
    css: "CSS added",
    tabindexRemove: "Removed the positive tabindex: the document order is used now",
    tabindexZero: 'positive tabindex → tabindex="0"',
    attr: (n: string, v: string) => `${n}="${v}"`,
    attrRemove: (n: string) => `Removed ${n}`,
    keyboard: (t: string) => `"${t}" can now be reached with Tab and works with Enter and Space`,
    text: "Paragraph rewritten in plain language",
    header: "Rampa: accessibility fixes",
  },
};

const CSS_NOTE: Record<Lang, Record<string, string>> = {
  es: {
    "rampa-focus-visible": "WCAG 2.4.7 · foco visible al navegar con teclado",
    "rampa-reflow": "WCAG 1.4.10 · la página se reacomoda con zoom al 400 %",
    "rampa-text-spacing": "WCAG 1.4.12 · el texto no se corta si la persona aumenta el espaciado",
    "link-in-text-block": "WCAG 1.4.1 · los enlaces dentro del texto se distinguen sin depender del color",
  },
  en: {
    "rampa-focus-visible": "WCAG 2.4.7 · visible focus for keyboard users",
    "rampa-reflow": "WCAG 1.4.10 · the page reflows at 400% zoom",
    "rampa-text-spacing": "WCAG 1.4.12 · text doesn't get cut off when spacing is increased",
    "link-in-text-block": "WCAG 1.4.1 · links inside text don't rely on color alone",
  },
};

const depth = (f: SourceFile) => f.rel.split("/").length;
const posix = path.posix;

/** La página HTML auditada (si el sitio es HTML estático). */
export function findMainHtml(ws: Workspace, report: AuditReport): SourceFile | undefined {
  const htmls = ws.list("html").sort((a, b) => depth(a) - depth(b));
  if (!htmls.length) return undefined;
  let wanted = "";
  try {
    wanted = decodeURIComponent(new URL(report.finalUrl || report.url).pathname).replace(/^\/+/, "");
  } catch {
    wanted = /\.html?$/i.test(report.url) ? report.url : "";
  }
  if (wanted && !wanted.endsWith("/")) {
    const exact = htmls.find((f) => f.rel === wanted || f.rel.endsWith(`/${wanted}`) || posix.basename(f.rel) === wanted);
    if (exact) return exact;
  }
  const dir = wanted.endsWith("/") ? wanted : "";
  return (
    htmls.find((f) => f.rel === `${dir}index.html` || f.rel.endsWith(`/${dir}index.html`)) ??
    htmls.find((f) => /(^|\/)index\.html?$/i.test(f.rel)) ??
    htmls[0]
  );
}

/** La hoja de estilos principal: la que enlaza la página, o la única/la más probable del repositorio. */
export function findMainCss(ws: Workspace, html?: SourceFile): SourceFile | undefined {
  if (html) {
    for (const tag of startTags(html.text, "link")) {
      const rel = tag.attrs.get("rel");
      const href = tag.attrs.get("href");
      if (typeof rel !== "string" || !/\bstylesheet\b/i.test(rel) || typeof href !== "string") continue;
      if (/^([a-z]+:)?\/\//i.test(href)) continue;
      const clean = href.split(/[?#]/)[0];
      const candidates = clean.startsWith("/")
        ? [clean.slice(1), `public/${clean.slice(1)}`, `static/${clean.slice(1)}`]
        : [posix.normalize(posix.join(posix.dirname(html.rel), clean))];
      for (const c of candidates) {
        const f = ws.get(c);
        if (f?.kind === "css" && f.rel.endsWith(".css")) return f;
      }
    }
  }
  const css = ws.list("css").filter((f) => f.rel.endsWith(".css"));
  if (css.length === 1) return css[0];
  return css.filter((f) => /(^|\/)(styles?|main|globals?|app|index|site|base)\.css$/i.test(f.rel)).sort((a, b) => depth(a) - depth(b))[0];
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const NAMED: Record<string, RGB> = { white: [255, 255, 255], black: [0, 0, 0] };

function colorOf(value: string): { rgb: RGB; important: boolean } | null {
  const important = /!important\s*$/i.test(value);
  const raw = value.replace(/!important\s*$/i, "").trim().toLowerCase();
  if (/^rgba\(|^hsla?\(|\/\s*[\d.]+%?\s*\)$/.test(raw) && !/^rgba\([^)]*,\s*1\s*\)$/.test(raw)) return null;
  const rgb = NAMED[raw] ?? parseColor(raw);
  return rgb ? { rgb, important } : null;
}

const sameRgb = (a: RGB, b: RGB) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

function selectorTokens(sel: string): Set<string> {
  const out = new Set<string>();
  for (const m of sel.matchAll(/([.#])([\w-]+)/g)) out.add(m[1] + m[2]);
  return out;
}

export class SafeFixer {
  private readonly t: (typeof T)["es"];
  private readonly cssBlocks: { issueId: string; css: string }[] = [];
  readonly mainHtml?: SourceFile;
  readonly mainCss?: SourceFile;

  constructor(
    private readonly ws: Workspace,
    private readonly report: AuditReport,
  ) {
    this.t = T[report.lang];
    this.mainHtml = findMainHtml(ws, report);
    this.mainCss = findMainCss(ws, this.mainHtml);
  }

  run(): SafeFixResult {
    const tried = new Set<string>();
    for (const issue of this.report.issues) {
      if (this.fixIssue(issue)) tried.add(issue.id);
    }
    this.flushCss();
    const fixed = new Set(this.ws.changes.map((c) => c.issueId));
    const pending = this.report.issues
      .filter((i) => !fixed.has(i.id))
      .map((issue): PendingIssue => ({ issue, reason: tried.has(issue.id) ? "not_found" : "manual" }));
    return { pending, mainHtml: this.mainHtml?.rel, mainCss: this.mainCss?.rel };
  }

  /** Devuelve true si había un arreglo automático para este problema (se haya podido aplicar o no). */
  private fixIssue(issue: Issue): boolean {
    let attempted = false;
    switch (issue.id) {
      case "html-has-lang":
      case "html-lang-valid":
        this.fixLang(issue);
        return true;
      case "document-title":
        this.fixTitle(issue);
        return true;
      case "meta-viewport":
        this.fixViewport(issue);
        return true;
      case "color-contrast":
        this.fixContrast(issue);
        return true;
      case "tabindex":
        this.fixTabindex(issue);
        return true;
      case "rampa-keyboard-unreachable":
        this.fixUnreachable(issue);
        return true;
      case "link-in-text-block":
        this.cssBlocks.push({ issueId: issue.id, css: "p a, li a { text-decoration: underline; }" });
        return true;
      case "rampa-focus-visible":
        this.fixFocusRules(issue);
        attempted = true;
        break;
    }
    for (const p of issue.patches) {
      if (p.op === "add_css" && p.css) {
        this.cssBlocks.push({ issueId: issue.id, css: p.css });
        attempted = true;
      } else if ((p.op === "set_attribute" || p.op === "remove_attribute") && p.selector && p.name) {
        attempted = true;
        const tag = this.locate(issue, p.selector);
        if (!tag) continue;
        const file = this.ws.get(tag.file);
        const next = p.op === "set_attribute" ? setAttr(tag.text, p.name, p.value ?? "", isJsx(file)) : removeAttr(tag.text, p.name);
        this.ws.replaceAt(tag.file, tag.start, tag.text, next, {
          issueId: issue.id,
          summary: p.op === "set_attribute" ? this.t.attr(p.name, p.value ?? "") : this.t.attrRemove(p.name),
          origin: issue.source === "ai" ? "ai" : "rampa",
        });
      } else if (p.op === "set_text" && p.selector && p.value) {
        attempted = true;
        const para = this.report.adapt?.reading.hardest.find((h) => h.selector === p.selector);
        const found = para && !para.markup ? locateText(this.ws, para.text) : null;
        if (found) this.ws.replaceAt(found.file, found.start, found.text, escapeHtml(p.value), { issueId: issue.id, summary: this.t.text, origin: "ai" });
      }
    }
    return attempted;
  }

  /** HTML del elemento al que apunta un selector del informe. */
  private elementHtml(issue: Issue, selector: string): string | undefined {
    for (const v of this.report.axe) for (const n of v.nodes) if (n.target === selector && n.html) return n.html;
    const u = this.report.keyboard?.unreachable.find((x) => x.selector === selector);
    if (u?.html) return u.html;
    if (issue.selectors[0] === selector && issue.codeBefore?.trim().startsWith("<")) return issue.codeBefore;
    return undefined;
  }

  private locate(issue: Issue, selector: string): FoundTag | null {
    const html = this.elementHtml(issue, selector);
    return html ? locateElement(this.ws, html) : null;
  }

  private fixLang(issue: Issue) {
    const value = issue.patches.find((p) => p.name === "lang")?.value ?? this.report.lang;
    for (const file of this.ws.list(["html", "template", "jsx"])) {
      const tag = startTags(file.text, "html")[0];
      if (!tag) continue;
      const current = tag.attrs.get("lang");
      if (typeof current === "string" && current.trim() && issue.id === "html-has-lang") continue;
      this.ws.replaceAt(file.rel, tag.start, tag.text, setAttr(tag.text, "lang", value, isJsx(file)), { issueId: issue.id, summary: this.t.lang(value) });
    }
  }

  private fixTitle(issue: Issue) {
    const html = this.mainHtml;
    const title = issue.patches.find((p) => p.op === "insert_html")?.html?.match(/<title>([\s\S]*?)<\/title>/i)?.[1];
    if (!html || !title || /<title[\s>]/i.test(html.text)) return;
    const head = startTags(html.text, "head")[0];
    if (!head) return;
    const indent = html.text.slice(head.end).match(/^\r?\n([ \t]*)/)?.[1] ?? "  ";
    // Después de <meta charset> si lo hay (debe ir primero), si no, al abrir <head>.
    const charset = startTags(html.text, "meta").find((m) => m.start > head.end && m.attrs.has("charset"));
    const anchor = charset ?? head;
    this.ws.replaceAt(html.rel, anchor.start, anchor.text, `${anchor.text}\n${indent}<title>${title}</title>`, { issueId: issue.id, summary: this.t.title(title.replace(/&amp;/g, "&")) });
  }

  private fixViewport(issue: Issue) {
    for (const file of this.ws.list(["html", "template", "jsx"])) {
      for (const tag of startTags(file.text, "meta")) {
        const name = tag.attrs.get("name");
        const content = tag.attrs.get("content");
        if (typeof name !== "string" || name.toLowerCase() !== "viewport" || typeof content !== "string") continue;
        const parts = content.split(/\s*,\s*/).filter((part) => {
          const [k, v = ""] = part.split("=").map((s) => s.trim().toLowerCase());
          if (k === "user-scalable") return !(v === "no" || v === "0");
          if (k === "maximum-scale") return Number(v) >= 2;
          return part.trim() !== "";
        });
        const next = parts.join(", ");
        if (next !== content) this.ws.replaceAt(file.rel, tag.start, tag.text, setAttr(tag.text, "content", next, isJsx(file)), { issueId: issue.id, summary: this.t.viewport });
      }
    }
  }

  private fixTabindex(issue: Issue) {
    const NATIVE = new Set(["button", "input", "select", "textarea", "summary"]);
    for (const selector of issue.selectors) {
      const tag = this.locate(issue, selector);
      if (!tag) continue;
      const v = tag.attrs.get("tabindex");
      const n = typeof v === "string" ? Number(v.replace(/[{}]/g, "")) : NaN;
      if (!(n > 0)) continue;
      const native = NATIVE.has(tag.name) || (tag.name === "a" && hasAttr(tag, "href"));
      const file = this.ws.get(tag.file);
      const next = native ? removeAttr(tag.text, "tabindex") : setAttr(tag.text, "tabindex", "0", isJsx(file));
      this.ws.replaceAt(tag.file, tag.start, tag.text, next, { issueId: issue.id, summary: native ? this.t.tabindexRemove : this.t.tabindexZero });
    }
  }

  private fixUnreachable(issue: Issue) {
    const seen = new Set<string>();
    for (const u of this.report.keyboard?.unreachable ?? []) {
      const tag = locateElement(this.ws, u.html);
      if (!tag || seen.has(`${tag.file}:${tag.start}`)) continue;
      seen.add(`${tag.file}:${tag.start}`);
      if (hasAttr(tag, "tabindex") || ["button", "input", "select", "textarea"].includes(tag.name)) continue;
      const file = this.ws.get(tag.file);
      const role = hasAttr(tag, "role") ? "" : ' role="button"';
      const extra = isJsx(file)
        ? `${role} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}`
        : `${role} tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}"`;
      const m = tag.text.match(/^<[a-zA-Z][\w:.-]*/)!;
      const next = m[0] + extra + tag.text.slice(m[0].length);
      const label = (u.text || "").trim().slice(0, 40) || tag.name;
      this.ws.replaceAt(tag.file, tag.start, tag.text, next, { issueId: issue.id, summary: this.t.keyboard(label) });
    }
  }

  private fixFocusRules(issue: Issue) {
    const OFF = /^(none|0|0px)(\s*!important)?$/i;
    for (const file of this.ws.list(["css", "html", "template"])) {
      for (let guard = 0; guard < 50; guard++) {
        let applied = false;
        outer: for (const scope of cssScopes(file)) {
          for (const rule of cssRules(scope.text, scope.offset)) {
            if (!/:focus(?![-\w])/.test(rule.selector) || rule.selector.includes(":focus-visible")) continue;
            const decls = cssDecls(file.text, rule);
            const off = decls.filter((d) => /^outline(-style|-width)?$/.test(d.prop) && OFF.test(d.value));
            if (!off.length) continue;
            const old = file.text.slice(rule.start, rule.end);
            let next: string;
            let meta: ChangeMeta;
            if (off.length === decls.length) {
              const sel = file.text.slice(rule.start, rule.bodyStart - 1).replace(/:focus(?![-\w])/g, ":focus:not(:focus-visible)");
              next = sel + file.text.slice(rule.bodyStart - 1, rule.end);
              meta = { issueId: issue.id, summary: this.t.focusRule(rule.selector) };
            } else {
              next = removeDecls(file.text, rule, off);
              meta = { issueId: issue.id, summary: this.t.focusDecl(rule.selector) };
            }
            if (this.ws.replaceAt(file.rel, rule.start, old, next, meta)) {
              applied = true;
              break outer;
            }
          }
        }
        if (!applied) break;
      }
    }
  }

  private fixContrast(issue: Issue) {
    const v = this.report.axe.find((a) => a.id === "color-contrast");
    if (!v) return;
    type Item = { fg: RGB; bg: RGB; expected: number; tokens: Set<string> };
    const items: Item[] = [];
    for (const n of v.nodes) {
      const fg = n.contrast && parseColor(n.contrast.fg);
      const bg = n.contrast && parseColor(n.contrast.bg);
      if (!fg || !bg || !n.contrast) continue;
      const tokens = selectorTokens(n.target);
      const el = parseElement(n.html);
      const cls = el?.attrs.get("class");
      if (typeof cls === "string") for (const c of cls.split(/\s+/).filter(Boolean)) tokens.add(`.${c}`);
      const id = el?.attrs.get("id");
      if (typeof id === "string") tokens.add(`#${id}`);
      items.push({ fg, bg, expected: Number.isFinite(n.contrast.expected) ? n.contrast.expected : 4.5, tokens });
    }
    if (!items.length) return;

    type Decl = { file: SourceFile; rule: CssRule; decl: CssDecl; rgb: RGB; important: boolean; tokens: Set<string>; items: Item[] };
    const decls: Decl[] = [];
    for (const file of this.ws.list(["css", "html", "template"])) {
      for (const scope of cssScopes(file)) {
        for (const rule of cssRules(scope.text, scope.offset)) {
          for (const decl of cssDecls(file.text, rule)) {
            if (decl.prop !== "color") continue;
            const c = colorOf(decl.value);
            if (c) decls.push({ file, rule, decl, rgb: c.rgb, important: c.important, tokens: selectorTokens(rule.selector), items: [] });
          }
        }
      }
    }
    const matched = new Set<Item>();
    for (const d of decls) {
      for (const it of items) {
        if (sameRgb(it.fg, d.rgb) && [...d.tokens].some((tk) => it.tokens.has(tk))) {
          d.items.push(it);
          matched.add(it);
        }
      }
    }
    // Colores heredados (por ejemplo, de .footer): si ese color se declara una sola vez, viene de ahí.
    for (const it of items) {
      if (matched.has(it)) continue;
      const same = decls.filter((d) => sameRgb(d.rgb, it.fg));
      if (same.length === 1) same[0].items.push(it);
    }

    const plan: { d: Decl; color: RGB }[] = [];
    for (const d of decls) {
      if (!d.items.length) continue;
      const need = (c: RGB) => d.items.every((it) => contrastRatio(c, it.bg) >= it.expected + 0.05);
      const dist = (c: RGB) => Math.abs(c[0] - d.rgb[0]) + Math.abs(c[1] - d.rgb[1]) + Math.abs(c[2] - d.rgb[2]);
      const candidates = d.items.map((it) => fixForeground(it.fg, it.bg, it.expected + 0.15)).filter(need).sort((a, b) => dist(a) - dist(b));
      if (candidates[0]) plan.push({ d, color: candidates[0] });
    }
    // De atrás hacia adelante para que las posiciones sigan valiendo.
    plan.sort((a, b) => (a.d.file.rel === b.d.file.rel ? b.d.decl.start - a.d.decl.start : a.d.file.rel.localeCompare(b.d.file.rel)));
    for (const { d, color } of plan) {
      const old = d.file.text.slice(d.decl.start, d.decl.end);
      const hex = toHex(color);
      const next = old.slice(0, old.length - d.decl.value.length) + hex + (d.important ? " !important" : "");
      const ratio = Math.min(...d.items.map((it) => contrastRatio(color, it.bg))).toFixed(1);
      this.ws.replaceAt(d.file.rel, d.decl.start, old, next, { issueId: issue.id, summary: this.t.color(d.rule.selector, d.decl.value.replace(/\s*!important/i, ""), hex, ratio) });
    }
  }

  /** Agrega los bloques de CSS al final de la hoja principal (o en un <style> de la página). */
  private flushCss() {
    if (!this.cssBlocks.length) return;
    const seen = new Set<string>();
    const blocks = this.cssBlocks.filter((b) => !seen.has(b.css) && seen.add(b.css));
    const lang = this.report.lang;
    const comment = (id: string) => `/* ${CSS_NOTE[lang][id] ?? id} */`;
    const cssSummary = (id: string) => (CSS_NOTE[lang][id] ? `${this.t.css}: ${CSS_NOTE[lang][id].replace(/^WCAG [\d.]+ · /, "")}` : this.t.css);
    if (this.mainCss) {
      blocks.forEach((b, i) => {
        const head = i === 0 ? `\n/* ── ${this.t.header} ── */\n` : "\n";
        this.ws.append(this.mainCss!.rel, `${head}${comment(b.issueId)}\n${prettyCss(b.css)}\n`, { issueId: b.issueId, summary: cssSummary(b.issueId) });
      });
      return;
    }
    const html = this.mainHtml;
    if (!html) return;
    blocks.forEach((b, i) => {
      const css = `${comment(b.issueId)}\n${prettyCss(b.css)}`;
      if (i === 0) this.ws.replaceOnce(html.rel, "</head>", `<style>\n/* ── ${this.t.header} ── */\n${css}\n</style>\n</head>`, { issueId: b.issueId, summary: cssSummary(b.issueId) });
      else this.ws.replaceOnce(html.rel, "\n</style>\n</head>", `\n${css}\n</style>\n</head>`, { issueId: b.issueId, summary: cssSummary(b.issueId) });
    });
  }
}

/** Quita declaraciones de una regla y devuelve el nuevo texto de la regla completa. */
function removeDecls(text: string, rule: CssRule, remove: CssDecl[]): string {
  let out = "";
  let pos = rule.start;
  for (const d of [...remove].sort((a, b) => a.start - b.start)) {
    out += text.slice(pos, d.start);
    let end = d.end;
    const rest = text.slice(end, rule.bodyEnd);
    const semi = rest.match(/^\s*;[ \t]*/);
    if (semi) end += semi[0].length;
    out = out.replace(/[ \t]+$/, (m) => (text.slice(end, rule.bodyEnd).trim() ? m : ""));
    pos = end;
  }
  out += text.slice(pos, rule.end);
  return out;
}

export function applySafeFixes(ws: Workspace, report: AuditReport): SafeFixResult {
  return new SafeFixer(ws, report).run();
}
