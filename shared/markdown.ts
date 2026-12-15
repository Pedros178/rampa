/**
 * Markdown seguro para texto no confiable (lo que sale del sitio auditado o de la IA).
 * Lo usan el servidor (informes, pull requests, comentarios de la Action) y la interfaz
 * (lista de tareas y declaración de accesibilidad que la persona copia y pega).
 */

const ZWSP = "\u200b";

/**
 * Neutraliza texto no confiable (sale del sitio auditado o de la IA) antes de ponerlo en Markdown
 * que GitHub va a mostrar: sin HTML, sin enlaces ni imágenes, sin @menciones (que notificarían a
 * personas) y sin referencias a issues o PR (#123), que crearían enlaces cruzados.
 */
export function mdText(raw: string | null | undefined): string {
  return (raw ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([[\]!])/g, "\\$1")
    .replace(/@(?=[A-Za-z0-9_-])/g, `@${ZWSP}`)
    .replace(/#(?=\d)/g, `#${ZWSP}`)
    .replace(/\b(GH-)(?=\d)/gi, `$1${ZWSP}`);
}

/** Celda de tabla: una sola línea y sin barras verticales que rompan la tabla. */
export function mdCell(raw: string): string {
  return mdText(raw).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

/** Bloque de código cuya cerca es más larga que cualquier racha de comillas invertidas del contenido. */
export function mdCodeBlock(code: string, lang = ""): string {
  const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map((m) => m.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${lang}\n${code}\n${fence}`;
}

/** Código en línea seguro (la cerca crece si el contenido trae comillas invertidas). */
export function mdInlineCode(code: string): string {
  const text = code.replace(/\r?\n/g, " ");
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((m) => m.length));
  const fence = "`".repeat(longest + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

/** Dirección del sitio: enlace automático si es una URL http(s) limpia; si no, como código. */
export function mdUrl(raw: string): string {
  try {
    const url = new URL(raw);
    if ((url.protocol === "http:" || url.protocol === "https:") && !/[\s<>]/.test(url.href)) return `<${url.href}>`;
  } catch {
    // no es una URL: se muestra como código
  }
  return mdInlineCode(raw);
}

