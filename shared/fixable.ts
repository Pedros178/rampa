import type { Issue } from "./types.js";

/** Barreras que el corrector de código de Rampa (`rampa fix`) arregla sin IA. */
export const CODE_FIX_IDS = new Set([
  "html-has-lang",
  "html-lang-valid",
  "document-title",
  "meta-viewport",
  "color-contrast",
  "tabindex",
  "rampa-keyboard-unreachable",
  "rampa-focus-visible",
  "rampa-reflow",
  "rampa-text-spacing",
  "link-in-text-block",
]);

/** ¿Rampa puede corregir esta barrera directamente en el código fuente, sin IA? */
export function codeFixable(issue: Issue): boolean {
  return CODE_FIX_IDS.has(issue.id) || issue.patches.some((p) => p.op === "add_css" || p.op === "set_attribute" || p.op === "remove_attribute" || p.op === "set_text");
}
