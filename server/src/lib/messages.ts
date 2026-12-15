import type { Lang } from "../../../shared/types.js";

const es = {
  queued: "En cola, posición {n}…",
  opening: "Abriendo {url} en un navegador real…",
  loaded: "Página cargada: «{title}»",
  loadFailed: "No se pudo abrir la página ({reason}).",
  rulesStart: "Revisando la página con axe-core (WCAG 2.2 AA)…",
  rulesDone: "{n} tipos de problema detectados por las reglas automáticas.",
  rulesNone: "Las reglas automáticas no encontraron problemas.",
  keyboardStart: "Navegando solo con el teclado (tecla Tab)…",
  keyboardFocus: "Tab {i}: {role} «{name}»",
  keyboardNoIndicator: "Tab {i}: «{name}» recibe el foco, pero no se ve dónde está.",
  keyboardDone: "{n} paradas con el teclado; {missing} sin indicador de foco visible.",
  keyboardTrap: "El foco quedó atrapado en «{name}».",
  keyboardUnreachable: "{n} elementos clicables no se pueden alcanzar con el teclado.",
  srStart: "Leyendo la página como un lector de pantalla…",
  srDone: "{n} frases leídas; {problems} serían confusas para una persona ciega.",
  visionStart: "Simulando baja visión y daltonismo…",
  visionDone: "Simulaciones listas.",
  agentStart: "El agente de IA toma el control del navegador…",
  agentSkip: "Modo reglas: sin agente de IA.",
  agentDone: "El agente terminó: {n} problemas explicados.",
  agentFailed: "El agente de IA no pudo terminar ({reason}). Se usa el informe por reglas.",
  agentTurn: "Turno {n} del agente…",
  fixesStart: "Aplicando correcciones en una copia de la página…",
  fixesApplied: "{n} correcciones aplicadas. Volviendo a medir…",
  fixesDone: "Puntaje: {before} → {after}.",
  reportDone: "Informe listo.",
  blockedRequest: "Petición bloqueada por seguridad: {url}",
};

const en: typeof es = {
  queued: "Queued, position {n}…",
  opening: "Opening {url} in a real browser…",
  loaded: "Page loaded: “{title}”",
  loadFailed: "Couldn't open the page ({reason}).",
  rulesStart: "Checking the page with axe-core (WCAG 2.2 AA)…",
  rulesDone: "{n} kinds of issue found by the automated rules.",
  rulesNone: "The automated rules found no issues.",
  keyboardStart: "Navigating with the keyboard only (Tab key)…",
  keyboardFocus: "Tab {i}: {role} “{name}”",
  keyboardNoIndicator: "Tab {i}: “{name}” gets focus, but you can't see where it is.",
  keyboardDone: "{n} keyboard stops; {missing} without a visible focus indicator.",
  keyboardTrap: "Focus got trapped in “{name}”.",
  keyboardUnreachable: "{n} clickable elements can't be reached with the keyboard.",
  srStart: "Reading the page like a screen reader…",
  srDone: "{n} phrases read; {problems} would confuse a blind person.",
  visionStart: "Simulating low vision and color blindness…",
  visionDone: "Simulations ready.",
  agentStart: "The AI agent takes control of the browser…",
  agentSkip: "Rules mode: no AI agent.",
  agentDone: "The agent finished: {n} issues explained.",
  agentFailed: "The AI agent couldn't finish ({reason}). Using the rules report.",
  agentTurn: "Agent turn {n}…",
  fixesStart: "Applying fixes to a copy of the page…",
  fixesApplied: "{n} fixes applied. Measuring again…",
  fixesDone: "Score: {before} → {after}.",
  reportDone: "Report ready.",
  blockedRequest: "Request blocked for safety: {url}",
};

export type MessageKey = keyof typeof es;
const dict: Record<Lang, typeof es> = { es, en };

export function t(lang: Lang, key: MessageKey, params: Record<string, string | number> = {}): string {
  return dict[lang][key].replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? ""));
}

export { roleName } from "../../../shared/roles.js";
