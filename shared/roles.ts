import type { Lang } from "./types.js";

const ROLE_NAMES: Record<Lang, Record<string, string>> = {
  es: { link: "Enlace", button: "Botón", textbox: "Campo de texto", searchbox: "Buscador", combobox: "Lista desplegable", checkbox: "Casilla", radio: "Opción", iframe: "Marco", slider: "Control deslizante", summary: "Resumen", tab: "Pestaña", menuitem: "Opción de menú", switch: "Interruptor" },
  en: { link: "Link", button: "Button", textbox: "Text field", searchbox: "Search field", combobox: "Drop-down", checkbox: "Checkbox", radio: "Radio button", iframe: "Frame", slider: "Slider", summary: "Summary", tab: "Tab", menuitem: "Menu item", switch: "Switch" },
};

/** Nombre legible de un rol ARIA, en el idioma pedido. */
export function roleName(lang: Lang, role: string): string {
  return ROLE_NAMES[lang][role] ?? (lang === "es" ? "Elemento" : "Element");
}
