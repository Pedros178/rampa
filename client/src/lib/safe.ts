/**
 * Devuelve un enlace solo si es seguro: rutas propias ("/…") o direcciones http/https.
 * Cualquier otra cosa (javascript:, data:, //otro-sitio…) se descarta.
 */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\")) return url;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}
