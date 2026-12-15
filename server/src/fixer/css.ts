import type { SourceFile } from "./workspace.js";

/** Regla CSS «hoja» (sin bloques anidados) con posiciones absolutas dentro del archivo. */
export interface CssRule {
  selector: string;
  start: number;
  bodyStart: number;
  bodyEnd: number;
  end: number;
}

export interface CssDecl {
  prop: string;
  value: string;
  /** Posiciones de «prop: value» (sin el punto y coma). */
  start: number;
  end: number;
}

/** Fragmentos de CSS de un archivo: el archivo entero o sus bloques <style>. */
export function cssScopes(file: SourceFile): { offset: number; text: string }[] {
  if (file.kind === "css") return [{ offset: 0, text: file.text }];
  const out: { offset: number; text: string }[] = [];
  for (const m of file.text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    out.push({ offset: m.index + m[0].indexOf(">") + 1, text: m[1] });
  }
  return out;
}

/** Quita comentarios y cadenas conservando las posiciones (los reemplaza por espacios). */
function blank(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, (m) => (m.startsWith("/*") ? " ".repeat(m.length) : m[0] + " ".repeat(m.length - 2) + m[m.length - 1]));
}

export function cssRules(text: string, offset = 0): CssRule[] {
  const src = blank(text);
  const rules: CssRule[] = [];
  const stack: { selStart: number; brace: number; hasChild: boolean }[] = [];
  let segStart = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") {
      if (stack.length) stack[stack.length - 1].hasChild = true;
      stack.push({ selStart: segStart, brace: i, hasChild: false });
      segStart = i + 1;
    } else if (ch === "}") {
      const open = stack.pop();
      if (open && !open.hasChild) {
        const rawSel = src.slice(open.selStart, open.brace);
        const lead = rawSel.length - rawSel.trimStart().length;
        const selector = text.slice(open.selStart + lead, open.brace).trim();
        if (selector && !selector.startsWith("@")) {
          rules.push({ selector, start: offset + open.selStart + lead, bodyStart: offset + open.brace + 1, bodyEnd: offset + i, end: offset + i + 1 });
        }
      }
      segStart = i + 1;
    } else if (ch === ";") {
      segStart = i + 1;
    }
  }
  return rules;
}

/** Declaraciones del cuerpo de una regla. */
export function cssDecls(fileText: string, rule: CssRule): CssDecl[] {
  const body = fileText.slice(rule.bodyStart, rule.bodyEnd);
  const clean = blank(body);
  const out: CssDecl[] = [];
  let depth = 0;
  let segStart = 0;
  const flush = (end: number) => {
    const raw = clean.slice(segStart, end);
    const colon = raw.indexOf(":");
    if (colon > 0) {
      const lead = raw.length - raw.trimStart().length;
      const trail = raw.length - raw.trimEnd().length;
      const prop = raw.slice(0, colon).trim().toLowerCase();
      const value = body.slice(segStart + colon + 1, end - trail).trim();
      if (/^-?[a-z-]+$/.test(prop)) out.push({ prop, value, start: rule.bodyStart + segStart + lead, end: rule.bodyStart + end - trail });
    }
  };
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === ";" && depth === 0) {
      flush(i);
      segStart = i + 1;
    }
  }
  flush(clean.length);
  return out;
}

/** Da formato legible a CSS compacto (una declaración por línea). */
export function prettyCss(css: string): string {
  let out = "";
  let indent = 0;
  let depth = 0;
  const pad = () => "  ".repeat(indent);
  let line = "";
  const push = (s: string) => {
    if (s.trim()) out += pad() + s.trim() + "\n";
  };
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "{" && depth === 0) {
      push(line.trim().replace(/\s*,\s*/g, ", ") + " {");
      line = "";
      indent++;
    } else if (ch === "}" && depth === 0) {
      push(line.trim() ? line.trim().replace(/\s*:\s*/, ": ").replace(/;?$/, ";") : "");
      line = "";
      indent = Math.max(0, indent - 1);
      push("}");
    } else if (ch === ";" && depth === 0) {
      push(line.trim().replace(/\s*:\s*/, ": ") + ";");
      line = "";
    } else {
      line += ch === "\n" ? " " : ch;
    }
  }
  push(line);
  return out.trimEnd();
}
