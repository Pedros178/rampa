import type { Box, Experience, ExperienceMoment, FocusStep, KeyboardResult, Lang, MomentFlag, UnreachableElement } from "../../../shared/types.js";
import { config } from "../config.js";
import { roleName } from "../lib/messages.js";
import type { KeyFrame } from "./keyboard.js";
import { GENERIC_LINK_TEXT } from "./screenreader.js";
import type { AuditSession } from "./session.js";

/**
 * «Vívelo»: convierte el recorrido real con el teclado en una experiencia en primera persona.
 * Todo sale de lo que se midió (capturas, foco, nombres accesibles): nada es inventado.
 */

interface GoalRule {
  re: RegExp;
  es: string;
  en: string;
}

const GOALS: GoalRule[] = [
  { re: /(carrito|cesta|bolsa|cart|basket|comprar|buy now|añadir|agregar|add to)/i, es: "añadir un producto al carrito", en: "add a product to the cart" },
  { re: /(trámite|tramite|cita|solicitud|solicitar|apply|appointment|book)/i, es: "hacer un trámite", en: "complete a request" },
  { re: /(suscrib|newsletter|boletín|subscribe|sign up|regístrate|registrarme)/i, es: "suscribirme", en: "subscribe" },
  { re: /(buscar|búsqueda|search)/i, es: "buscar algo en el sitio", en: "search the site" },
  { re: /(contacto|contáctanos|escríbenos|contact)/i, es: "contactar a la empresa", en: "contact the company" },
  { re: /(ver la colección|ver productos|catálogo|tienda|shop|products|ver más)/i, es: "ver los productos", en: "browse the products" },
];

export interface GoalPick {
  goal: string;
  /** El elemento que necesito y que el teclado nunca alcanza. */
  blockedBy?: UnreachableElement;
  /** Parada (1…n) en la que llego al elemento que necesito. */
  reachedAt?: number;
}

/** Elige una tarea realista: primero una que el teclado no permite completar (es lo que hay que ver), luego una que sí. */
export function pickGoal(lang: Lang, keyboard: KeyboardResult): GoalPick {
  for (const rule of GOALS) {
    const blocked = keyboard.unreachable.find((u) => rule.re.test(u.text));
    if (blocked) return { goal: rule[lang], blockedBy: blocked };
  }
  for (const rule of GOALS) {
    const step = keyboard.steps.find((s) => rule.re.test(s.name));
    if (step) return { goal: rule[lang], reachedAt: step.index };
  }
  if (keyboard.unreachable[0]) {
    const u = keyboard.unreachable[0];
    return { goal: lang === "es" ? `usar «${u.text || "un botón"}»` : `use “${u.text || "a button"}”`, blockedBy: u };
  }
  return { goal: lang === "es" ? "recorrer la página completa" : "go through the whole page" };
}

/** La misma tarea, medida otra vez después de las correcciones. */
export function retarget(goal: GoalPick, before: KeyboardResult, after: KeyboardResult): GoalPick {
  if (goal.blockedBy) {
    const blocked = goal.blockedBy;
    if (after.unreachable.some((u) => u.selector === blocked.selector)) return goal;
    const step = after.steps.find((s) => s.selector === blocked.selector || (blocked.text !== "" && s.name === blocked.text));
    return { goal: goal.goal, reachedAt: step?.index };
  }
  if (goal.reachedAt) {
    const original = before.steps.find((s) => s.index === goal.reachedAt);
    const step = original && after.steps.find((s) => s.selector === original.selector);
    return { goal: goal.goal, reachedAt: step?.index };
  }
  return { goal: goal.goal };
}

export function speechFor(lang: Lang, step: Pick<FocusStep, "role" | "name">): string {
  const role = roleName(lang, step.role);
  return step.name && /\p{L}/u.test(step.name) ? `${role}, ${step.name}` : role;
}

export function flagsFor(step: FocusStep): MomentFlag[] {
  const flags: MomentFlag[] = [];
  if (!step.visibleIndicator) flags.push("invisible");
  if (!step.name || !/\p{L}/u.test(step.name)) flags.push("unnamed");
  else if (step.role === "link" && GENERIC_LINK_TEXT.has(step.name.trim().toLowerCase())) flags.push("vague");
  return flags;
}

