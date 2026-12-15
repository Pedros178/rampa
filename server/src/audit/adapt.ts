import type {
  AdaptResult,
  Box,
  ClippedText,
  ElementCrop,
  Issue,
  Lang,
  NarrowShot,
  ReadingParagraph,
  ReadingResult,
  ReflowOffender,
  ReflowResult,
  TextSpacingResult,
  TouchResult,
  TouchStatus,
  TouchTarget,
} from "../../../shared/types.js";
import { config } from "../config.js";
import { entry } from "./catalog.js";
import { readingLang, readingLevel, readingScore, scoreText, type ReadingLang, type TextStats } from "./readability.js";
import type { AuditSession } from "./session.js";

/** 1280 px al 400 % de zoom = 320 px de ancho: la definición de WCAG 1.4.10. */
export const NARROW = { width: 320, height: 640 };
const NARROW_MAX_HEIGHT = 2400;

interface ReflowProbe {
  vw: number;
  overflowPx: number;
  clipped: number;
  offenders: (ReflowOffender & { rules: string[] })[];
}

interface Block {
  selector: string;
  text: string;
  markup: boolean;
  box: Box | null;
}

/** Fase «adaptaciones»: zoom, espaciado de texto, lectura fácil y tamaño de los objetivos táctiles. */
export async function runAdapt(session: AuditSession, contentLang: string): Promise<AdaptResult> {
  const touch = await checkTouch(session);
  const reading = await checkReading(session, contentLang);
  const spacing = await checkSpacing(session, "spacing.jpg");
  const reflow = await checkReflow(session, "reflow-before.jpg", true);
  return { reflow, spacing, reading, touch };
}

export async function checkTouch(session: AuditSession): Promise<TouchResult> {
  await session.page.evaluate("window.scrollTo(0, 0)");
  const targets = await session.run<TouchTarget[]>("window.__rampa.touchTargets(160)");
  const counts: Record<TouchStatus, number> = { fail: 0, small: 0, ok: 0, inline: 0 };
  for (const t of targets) counts[t.status]++;
  return { targets, counts };
}

export async function checkReading(session: AuditSession, contentLang: string): Promise<ReadingResult> {
  const blocks = await session.run<Block[]>("window.__rampa.readableBlocks(150)");
  return analyzeReading(blocks, readingLang(contentLang));
}

const ZERO: TextStats = { words: 0, sentences: 0, syllables: 0, longSentences: 0 };

/** Puntaje global (ponderado por palabras) y los párrafos más difíciles. */
export function analyzeReading(blocks: Pick<Block, "selector" | "text" | "markup">[], lang: ReadingLang | null): ReadingResult {
  const empty: ReadingResult = {
    lang,
    formula: lang ? (lang === "es" ? "inflesz" : "flesch") : null,
    score: null,
    level: null,
    words: 0,
    sentences: 0,
    avgSentence: 0,
    longSentences: 0,
    hardCount: 0,
    hardest: [],
  };
  if (!lang) return empty;
  const scored = blocks.map((b) => ({ block: b, ...scoreText(b.text, lang) }));
  const total = scored.reduce(
    (acc, x) => ({
      words: acc.words + x.stats.words,
      sentences: acc.sentences + x.stats.sentences,
      syllables: acc.syllables + x.stats.syllables,
      longSentences: acc.longSentences + x.stats.longSentences,
    }),
    ZERO,
  );
  const base = { ...empty, words: total.words, sentences: total.sentences, longSentences: total.longSentences, avgSentence: total.sentences ? Math.round((total.words / total.sentences) * 10) / 10 : 0 };
  // Con muy poco texto la fórmula no dice nada útil.
  if (total.words < 60) return base;
  const score = readingScore(total, lang);
  const hard = scored.filter((x) => x.stats.words >= 20 && (x.level === "very_hard" || x.level === "hard")).sort((a, b) => a.score - b.score);
  const hardest: ReadingParagraph[] = hard.slice(0, 3).map((x) => ({
    selector: x.block.selector,
    text: x.block.text,
    score: x.score,
    level: x.level,
    words: x.stats.words,
    markup: x.block.markup,
  }));
  return { ...base, score, level: readingLevel(score, lang), hardCount: hard.length, hardest };
}

export async function checkSpacing(session: AuditSession, cropName: string): Promise<{ clipped: ClippedText[]; crop?: ElementCrop }> {
  await session.page.evaluate("window.scrollTo(0, 0)");
  const clipped = await session.run<ClippedText[]>("window.__rampa.textSpacingCheck(12)");
  let crop: ElementCrop | undefined;
  const first = clipped.find((c) => c.box);
  if (first?.box) crop = await cropAround(session, first.box, cropName);
  await session.run("window.__rampa.removeProbes()");
  return { clipped, crop };
}

