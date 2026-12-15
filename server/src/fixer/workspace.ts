import fs from "node:fs";
import path from "node:path";

export type SourceKind = "html" | "css" | "jsx" | "template";

export interface SourceFile {
  /** Ruta relativa a la raíz del repositorio, con «/». */
  rel: string;
  kind: SourceKind;
  original: string;
  text: string;
}

/** Un cambio aplicado a un archivo, para el resumen del pull request. */
export interface FixChange {
  file: string;
  issueId: string;
  summary: string;
  before: string;
  after: string;
  origin: "rampa" | "ai";
}

export type ChangeMeta = Pick<FixChange, "issueId" | "summary"> & { origin?: FixChange["origin"] };

const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", ".next", ".nuxt", ".svelte-kit", ".astro", ".output",
  ".vercel", ".turbo", ".cache", "coverage", "vendor", "rampa-report", "test-results", "playwright-report",
]);

const KINDS: Record<string, SourceKind> = {
  ".html": "html", ".htm": "html",
  ".css": "css", ".scss": "css", ".less": "css",
  ".jsx": "jsx", ".tsx": "jsx",
  ".vue": "template", ".svelte": "template", ".astro": "template", ".php": "template",
  ".hbs": "template", ".handlebars": "template", ".ejs": "template", ".njk": "template", ".liquid": "template", ".erb": "template",
};

const MAX_FILE_BYTES = 400_000;
const MAX_FILES = 3000;

export type ReplaceResult = { ok: true } | { ok: false; reason: "no_file" | "missing" | "ambiguous" | "noop" };

/** Copia en memoria del código fuente del sitio: todos los arreglos se aplican aquí y al final se escriben. */
export class Workspace {
  readonly files = new Map<string, SourceFile>();
  readonly changes: FixChange[] = [];

  constructor(readonly root: string) {}

  static load(root: string): Workspace {
    const ws = new Workspace(path.resolve(root));
    const walk = (dir: string) => {
      if (ws.files.size >= MAX_FILES) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const e of entries) {
        if (ws.files.size >= MAX_FILES) return;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (!SKIP_DIRS.has(e.name) && !e.name.startsWith(".")) walk(full);
          continue;
        }
        if (!e.isFile()) continue;
        const kind = KINDS[path.extname(e.name).toLowerCase()];
        if (!kind || /\.min\.css$/i.test(e.name)) continue;
        const stat = fs.statSync(full);
        if (stat.size > MAX_FILE_BYTES) continue;
        const text = fs.readFileSync(full, "utf8");
        const rel = path.relative(ws.root, full).split(path.sep).join("/");
        ws.files.set(rel, { rel, kind, original: text, text });
      }
    };
    walk(ws.root);
    return ws;
  }

  /** Para pruebas: un espacio de trabajo con archivos dados. */
  static fromFiles(files: Record<string, string>, root = "/repo"): Workspace {
    const ws = new Workspace(root);
    for (const [rel, text] of Object.entries(files)) {
      const kind = KINDS[path.extname(rel).toLowerCase()];
      if (kind) ws.files.set(rel, { rel, kind, original: text, text });
    }
    return ws;
  }

  list(kinds?: SourceKind | SourceKind[]): SourceFile[] {
    const want = kinds === undefined ? null : new Set(Array.isArray(kinds) ? kinds : [kinds]);
    return [...this.files.values()].filter((f) => !want || want.has(f.kind));
  }

  get(rel: string): SourceFile | undefined {
    return this.files.get(rel);
  }

  private record(file: SourceFile, before: string, after: string, meta: ChangeMeta) {
    this.changes.push({ file: file.rel, before, after, issueId: meta.issueId, summary: meta.summary, origin: meta.origin ?? "rampa" });
  }

  /** Reemplaza un fragmento que debe aparecer exactamente una vez en el archivo. */
  replaceOnce(rel: string, search: string, replace: string, meta: ChangeMeta): ReplaceResult {
    const file = this.files.get(rel);
    if (!file) return { ok: false, reason: "no_file" };
    if (!search || search === replace) return { ok: false, reason: "noop" };
    const first = file.text.indexOf(search);
    if (first < 0) return { ok: false, reason: "missing" };
    if (file.text.indexOf(search, first + 1) >= 0) return { ok: false, reason: "ambiguous" };
    file.text = file.text.slice(0, first) + replace + file.text.slice(first + search.length);
    this.record(file, search, replace, meta);
    return { ok: true };
  }

  /** Reemplaza el texto en una posición conocida (comprueba que siga ahí). */
  replaceAt(rel: string, start: number, oldText: string, newText: string, meta: ChangeMeta): boolean {
    const file = this.files.get(rel);
    if (!file || oldText === newText || file.text.slice(start, start + oldText.length) !== oldText) return false;
    file.text = file.text.slice(0, start) + newText + file.text.slice(start + oldText.length);
    this.record(file, oldText, newText, meta);
    return true;
  }

  append(rel: string, text: string, meta: ChangeMeta): boolean {
    const file = this.files.get(rel);
    if (!file || !text.trim()) return false;
    const sep = file.text.length === 0 || file.text.endsWith("\n") ? "" : "\n";
    file.text += sep + text;
    this.record(file, "", text.trim(), meta);
    return true;
  }

  changed(): SourceFile[] {
    return [...this.files.values()].filter((f) => f.text !== f.original);
  }

  /** Escribe en disco los archivos modificados y devuelve sus rutas relativas. */
  write(): string[] {
    const out: string[] = [];
    for (const f of this.changed()) {
      fs.writeFileSync(path.join(this.root, f.rel), f.text);
      out.push(f.rel);
    }
    return out;
  }
}