const C = {
  es: {
    startBlind: (goal: string) => `Abro la página. Quiero ${goal}. No veo la pantalla: uso un lector de pantalla y la tecla Tab.`,
    startKey: (goal: string) => `Abro la página. Quiero ${goal}. No puedo usar el mouse: me muevo con la tecla Tab.`,
    untitled: "Página sin título",
    stepBlind: (speech: string) => `Tab. Escucho: «${speech}».`,
    unnamedBlind: (role: string) => `Tab. Solo escucho «${role}». ¿${role} de qué? No sé qué hace.`,
    vagueBlind: (name: string) => `Tab. Escucho «${name}». ¿De qué? Fuera de contexto no me dice nada.`,
    stepKey: (name: string) => `Tab. El foco pasa a «${name}».`,
    invisibleKey: "Tab. ¿Dónde estoy? No veo ningún recuadro: el foco es invisible.",
    blockedBlind: (text: string, goal: string) => `El lector nunca me ofrece «${text}». Para mí ese botón no existe: no puedo ${goal}.`,
    blockedKey: (text: string, goal: string) => `Veo «${text}» en la pantalla, pero con Tab nunca llego. No puedo ${goal}.`,
    trap: "El foco quedó atrapado: la tecla Tab ya no me deja salir de aquí.",
    reached: (name: string, goal: string) => `Llego a «${name}». Puedo ${goal}.`,
    end: "Recorrí la página completa con el teclado.",
    more: (n: number) => `… y ${n} paradas más.`,
  },
  en: {
    startBlind: (goal: string) => `I open the page. I want to ${goal}. I can't see the screen: I use a screen reader and the Tab key.`,
    startKey: (goal: string) => `I open the page. I want to ${goal}. I can't use a mouse: I move with the Tab key.`,
    untitled: "Untitled page",
    stepBlind: (speech: string) => `Tab. I hear: “${speech}”.`,
    unnamedBlind: (role: string) => `Tab. All I hear is “${role}”. What ${role.toLowerCase()}? I don't know what it does.`,
    vagueBlind: (name: string) => `Tab. I hear “${name}”. About what? Out of context it tells me nothing.`,
    stepKey: (name: string) => `Tab. Focus moves to “${name}”.`,
    invisibleKey: "Tab. Where am I? I don't see any outline: focus is invisible.",
    blockedBlind: (text: string, goal: string) => `The screen reader never offers me “${text}”. For me that button doesn't exist: I can't ${goal}.`,
    blockedKey: (text: string, goal: string) => `I can see “${text}” on screen, but Tab never gets there. I can't ${goal}.`,
    trap: "Focus got trapped: the Tab key won't let me out of here.",
    reached: (name: string, goal: string) => `I reach “${name}”. I can ${goal}.`,
    end: "I went through the whole page with the keyboard.",
    more: (n: number) => `… and ${n} more stops.`,
  },
};

/** Lleva a la vista el elemento que no se puede alcanzar y guarda cómo se ve (para el final de la historia). */
export async function captureTarget(session: AuditSession, selector: string, name: string): Promise<{ image: string; box: Box | null } | null> {
  try {
    const box = await session.run<Box | null>(`(() => {
      let el = null; try { el = document.querySelector(${JSON.stringify(selector)}); } catch (e) {}
      if (!el) return null;
      el.scrollIntoView({ block: "center", inline: "nearest" });
      return window.__rampa.viewportBox(el);
    })()`);
    await session.page.waitForTimeout(120);
    const image = await session.screenshotFrame(name);
    await session.page.evaluate("window.scrollTo(0, 0)");
    return { image, box };
  } catch {
    return null;
  }
}

export function buildExperience(
  lang: Lang,
  input: { title: string; keyboard: KeyboardResult; frames: KeyFrame[]; goal: GoalPick; target: { image: string; box: Box | null } | null },
): Experience {
  const c = C[lang];
  const { keyboard, frames, goal } = input;
  const frameAt = new Map(frames.map((f) => [f.index, f]));
  const moments: ExperienceMoment[] = [];

  moments.push({
    kind: "start",
    image: frameAt.get(0)?.image ?? null,
    box: null,
    speech: input.title || c.untitled,
    caption: { blind: c.startBlind(goal.goal), keyboard: c.startKey(goal.goal) },
    flags: [],
  });

  const lastFrame = Math.max(0, ...frames.map((f) => f.index));
  const until = goal.reachedAt ? Math.min(goal.reachedAt, lastFrame) : lastFrame;
  for (const step of keyboard.steps) {
    if (step.index > until) break;
    const frame = frameAt.get(step.index);
    if (!frame) continue;
    const flags = flagsFor(step);
    const role = roleName(lang, step.role);
    const speech = speechFor(lang, step);
    const blind = flags.includes("unnamed") ? c.unnamedBlind(role) : flags.includes("vague") ? c.vagueBlind(step.name) : c.stepBlind(speech);
    const keyboardCaption = flags.includes("invisible") ? c.invisibleKey : c.stepKey(step.name && /\p{L}/u.test(step.name) ? step.name : role);
    moments.push({ kind: "step", image: frame.image, box: frame.vbox, speech, caption: { blind, keyboard: keyboardCaption }, flags });
  }

  let outcome: Experience["outcome"] = "success";
  const shown = moments.length - 1;
  if (goal.reachedAt && goal.reachedAt <= lastFrame) {
    const step = keyboard.steps.find((s) => s.index === goal.reachedAt);
    const text = step?.name || roleName(lang, step?.role ?? "");
    const last = moments[moments.length - 1];
    moments.push({ kind: "done", image: last.image, box: last.box, speech: last.speech, caption: { blind: c.reached(text, goal.goal), keyboard: c.reached(text, goal.goal) }, flags: [] });
  } else if (goal.blockedBy && keyboard.unreachable.some((u) => u.selector === goal.blockedBy!.selector)) {
    outcome = "blocked";
    const more = keyboard.steps.length - shown;
    const text = goal.blockedBy.text || (lang === "es" ? "ese botón" : "that button");
    const blind = (more > 0 ? `${c.more(more)} ` : "") + c.blockedBlind(text, goal.goal);
    const key = (more > 0 ? `${c.more(more)} ` : "") + c.blockedKey(text, goal.goal);
    moments.push({ kind: "blocked", image: input.target?.image ?? null, box: input.target?.box ?? null, speech: "", caption: { blind, keyboard: key }, flags: [] });
  } else if (keyboard.trapped) {
    outcome = "blocked";
    const last = moments[moments.length - 1];
    moments.push({ kind: "trap", image: last.image, box: last.box, speech: last.speech, caption: { blind: c.trap, keyboard: c.trap }, flags: [] });
  } else {
    const last = moments[moments.length - 1];
    moments.push({ kind: "done", image: last.image, box: null, speech: "", caption: { blind: c.end, keyboard: c.end }, flags: [] });
  }

  return { goal: goal.goal, outcome, viewport: config.viewport, moments };
}
