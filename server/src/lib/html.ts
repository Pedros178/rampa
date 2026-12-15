/** Escapa texto para meterlo en HTML (contenido o atributos entre comillas). */
export function escapeHtml(raw: string): string {
  return raw.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

/** Recorta un texto a `max` caracteres (sin cortar a la mitad un par sustituto) y quita espacios de más. */
export function clip(raw: string, max: number): string {
  const text = raw.replace(/\s+/g, " ").trim();
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : text;
}
