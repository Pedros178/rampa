/**
 * Texto a partir de un valor que llega sin tipo (CDP, axe, la página): solo cadenas, números o booleanos.
 * Un objeto devuelve "" en lugar de «[object Object]».
 */
export function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}
