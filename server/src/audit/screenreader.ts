import type { Box, Lang, ScreenReaderResult, SpeechLine, SpeechProblem } from "../../../shared/types.js";
import type { AuditSession } from "./session.js";

/** Subconjunto del nodo de accesibilidad de Chrome DevTools Protocol que usamos. */
interface AXValue {
  type?: string;
  value?: unknown;
}
export interface AXNode {
  nodeId: string;
  ignored: boolean;
  role?: AXValue;
  name?: AXValue;
  properties?: { name: string; value: AXValue }[];
  childIds?: string[];
  parentId?: string;
  backendDOMNodeId?: number;
}

const MAX_LINES = 400;

export const GENERIC_LINK_TEXT = new Set([
  "aquí", "aqui", "click aquí", "clic aquí", "haz clic aquí", "haga clic aquí", "pulsa aquí", "leer más", "ver más", "más", "mas", "más info",
  "más información", "saber más", "ver", "enlace", "link", "here", "click here", "read more", "more", "learn more", "more info", "see more", "details", "detalles",
]);

/** Texto alternativo que no describe nada: nombres de archivo o palabras genéricas. */
export function isBadAlt(alt: string): boolean {
  const a = alt.trim().toLowerCase();
  if (!a) return false;
  if (/\.(jpe?g|png|gif|webp|svg|avif|bmp)$/.test(a)) return true;
  if (/^(img|dsc|image|photo|foto|pic|screenshot)[-_ ]?\d+/.test(a)) return true;
  return ["image", "imagen", "foto", "photo", "picture", "img", "icon", "icono", "graphic", "gráfico", "banner"].includes(a);
}

const words: Record<Lang, Record<string, string>> = {
  es: {
    heading: "Encabezado nivel {level}", link: "Enlace", button: "Botón", image: "Imagen", textbox: "Campo de texto", searchbox: "Campo de búsqueda",
    combobox: "Lista desplegable", checkbox: "Casilla", radio: "Opción", switch: "Interruptor", slider: "Control deslizante", spinbutton: "Selector numérico",
    listbox: "Lista de opciones", list: "Lista, {n} elementos", navigation: "Navegación", main: "Contenido principal", banner: "Cabecera del sitio",
    contentinfo: "Pie de página", complementary: "Contenido complementario", search: "Búsqueda", form: "Formulario", region: "Región",
    dialog: "Diálogo", alertdialog: "Alerta", table: "Tabla", iframe: "Marco", checked: "marcada", unchecked: "no marcada",
    noName: "sin nombre", noLabel: "sin etiqueta", noAlt: "Imagen sin descripción", noTitle: "sin título",
    pNoName: "no dice para qué sirve", pNoLabel: "campo sin etiqueta", pNoAlt: "imagen sin texto alternativo", pBadAlt: "descripción que no describe nada",
    pGeneric: "texto de enlace poco claro", pEmptyHeading: "encabezado vacío",
  },
  en: {
    heading: "Heading level {level}", link: "Link", button: "Button", image: "Image", textbox: "Text field", searchbox: "Search field",
    combobox: "Drop-down", checkbox: "Checkbox", radio: "Radio button", switch: "Switch", slider: "Slider", spinbutton: "Spin button",
    listbox: "List box", list: "List, {n} items", navigation: "Navigation", main: "Main content", banner: "Site header",
    contentinfo: "Footer", complementary: "Complementary content", search: "Search", form: "Form", region: "Region",
    dialog: "Dialog", alertdialog: "Alert", table: "Table", iframe: "Frame", checked: "checked", unchecked: "not checked",
    noName: "no name", noLabel: "no label", noAlt: "Unlabeled image", noTitle: "untitled",
    pNoName: "doesn't say what it does", pNoLabel: "field without a label", pNoAlt: "image without alt text", pBadAlt: "alt text that describes nothing",
    pGeneric: "unclear link text", pEmptyHeading: "empty heading",
  },
};

const LANDMARKS = new Set(["navigation", "main", "banner", "contentinfo", "complementary", "search", "form", "region"]);
const FIELDS = new Set(["textbox", "searchbox", "combobox", "checkbox", "radio", "switch", "slider", "spinbutton", "listbox"]);

function prop(node: AXNode, name: string): unknown {
  return node.properties?.find((p) => p.name === name)?.value?.value;
}

interface PendingLine {
  text: string;
  role: string;
  problem?: string;
  problemCode?: SpeechProblem;
  nodeId?: number;
}