/**
 * Mide la página en 320 px de ancho. Con findFix, prueba CSS sobre la página real (hasta 4 rondas)
 * hasta que deja de haber scroll horizontal, y devuelve ese CSS como corrección.
 */
export async function checkReflow(session: AuditSession, shotName: string, findFix: boolean): Promise<ReflowResult> {
  const { page } = session;
  await session.run("window.__rampa.reflowBaseline()");
  await page.setViewportSize(NARROW);
  await page.waitForTimeout(300);
  try {
    const probe = await session.run<ReflowProbe>("window.__rampa.reflowCheck(20)");
    const shot = await narrowShot(session, shotName);
    let fixCss = "";
    const failing = (p: ReflowProbe) => p.overflowPx > 0 || p.clipped > 0;
    if (findFix && failing(probe)) {
      const rules: string[] = [];
      let current = probe;
      for (let round = 0; round < 4 && failing(current); round++) {
        let added = 0;
        for (const o of current.offenders) {
          for (const r of o.rules) {
            if (!rules.includes(r)) {
              rules.push(r);
              added++;
            }
          }
        }
        if (!added) break;
        await session.run(`window.__rampa.setProbeCss(${JSON.stringify(rules.join("\n"))})`);
        await page.waitForTimeout(150);
        current = await session.run<ReflowProbe>("window.__rampa.reflowCheck(20)");
      }
      await session.run("window.__rampa.removeProbes()");
      fixCss = rules.length ? `@media (max-width: 480px) {\n${rules.map((r) => `  ${r}`).join("\n")}\n}` : "";
    }
    return {
      width: NARROW.width,
      overflowPx: Math.round(probe.overflowPx),
      clipped: probe.clipped,
      offenders: probe.offenders.map(({ selector, html, box, kind }) => ({ selector, html, box, kind })),
      shot,
      fixCss,
    };
  } finally {
    await page.setViewportSize(config.viewport);
    await page.waitForTimeout(200);
    await page.evaluate("window.scrollTo(0, 0)");
  }
}

async function narrowShot(session: AuditSession, name: string): Promise<NarrowShot> {
  try {
    const size = await session.run<{ width: number; height: number }>("window.__rampa.docSize()");
    await session.page.evaluate("window.scrollTo(0, 0)");
    const height = Math.min(Math.max(NARROW.height, size.height), NARROW_MAX_HEIGHT);
    const buffer = await session.page.screenshot({
      type: "jpeg",
      quality: 72,
      fullPage: true,
      clip: { x: 0, y: 0, width: NARROW.width, height },
      animations: "disabled",
      caret: "hide",
    });
    return { image: await session.assets.save(name, buffer), height };
  } catch {
    return { image: null, height: 0 };
  }
}

const PAD = 24;

export async function cropAround(session: AuditSession, target: Box, name: string): Promise<ElementCrop | undefined> {
  try {
    const size = await session.run<{ width: number; height: number }>("window.__rampa.docSize()");
    const clip = { x: Math.max(0, target.x - PAD), y: Math.max(0, target.y - PAD), width: 0, height: 0 };
    clip.width = Math.min(size.width - clip.x, Math.min(target.width, 900) + PAD * 2);
    clip.height = Math.min(size.height - clip.y, Math.min(target.height, 400) + PAD * 2);
    if (clip.width < 8 || clip.height < 8) return undefined;
    const buffer = await session.page.screenshot({ type: "jpeg", quality: 80, fullPage: true, clip, animations: "disabled", caret: "hide" });
    const image = await session.assets.save(name, buffer);
    return { image, highlight: { x: target.x - clip.x, y: target.y - clip.y, width: Math.min(target.width, clip.width), height: Math.min(target.height, clip.height) } };
  } catch {
    return undefined;
  }
}

/** ¿El texto de la página necesita una versión en lectura fácil? */
export function needsPlainLanguage(r: ReadingResult): boolean {
  if (r.score === null || r.level === null) return false;
  return r.level === "very_hard" || r.level === "hard" || r.hardest.some((p) => p.level === "very_hard");
}

/** CSS para que el texto crezca en lugar de cortarse. */
export function spacingFixCss(clipped: ClippedText[]): string {
  const bySelector = new Map<string, number>();
  for (const c of clipped) {
    const sel = c.fix || c.selector;
    bySelector.set(sel, Math.max(bySelector.get(sel) ?? 0, c.height));
  }
  return [...bySelector]
    .map(([sel, h]) => `${sel}{height:auto !important;min-height:${h}px;max-height:none !important;overflow:visible !important;white-space:normal !important;text-overflow:clip !important;width:auto !important}`)
    .join("\n");
}

