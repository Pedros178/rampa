import type { Box, FocusStep, KeyboardResult } from "../../../shared/types.js";
import { config } from "../config.js";
import { roleName } from "../lib/messages.js";
import type { AuditSession } from "./session.js";

type Styles = Record<string, string>;

interface ActiveInfo {
  kind: "body" | "element" | "iframe";
  selector?: string;
  tag?: string;
  role?: string;
  name?: string;
  box?: Box | null;
  vbox?: Box | null;
  styles?: Styles | null;
}

interface StepProbe {
  a: ActiveInfo;
  prevStyles: Styles | null;
  prevVbox: Box | null;
}

const SKIP_LINK = /(saltar|ir al contenido|ir a contenido|skip|jump to)/i;

/** Lo que se veía en pantalla en cada parada del teclado (para «Vívelo»). */
export interface KeyFrame {
  /** 0 = la página al llegar, antes del primer Tab. */
  index: number;
  image: string;
  /** Elemento con foco, en coordenadas de la pantalla. */
  vbox: Box | null;
}

export type KeyboardRun = KeyboardResult & { frames: KeyFrame[] };

/**
 * Recorre la página con la tecla Tab, como una persona que no usa mouse.
 * Para saber si el foco es visible compara los estilos de cada elemento con foco y sin foco
 * (los estilos "sin foco" se leen justo después de pasar al siguiente elemento).
 */
export async function runKeyboard(
  session: AuditSession,
  opts: { maxSteps?: number; live?: boolean; frames?: { prefix: string; max: number } } = {},
): Promise<KeyboardRun> {
  const maxSteps = opts.maxSteps ?? 70;
  const live = opts.live ?? true;
  const { page } = session;
  const frames: KeyFrame[] = [];
  const grab = async (index: number, vbox: Box | null) => {
    if (!opts.frames || frames.length > opts.frames.max) return;
    try {
      frames.push({ index, vbox, image: await session.screenshotFrame(`${opts.frames.prefix}-${index}.jpg`) });
    } catch {
      // una captura fallida no detiene el recorrido
    }
  };

  await session.evaluate(`(() => {
    const ae = document.activeElement; if (ae && ae.blur) ae.blur();
    window.scrollTo(0, 0);
    if (document.body) { document.body.setAttribute("tabindex", "-1"); document.body.focus({ preventScroll: true }); document.body.removeAttribute("tabindex"); }
  })()`);

  await grab(0, null);
  const steps: FocusStep[] = [];
  const focusedStyles: Styles[] = [];
  const visits = new Map<string, number>();
  let reachedEnd = false;
  let trapped = false;
  let trapSelector: string | undefined;

  const reportPrev = (prevVbox: Box | null, visible: boolean) => {
    const prev = steps[steps.length - 1];
    if (!live || !prev) return;
    session.sink.emit({
      type: "focus",
      box: prevVbox,
      viewport: config.viewport,
      label: `${roleName(session.lang, prev.role)} «${prev.name || "—"}»`,
      visible,
    });
    if (!visible) session.log("keyboardNoIndicator", { i: prev.index, name: prev.name || prev.tag }, "found");
    else if (prev.index <= 3 || prev.index % 6 === 0) session.log("keyboardFocus", { i: prev.index, role: roleName(session.lang, prev.role), name: prev.name || "—" });
  };

  for (let i = 1; i <= maxSteps; i++) {
    if (session.signal.aborted) break;
    await page.keyboard.press("Tab");
    await page.waitForTimeout(live ? 90 : 40);
    const prev = steps[steps.length - 1];
    const probe = await session.run<StepProbe>(`(() => {
      const a = window.__rampa.active();
      const p = ${prev ? JSON.stringify(prev.selector) : "null"};
      let pe = null; try { pe = p ? document.querySelector(p) : null; } catch (e) {}
      return { a, prevStyles: p ? window.__rampa.stylesOf(p) : null, prevVbox: pe ? window.__rampa.viewportBox(pe) : null };
    })()`);

    if (prev) {
      const visible = await session.run<boolean>(
        `window.__rampa.indicatorVisible(${JSON.stringify(focusedStyles[focusedStyles.length - 1])}, ${JSON.stringify(probe.prevStyles)})`,
      );
      prev.visibleIndicator = visible;
      reportPrev(probe.prevVbox, visible);
    }

    const a = probe.a;
    if (a.kind === "body" || !a.selector) {
      reachedEnd = true;
      break;
    }
    if (steps.length > 0 && a.selector === steps[0].selector) {
      reachedEnd = true;
      break;
    }
    const count = (visits.get(a.selector) ?? 0) + 1;
    visits.set(a.selector, count);
    if (count >= 3) {
      trapped = true;
      trapSelector = a.selector;
      break;
    }
    if (count > 1) continue; // ya registrado; puede ser parte de un ciclo
    steps.push({
      index: steps.length + 1,
      selector: a.selector,
      tag: a.tag ?? "",
      role: a.role ?? "",
      name: a.name ?? "",
      box: a.box ?? null,
      visibleIndicator: true,
    });
    focusedStyles.push(a.styles ?? {});
    await grab(steps.length, a.vbox ?? null);
  }

  // El último elemento: comparamos quitándole el foco.
  const last = steps[steps.length - 1];
  if (last && !reachedEnd && !trapped) {
    const unfocused = await session.run<Styles | null>(`(() => {
      const ae = document.activeElement; if (ae && ae.blur) ae.blur();
      return window.__rampa.stylesOf(${JSON.stringify(last.selector)});
    })()`);
    last.visibleIndicator = await session.run<boolean>(
      `window.__rampa.indicatorVisible(${JSON.stringify(focusedStyles[focusedStyles.length - 1])}, ${JSON.stringify(unfocused)})`,
    );
  }

  const stepSelectors = new Set(steps.map((s) => s.selector));
  const unreachable = (
    await session.run<KeyboardResult["unreachable"]>("window.__rampa.unreachableClickables(25)")
  ).filter((u) => !stepSelectors.has(u.selector));

  const skipLink = steps.slice(0, 3).some((s) => s.role === "link" && SKIP_LINK.test(s.name));
  const missingIndicator = steps.filter((s) => !s.visibleIndicator).length;

  await session.evaluate("(() => { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); window.scrollTo(0, 0); })()");
  if (live) session.sink.emit({ type: "focus", box: null, viewport: config.viewport, label: "", visible: true });

  if (live) {
    session.log("keyboardDone", { n: steps.length, missing: missingIndicator });
    if (trapped) {
      const name = steps.find((s) => s.selector === trapSelector)?.name ?? trapSelector ?? "";
      session.log("keyboardTrap", { name }, "found");
    }
    if (unreachable.length) session.log("keyboardUnreachable", { n: unreachable.length }, "found");
  }

  return { steps, reachedEnd, trapped, trapSelector, skipLink, unreachable, missingIndicator, frames };
}
