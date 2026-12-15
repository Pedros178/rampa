import type { SourceFile, Workspace } from "./workspace.js";

/** Etiqueta de apertura encontrada en un archivo fuente. */
export interface StartTag {
  start: number;
  end: number;
  text: string;
  name: string;
  attrs: Map<string, string | true>;
}

export interface FoundTag extends StartTag {
  file: string;
}

const TAG_RE = /<([a-zA-Z][\w:.-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|\{[^{}]*\}|[^\s"'>]+))?)*)\s*\/?>/g;
const ATTR_RE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^{}]*)\}|([^\s"'>]+)))?/g;

/** Nombres de atributo de JSX → HTML, para comparar. */
const JSX_NAMES: Record<string, string> = { classname: "class", htmlfor: "for", tabindex: "tabindex" };

function decode(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

const squash = (s: string) => decode(s).replace(/\s+/g, " ").trim();

export function parseAttrs(raw: string): Map<string, string | true> {
  const attrs = new Map<string, string | true>();
  for (const m of raw.matchAll(ATTR_RE)) {
    const lower = m[1].toLowerCase();
    const name = JSX_NAMES[lower] ?? lower;
    const value = m[2] ?? m[3] ?? m[5] ?? (m[4] !== undefined ? `{${m[4]}}` : undefined);
    if (!attrs.has(name)) attrs.set(name, value === undefined ? true : value);
  }
  return attrs;
}

export function startTags(text: string, name?: string): StartTag[] {
  const out: StartTag[] = [];
  const want = name?.toLowerCase();
  for (const m of text.matchAll(TAG_RE)) {
    const tagName = m[1].toLowerCase();
    if (want && tagName !== want) continue;
    out.push({ start: m.index, end: m.index + m[0].length, text: m[0], name: tagName, attrs: parseAttrs(m[2] ?? "") });
  }
  return out;
}

/** Lee la primera etiqueta y el texto visible de un fragmento de HTML del DOM (por ejemplo, el de axe). */
export function parseElement(html: string): { name: string; attrs: Map<string, string | true>; text: string } | null {
  const m = html.match(/^\s*<([a-zA-Z][\w:.-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/);
  if (!m) return null;
  const text = squash(html.slice(m[0].length).replace(/<[^>]*>/g, " "));
  return { name: m[1].toLowerCase(), attrs: parseAttrs(m[2] ?? ""), text };
}

/** Atributos que casi siempre identifican al elemento. */
const STRONG = new Set(["id", "name", "src", "href", "placeholder", "for", "action", "alt", "aria-label", "title", "onclick", "data-testid", "value", "srcset"]);
const IGNORE = new Set(["style"]);

const classes = (v: string | true | undefined) => (typeof v === "string" ? new Set(v.split(/\s+/).filter(Boolean)) : new Set<string>());

function score(target: NonNullable<ReturnType<typeof parseElement>>, cand: StartTag, source: string): number {
  let s = 0;
  for (const [k, v] of target.attrs) {
    if (IGNORE.has(k)) continue;
    const c = cand.attrs.get(k);
    if (c === undefined) continue;
    if (k === "class") {
      const a = classes(v);
      const b = classes(c);
      const shared = [...a].filter((x) => b.has(x)).length;
      if (shared && shared === a.size && shared === b.size) s += 2;
      else if (shared) s += 1;
      continue;
    }
    const same = typeof v === "string" && typeof c === "string" ? squash(v) === squash(c) : v === c;
    if (same) s += STRONG.has(k) ? 3 : 1;
    else if (STRONG.has(k) && typeof c === "string" && !c.startsWith("{")) s -= 3;
  }
  if (target.text) {
    const after = squash(source.slice(cand.end, cand.end + 600).replace(/<[^>]*>/g, " "));
    const prefix = target.text.slice(0, 40);
    if (after.startsWith(prefix)) s += 3;
  }
  return s;
}

/**
 * Encuentra en el código fuente la etiqueta que produjo un elemento del DOM. Compara atributos
 * distintivos y el texto que le sigue; solo responde si hay un único mejor candidato.
 */
export function locateElement(ws: Workspace, html: string): FoundTag | null {
  const target = parseElement(html);
  if (!target) return null;
  let best: FoundTag | null = null;
  let bestScore = -Infinity;
  let second = -Infinity;
  const files = ws.list(["html", "jsx", "template"]);
  for (const file of files) {
    for (const tag of startTags(file.text, target.name)) {
      const s = score(target, tag, file.text);
      if (s > bestScore) {
        second = bestScore;
        bestScore = s;
        best = { ...tag, file: file.rel };
      } else if (s > second) {
        second = s;
      }
    }
  }
  if (!best || bestScore < 3 || bestScore === second) return null;
  return best;
}

function escapeAttr(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

export const isJsx = (file: SourceFile | undefined) => file?.kind === "jsx";

const JSX_OUT: Record<string, string> = { tabindex: "tabIndex", for: "htmlFor", class: "className" };

function attrPattern(name: string): RegExp {
  const alt = Object.entries(JSX_OUT).find(([html]) => html === name.toLowerCase())?.[1];
  const names = alt ? `${name}|${alt}` : name;
  return new RegExp(`\\s(?:${names})(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|\\{[^{}]*\\}|[^\\s"'>]+))?(?=[\\s/>])`, "i");
}

/** Pone (o cambia) un atributo en el texto de una etiqueta de apertura. */
export function setAttr(tag: string, name: string, value: string, jsx = false): string {
  const outName = jsx ? (JSX_OUT[name] ?? name) : name;
  const outValue = jsx && name === "tabindex" && /^-?\d+$/.test(value) ? `{${value}}` : `"${escapeAttr(value)}"`;
  const piece = ` ${outName}=${outValue}`;
  const re = attrPattern(name);
  if (re.test(tag)) return tag.replace(re, piece);
  const m = tag.match(/^<[a-zA-Z][\w:.-]*/);
  if (!m) return tag;
  return m[0] + piece + tag.slice(m[0].length);
}

export function removeAttr(tag: string, name: string): string {
  return tag.replace(attrPattern(name), "");
}

export function hasAttr(tag: StartTag, name: string): boolean {
  return tag.attrs.has(name.toLowerCase());
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Busca un texto visible (por ejemplo, un párrafo) en el código fuente, tolerando saltos de línea
 * y espacios distintos. Devuelve la posición exacta solo si aparece una única vez en todo el sitio.
 */
export function locateText(ws: Workspace, text: string): { file: string; start: number; text: string } | null {
  const words = squash(text).split(" ").filter(Boolean);
  if (words.length < 4) return null;
  const re = new RegExp(words.map(escapeRe).join("\\s+"), "g");
  let found: { file: string; start: number; text: string } | null = null;
  for (const file of ws.list(["html", "jsx", "template"])) {
    for (const m of file.text.matchAll(re)) {
      if (found) return null;
      found = { file: file.rel, start: m.index, text: m[0] };
    }
  }
  return found;
}