function reflowDetail(r: ReflowResult, lang: Lang): string {
  const parts: string[] = [];
  if (lang === "es") {
    if (r.overflowPx > 0) parts.push(`en una pantalla de ${r.width} px la página se sale ${r.overflowPx} px por la derecha`);
    if (r.clipped > 0) parts.push(`${r.clipped} textos quedan cortados`);
    return parts.length ? `Con zoom al 400 %, ${parts.join(" y ")}.` : "";
  }
  if (r.overflowPx > 0) parts.push(`on a ${r.width} px screen the page spills ${r.overflowPx} px off the right edge`);
  if (r.clipped > 0) parts.push(`${r.clipped} pieces of text get cut off`);
  return parts.length ? `At 400% zoom, ${parts.join(" and ")}.` : "";
}

const truncate = (s: string, n = 320) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Problemas (con puntaje) a partir de las pruebas de adaptación. */
export function buildAdaptIssues(a: Pick<AdaptResult, "reflow" | "spacing" | "reading">, lang: Lang): Issue[] {
  const issues: Issue[] = [];
  const es = lang === "es";

  if ((a.reflow.overflowPx > 0 || a.reflow.clipped > 0) && a.reflow.offenders.length) {
    const cat = entry("rampa-reflow", lang)!;
    const rules = a.reflow.fixCss.split("\n");
    issues.push({
      id: "rampa-reflow",
      source: "rules",
      title: cat.title,
      impact: "serious",
      personas: cat.personas,
      wcag: ["1.4.10"],
      explanation: `${cat.explanation} ${reflowDetail(a.reflow, lang)}`,
      howToFix: cat.fix,
      codeBefore: truncate(a.reflow.offenders[0].html),
      codeAfter: a.reflow.fixCss ? (rules.length > 9 ? [...rules.slice(0, 8), "  /* … */", "}"].join("\n") : a.reflow.fixCss) : undefined,
      selectors: a.reflow.offenders.map((o) => o.selector),
      ruleIds: ["rampa-reflow"],
      count: a.reflow.offenders.length,
      boxes: [],
      patches: a.reflow.fixCss ? [{ op: "add_css", css: a.reflow.fixCss }] : [],
      autoFixed: false,
    });
  }

  if (a.spacing.clipped.length) {
    const cat = entry("rampa-text-spacing", lang)!;
    const first = a.spacing.clipped[0];
    issues.push({
      id: "rampa-text-spacing",
      source: "rules",
      title: cat.title,
      impact: "moderate",
      personas: cat.personas,
      wcag: ["1.4.12"],
      explanation: `${cat.explanation}${first.text ? (es ? ` Por ejemplo: «${first.text}».` : ` For example: “${first.text}”.`) : ""}`,
      howToFix: cat.fix,
      codeBefore: es ? ".boton {\n  height: 40px;\n  overflow: hidden;\n  white-space: nowrap;\n}" : ".button {\n  height: 40px;\n  overflow: hidden;\n  white-space: nowrap;\n}",
      codeAfter: es ? ".boton {\n  min-height: 40px; /* crece si el texto lo necesita */\n  overflow: visible;\n  white-space: normal;\n}" : ".button {\n  min-height: 40px; /* grows when the text needs it */\n  overflow: visible;\n  white-space: normal;\n}",
      selectors: a.spacing.clipped.map((c) => c.selector),
      ruleIds: ["rampa-text-spacing"],
      count: a.spacing.clipped.length,
      boxes: a.spacing.clipped.map((c) => c.box).filter((b): b is Box => Boolean(b)),
      patches: [{ op: "add_css", css: spacingFixCss(a.spacing.clipped) }],
      autoFixed: false,
    });
  }

  if (needsPlainLanguage(a.reading)) {
    const cat = entry("rampa-reading-level", lang)!;
    const r = a.reading;
    const hard = r.level === "very_hard" || r.level === "hard";
    const sample = r.hardest[0];
    const rewritten = r.hardest.filter((p) => p.rewrite && !p.markup);
    issues.push({
      id: "rampa-reading-level",
      source: "rules",
      title: cat.title,
      impact: hard ? "moderate" : "minor",
      personas: cat.personas,
      wcag: ["3.1.5"],
      explanation: `${cat.explanation} ${es ? `Puntaje de lectura: ${r.score}/100; ${r.longSentences} frases de más de 30 palabras.` : `Reading score: ${r.score}/100; ${r.longSentences} sentences over 25 words.`}`,
      howToFix: cat.fix,
      codeBefore: sample ? truncate(sample.text, 420) : undefined,
      codeAfter: sample?.rewrite ? truncate(sample.rewrite.text, 420) : undefined,
      selectors: r.hardest.map((p) => p.selector),
      ruleIds: ["rampa-reading-level"],
      count: Math.max(1, r.hardCount),
      boxes: [],
      patches: rewritten.map((p) => ({ op: "set_text" as const, selector: p.selector, value: p.rewrite!.text })),
      autoFixed: false,
    });
  }

  return issues;
}