export function linearize(nodes: AXNode[], lang: Lang): { pending: PendingLine[]; headings: { level: number; text: string }[]; landmarks: string[]; truncated: boolean } {
  const w = words[lang];
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const pending: PendingLine[] = [];
  const headings: { level: number; text: string }[] = [];
  const landmarks: string[] = [];
  let truncated = false;

  const push = (line: PendingLine) => {
    if (pending.length >= MAX_LINES) {
      truncated = true;
      return;
    }
    const prev = pending[pending.length - 1];
    if (line.role === "text" && prev?.role === "text" && !prev.problem && prev.text.length + line.text.length < 220) {
      prev.text = `${prev.text} ${line.text}`.replace(/\s+/g, " ");
      return;
    }
    pending.push(line);
  };

  const backend = (n: AXNode): number | undefined => n.backendDOMNodeId ?? (n.parentId ? byId.get(n.parentId)?.backendDOMNodeId : undefined);

  const walk = (id: string, depth: number) => {
    if (truncated || depth > 200) return;
    const node = byId.get(id);
    if (!node) return;
    const children = () => node.childIds?.forEach((c) => walk(c, depth + 1));
    if (node.ignored) return children();
    const role = String(node.role?.value ?? "");
    const name = String(node.name?.value ?? "").replace(/\s+/g, " ").trim();
    const nodeId = backend(node);

    if (role === "heading") {
      const level = Number(prop(node, "level") ?? 2);
      headings.push({ level, text: name });
      push({ text: `${w.heading.replace("{level}", String(level))}, ${name || w.noName}`, role, ...(name ? {} : { problem: w.pEmptyHeading, problemCode: "empty_heading" as const }), nodeId });
      return;
    }
    if (role === "link" || role === "button" || role === "menuitem" || role === "tab") {
      const label = role === "link" ? w.link : w.button;
      const generic = role === "link" && GENERIC_LINK_TEXT.has(name.toLowerCase());
      const problem = !name ? { problem: w.pNoName, problemCode: "no_name" as const } : generic ? { problem: w.pGeneric, problemCode: "generic_link" as const } : {};
      push({ text: name ? `${label}, ${name}` : `${label} ${w.noName}`, role, ...problem, nodeId });
      return;
    }
    if (role === "image" || role === "img") {
      if (!name) push({ text: w.noAlt, role: "image", problem: w.pNoAlt, problemCode: "no_alt", nodeId });
      else push({ text: `${w.image}, ${name}`, role: "image", ...(isBadAlt(name) ? { problem: w.pBadAlt, problemCode: "bad_alt" as const } : {}), nodeId });
      return;
    }
    if (FIELDS.has(role)) {
      const checked = prop(node, "checked");
      const state = checked === undefined ? "" : `, ${checked === true || checked === "true" ? w.checked : w.unchecked}`;
      push({ text: `${w[role] ?? role}, ${name || w.noLabel}${state}`, role, ...(name ? {} : { problem: w.pNoLabel, problemCode: "no_label" as const }), nodeId });
      return;
    }
    if (LANDMARKS.has(role)) {
      landmarks.push(role);
      push({ text: name ? `${w[role]}, ${name}` : w[role], role: "landmark", nodeId });
      return children();
    }
    if (role === "list") {
      const items = (node.childIds ?? []).filter((c) => byId.get(c)?.role?.value === "listitem").length;
      push({ text: w.list.replace("{n}", String(items)), role, nodeId });
      return children();
    }
    if (role === "dialog" || role === "alertdialog" || role === "table") {
      push({ text: name ? `${w[role]}, ${name}` : w[role], role, nodeId });
      return children();
    }
    if (role === "Iframe" || role === "iframe") {
      push({ text: `${w.iframe}, ${name || w.noTitle}`, role: "iframe", ...(name ? {} : { problem: w.pNoName, problemCode: "no_name" as const }), nodeId });
      return;
    }
    if (role === "StaticText") {
      if (name) push({ text: name.length > 300 ? `${name.slice(0, 299)}…` : name, role: "text", nodeId });
      return;
    }
    if (role === "InlineTextBox" || role === "LineBreak" || role === "separator") return;
    return children();
  };

  if (nodes.length) walk(nodes[0].nodeId, 0);
  return { pending, headings, landmarks, truncated };
}

async function boxFor(session: AuditSession, backendNodeId: number | undefined): Promise<Box | null> {
  if (!backendNodeId) return null;
  try {
    const { model } = await session.cdp.send("DOM.getBoxModel", { backendNodeId });
    const q = model.border;
    const xs = [q[0], q[2], q[4], q[6]];
    const ys = [q[1], q[3], q[5], q[7]];
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x: Math.round(x), y: Math.round(y), width: Math.round(Math.max(...xs) - x), height: Math.round(Math.max(...ys) - y) };
  } catch {
    return null;
  }
}

export async function runScreenReader(session: AuditSession): Promise<ScreenReaderResult> {
  await session.page.evaluate("window.scrollTo(0, 0)");
  await session.cdp.send("DOM.getDocument", { depth: 0 }).catch(() => undefined);
  await session.cdp.send("Accessibility.enable").catch(() => undefined);
  const { nodes } = await session.cdp.send("Accessibility.getFullAXTree", {});
  const { pending, headings, landmarks, truncated } = linearize(nodes as unknown as AXNode[], session.lang);
  const scrollY = await session.page.evaluate<number>("window.scrollY");
  const lines: SpeechLine[] = [];
  for (let i = 0; i < pending.length; i++) {
    const p = pending[i];
    const box = await boxFor(session, p.nodeId);
    lines.push({ id: i, text: p.text, role: p.role, problem: p.problem, problemCode: p.problemCode, box: box ? { ...box, y: box.y + scrollY } : null });
  }
  return { lines, headings, landmarks, problems: lines.filter((l) => l.problem).length, truncated };
}

/** Versión rápida (sin posiciones) para el agente: lo que leería un lector de pantalla ahora mismo. */
export async function readTranscript(session: AuditSession): Promise<ReturnType<typeof linearize>> {
  await session.cdp.send("Accessibility.enable").catch(() => undefined);
  const { nodes } = await session.cdp.send("Accessibility.getFullAXTree", {});
  return linearize(nodes as unknown as AXNode[], session.lang);
}
