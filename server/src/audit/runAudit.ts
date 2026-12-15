import type { Browser } from "playwright";
import type { AdaptResult, AuditReport, Box, ElementCrop, Experience, Issue, Lang, Patch, PhaseId, Score, Usage } from "../../../shared/types.js";
import { runAgent, type AgentResult } from "../agent/agent.js";
import { rewritePlain } from "../agent/plain.js";
import { config } from "../config.js";
import { AssetStore } from "../lib/assets.js";
import { renderCard, reportCardInput } from "../lib/card.js";
import type { NetGuard } from "../lib/netguard.js";
import { levelName } from "../lib/messages.js";
import { buildAdaptIssues, checkReading, checkReflow, checkSpacing, runAdapt } from "./adapt.js";
import { runAxe } from "./axe.js";
import { buildExperience, captureTarget, pickGoal, retarget, type GoalPick } from "./experience.js";
import { buildRuleIssues, sortIssues, type RuleFindings } from "./issues.js";
import { scoreText } from "./readability.js";
import { runKeyboard } from "./keyboard.js";
import { computeScore } from "./score.js";
import { runScreenReader } from "./screenreader.js";
import { AuditSession, type AuditSink } from "./session.js";
import { runVision } from "./vision.js";
import { classifyLoadError, loadErrorMessage, UserFacingError } from "../lib/errors.js";

export interface AuditOptions {
  id: string;
  /** Dirección que se muestra en el informe. */
  url: string;
  /** Dirección que abre el navegador (igual a url, salvo el sitio de demostración). */
  navigateUrl: string;
  lang: Lang;
  useAI: boolean;
  sink: AuditSink;
  guard: NetGuard;
  signal: AbortSignal;
  /** Para pruebas: reemplaza al agente real. */
  agent?: typeof runAgent;
  /** Para pruebas: reemplaza la reescritura en lectura fácil. */
  plain?: typeof rewritePlain;
}

export async function runAudit(browser: Browser, opts: AuditOptions): Promise<AuditReport> {
  const started = Date.now();
  const assets = new AssetStore(config.dataDir, opts.id);
  await assets.init();
  const session = new AuditSession(opts.lang, opts.sink, assets, opts.guard, opts.signal);

  const phase = async <T>(id: PhaseId, fn: () => Promise<T>): Promise<T> => {
    if (opts.signal.aborted) throw new Error("aborted");
    opts.sink.emit({ type: "phase", phase: id, state: "start" });
    const result = await fn();
    opts.sink.emit({ type: "phase", phase: id, state: "done" });
    return result;
  };

  try {
    await session.open(browser, { targetUrl: opts.navigateUrl });

    // 1. Cargar la página
    const loaded = await phase("load", async () => {
      session.log("opening", { url: opts.url });
      try {
        await session.goto(opts.navigateUrl);
      } catch (err) {
        const kind = classifyLoadError(err instanceof Error ? err.message : String(err));
        const message = loadErrorMessage(opts.lang, kind);
        session.log("loadFailed", { reason: message }, "warn");
        throw new UserFacingError(message, `load_${kind}`);
      }
      await session.run("window.__rampa.warmUp(4000)");
      const title = (await session.page.title()).trim();
      session.log("loaded", { title: title || opts.url });
      const before = await session.screenshotPage("page-before.jpg");
      const contentLang = await session.run<string>("window.__rampa.guessLang()");
      const h1 = await session.evaluate<string>("(document.querySelector('h1')?.innerText || '').trim().slice(0, 80)");
      return { title, before, contentLang, titleHint: h1 || new URL(session.page.url()).hostname, finalUrl: session.page.url() };
    });

    // 2. Reglas automáticas
    const axe = await phase("rules", async () => {
      session.log("rulesStart");
      const result = await runAxe(session, opts.lang);
      session.log(result.violations.length ? "rulesDone" : "rulesNone", { n: result.violations.length }, result.violations.length ? "found" : "info");
      return result;
    });

    // 3. Teclado
    const { keyboard, goal, experienceBefore } = await phase("keyboard", async () => {
      session.log("keyboardStart");
      const { frames, ...result } = await runKeyboard(session, { live: true, frames: { prefix: "kb-before", max: 24 } });
      const picked = pickGoal(opts.lang, result);
      const target = picked.blockedBy ? await captureTarget(session, picked.blockedBy.selector, "kb-before-target.jpg") : null;
      const experience = buildExperience(opts.lang, { title: loaded.title, keyboard: result, frames, goal: picked, target });
      return { keyboard: result, goal: picked, experienceBefore: experience };
    });

    // 4. Lector de pantalla
    const screenReader = await phase("screenreader", async () => {
      session.log("srStart");
      const result = await runScreenReader(session);
      session.log("srDone", { n: result.lines.length, problems: result.problems }, result.problems ? "found" : "info");
      return result;
    });

    // 5. Visión
    const vision = await phase("vision", async () => {
      session.log("visionStart");
      const shots = await runVision(session);
      session.log("visionDone");
      return shots;
    });

    // 6. Zoom, espaciado, lectura y motricidad
    const adapt = await phase("adapt", async () => {
      session.log("adaptStart");
      const result = await runAdapt(session, loaded.contentLang);
      const { reflow, spacing, reading, touch } = result;
      session.log("touchDone", { fail: touch.counts.fail, small: touch.counts.small }, touch.counts.fail ? "found" : "info");
      if (reading.score !== null && reading.level) {
        session.log("readingDone", { score: reading.score, level: levelName(opts.lang, reading.level) }, reading.hardCount ? "found" : "info");
      } else session.log("readingSkip");
      if (spacing.clipped.length) session.log("spacingFound", { n: spacing.clipped.length }, "found");
      if (reflow.overflowPx > 0 || reflow.clipped > 0) {
        session.log("reflowFound", { px: reflow.overflowPx, n: reflow.clipped }, "found");
        if (reflow.fixCss) session.log("reflowFixed");
      } else session.log("reflowOk");
      return result;
    });

    const findings: RuleFindings = { axe: axe.violations, keyboard, screenReader, contentLang: loaded.contentLang, titleHint: loaded.titleHint };
    let ruleIssues = sortIssues([...buildRuleIssues(findings, opts.lang), ...buildAdaptIssues(adapt, opts.lang)]);
    const scoreBefore = computeScore(ruleIssues);

    // 7. Agente de IA (y, en paralelo, la reescritura en lectura fácil)
    let ai: AgentResult | null = null;
    let aiNote: string | undefined;
    let plainUsage: Usage | null = null;
    if (opts.useAI) {
      ai = await phase("agent", async () => {
        session.log("agentStart", {}, "agent");
        const plainTask = plainLanguage(session, adapt, opts);
        try {
          const result = await (opts.agent ?? runAgent)(session, {
            url: loaded.finalUrl,
            title: loaded.title,
            ruleIssues,
            keyboard,
            screenReader,
          });
          session.log("agentDone", { n: result.issues.length }, "agent");
          return result;
        } catch (err) {
          const reason = err instanceof Error ? err.message.slice(0, 160) : "error";
          aiNote = reason;
          session.log("agentFailed", { reason }, "warn");
          return null;
        } finally {
          plainUsage = await plainTask;
        }
      });
      // Con la versión fácil, el problema de lectura ya trae su corrección (antes/después).
      if (adapt.reading.hardest.some((p) => p.rewrite)) {
        const updated = buildAdaptIssues(adapt, opts.lang).find((i) => i.id === "rampa-reading-level");
        if (updated) ruleIssues = ruleIssues.map((i) => (i.id === updated.id ? updated : i));
      }
    } else {
      opts.sink.emit({ type: "phase", phase: "agent", state: "skip" });
      session.log("agentSkip");
    }

    // 8. Correcciones: página limpia + parches + nueva medición
    const fixes = await phase("fixes", async () => {
      session.log("fixesStart");
      await session.newPage();
      await session.goto(opts.navigateUrl);
      await session.run("window.__rampa.warmUp(4000)");

      const merged = mergeIssues(ruleIssues, ai?.issues ?? []);
      await locateAndCrop(session, merged);

      const allPatches: { issue: Issue; patch: Patch }[] = merged.flatMap((issue) => issue.patches.map((patch) => ({ issue, patch })));
      const outcome = await session.run<{ applied: number; results: boolean[] }>(
        `window.__rampa.applyPatches(${JSON.stringify(allPatches.map((p) => p.patch))})`,
      );
      allPatches.forEach((p, i) => {
        if (outcome.results[i]) p.issue.autoFixed = true;
      });
      session.log("fixesApplied", { n: outcome.applied });

      const axeAfter = await runAxe(session, opts.lang);
      const { frames: framesAfter, ...keyboardAfter } = await runKeyboard(session, { live: true, maxSteps: 50, frames: { prefix: "kb-after", max: 24 } });
      const titleAfter = (await session.page.title().catch(() => loaded.title)).trim();
      const experienceAfter = await experienceAgain(session, opts.lang, titleAfter, goal, keyboard, keyboardAfter, framesAfter);
      const srAfter = await runScreenReader(session);
      const spacingAfter = await checkSpacing(session, "spacing-after.jpg");
      const readingAfter = await checkReading(session, loaded.contentLang);
      const reflowAfter = await checkReflow(session, "reflow-after.jpg", false);
      adapt.spacing.after = { clipped: spacingAfter.clipped.length, crop: spacingAfter.crop };
      adapt.reading.after = { score: readingAfter.score, level: readingAfter.level };
      adapt.reflow.after = { overflowPx: reflowAfter.overflowPx, clipped: reflowAfter.clipped, shot: reflowAfter.shot };
      const afterIssues = [
        ...buildRuleIssues(
          { axe: axeAfter.violations, keyboard: keyboardAfter, screenReader: srAfter, contentLang: loaded.contentLang, titleHint: loaded.titleHint },
          opts.lang,
        ),
        ...buildAdaptIssues({ reflow: reflowAfter, spacing: spacingAfter, reading: readingAfter }, opts.lang),
      ];
      const remaining = new Map(afterIssues.map((i) => [i.id, i.count]));
      for (const issue of merged) {
        if (issue.ruleIds.length === 0) continue;
        issue.resolvedAfter = issue.ruleIds.every((r) => !remaining.has(r));
      }
      const scoreAfter = computeScore(afterIssues);
      const after = await session.screenshotPage("page-after.jpg");
      session.log("fixesDone", { before: scoreBefore.value, after: scoreAfter.value }, "found");
      return { merged, scoreAfter, after, experienceAfter };
    });

    // 9. Informe
    const report = await phase("report", async () => {
      const r: AuditReport = {
        id: opts.id,
        url: opts.url,
        finalUrl: opts.url === opts.navigateUrl ? loaded.finalUrl : opts.url,
        title: loaded.title,
        createdAt: new Date(started).toISOString(),
        durationMs: Date.now() - started,
        lang: opts.lang,
        mode: ai ? "ai" : "rules",
        model: ai ? config.ai.model : undefined,
        aiNote,
        summary: ai?.summary || rulesSummary(opts.lang, fixes.merged, scoreBefore, fixes.scoreAfter),
        journey: ai?.journey ?? null,
        scoreBefore,
        scoreAfter: fixes.scoreAfter,
        issues: fixes.merged,
        axe: axe.violations,
        axeStats: axe.stats,
        keyboard,
        screenReader,
        vision,
        adapt,
        experience: { before: experienceBefore, after: fixes.experienceAfter },
        page: { before: loaded.before.url, after: fixes.after.url, width: loaded.before.width, height: Math.max(loaded.before.height, fixes.after.height) },
        usage: addUsage(ai?.usage ?? null, plainUsage),
      };
      await assets.save("report.json", JSON.stringify(r));
      // Tarjeta para compartir el informe (vista previa en redes y mensajería). Si falla, el informe sigue valiendo.
      await renderCard(browser, reportCardInput(r))
        .then((png) => assets.save("card.png", png))
        .catch((err: unknown) => console.warn("No se pudo dibujar la tarjeta del informe:", err instanceof Error ? err.message : err));
      session.log("reportDone");
      return r;
    });
    return report;
  } finally {
    await session.close();
  }
}

async function experienceAgain(
  session: AuditSession,
  lang: Lang,
  title: string,
  goal: GoalPick,
  before: Parameters<typeof retarget>[1],
  after: Parameters<typeof retarget>[2],
  frames: Parameters<typeof buildExperience>[1]["frames"],
): Promise<Experience> {
  const again = retarget(goal, before, after);
  const target = again.blockedBy ? await captureTarget(session, again.blockedBy.selector, "kb-after-target.jpg") : null;
  return buildExperience(lang, { title, keyboard: after, frames, goal: again, target });
}

/** Reescribe en lectura fácil los párrafos más difíciles (nunca hace fallar la auditoría). */
async function plainLanguage(session: AuditSession, adapt: AdaptResult, opts: AuditOptions): Promise<Usage | null> {
  const { hardest, lang } = adapt.reading;
  if (!hardest.length || !lang) return null;
  session.log("plainStart", {}, "agent");
  try {
    const result = await (opts.plain ?? rewritePlain)(
      hardest.map((p) => p.text),
      opts.lang,
      { signal: AbortSignal.any([session.signal, AbortSignal.timeout(120_000)]) },
    );
    let n = 0;
    result.texts.forEach((text, i) => {
      if (!text) return;
      const s = scoreText(text, lang);
      hardest[i].rewrite = { text, score: s.score, level: s.level };
      n++;
    });
    session.log("plainDone", { n }, "agent");
    return result.usage;
  } catch (err) {
    session.log("plainFailed", { reason: err instanceof Error ? err.message.slice(0, 120) : "error" }, "warn");
    return null;
  }
}

function addUsage(a: Usage | null, b: Usage | null): Usage | undefined {
  if (!a && !b) return undefined;
  if (!a) return b!;
  if (!b) return a;
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    turns: a.turns + b.turns,
  };
}

/** Problemas de la IA primero; los de reglas que la IA no cubrió se mantienen. */
export function mergeIssues(ruleIssues: Issue[], aiIssues: Issue[]): Issue[] {
  if (aiIssues.length === 0) return ruleIssues.map((i) => ({ ...i, patches: [...i.patches] }));
  const covered = new Set(aiIssues.flatMap((i) => i.ruleIds));
  const byRule = new Map(ruleIssues.map((i) => [i.id, i]));
  const enriched = aiIssues.map((ai) => {
    const related = ai.ruleIds.map((r) => byRule.get(r)).filter((x): x is Issue => Boolean(x));
    // Si la IA no propuso parches, se usan las correcciones automáticas de las reglas relacionadas.
    const patches = ai.patches.length ? ai.patches : related.flatMap((r) => r.patches);
    const count = Math.max(ai.count, ...related.map((r) => r.count), 1);
    const selectors = ai.selectors.length ? ai.selectors : related.flatMap((r) => r.selectors);
    const boxes = related.flatMap((r) => r.boxes).slice(0, 25);
    return { ...ai, patches, count, selectors, boxes };
  });
  const rest = ruleIssues.filter((i) => !covered.has(i.id)).map((i) => ({ ...i, patches: [...i.patches] }));
  const order = { critical: 0, serious: 1, moderate: 2, minor: 3 } as const;
  return [...enriched, ...rest].sort((a, b) => order[a.impact] - order[b.impact] || Number(b.source === "ai") - Number(a.source === "ai"));
}

const CROP_PADDING = 28;

/** Ubica cada problema en la página limpia y guarda un recorte para mostrar «dónde está». */
async function locateAndCrop(session: AuditSession, issues: Issue[]): Promise<void> {
  const size = await session.run<{ width: number; height: number }>("window.__rampa.docSize()");
  let n = 0;
  for (const issue of issues) {
    if (issue.selectors.length) {
      const boxes = await session
        .run<(Box | null)[]>(`window.__rampa.boxesOf(${JSON.stringify(issue.selectors.slice(0, 25))})`)
        .catch((): (Box | null)[] => []);
      const found = boxes.filter((b): b is Box => Boolean(b));
      if (found.length) issue.boxes = found;
    }
    // Los problemas de toda la página (idioma, título, regiones) no tienen un «dónde» que recortar.
    if (issue.selectors[0] === "html" || issue.selectors[0] === "head" || n >= 18) continue;
    const target = issue.boxes.find(
      (b) => b.width >= 4 && b.height >= 4 && b.y < config.maxPageHeight && b.width * b.height < size.width * Math.min(size.height, 1600) * 0.45,
    );
    if (!target) continue;
    const clip = {
      x: Math.max(0, target.x - CROP_PADDING),
      y: Math.max(0, target.y - CROP_PADDING),
      width: 0,
      height: 0,
    };
    clip.width = Math.min(size.width - clip.x, Math.min(target.width, 900) + CROP_PADDING * 2);
    clip.height = Math.min(size.height - clip.y, Math.min(target.height, 420) + CROP_PADDING * 2);
    if (clip.width < 8 || clip.height < 8) continue;
    try {
      const buffer = await session.page.screenshot({ type: "jpeg", quality: 80, fullPage: true, clip, animations: "disabled", caret: "hide" });
      const image = await session.assets.save(`crop-${n++}.jpg`, buffer);
      const crop: ElementCrop = {
        image,
        highlight: { x: target.x - clip.x, y: target.y - clip.y, width: Math.min(target.width, clip.width), height: Math.min(target.height, clip.height) },
      };
      issue.crop = crop;
    } catch {
      // un recorte fallido no debe arruinar la auditoría
    }
  }
}

export function rulesSummary(lang: Lang, issues: Issue[], before: Score, after: Score): string {
  const c = before.counts;
  const worst = issues[0];
  if (!worst) {
    return lang === "es"
      ? "Las pruebas automáticas no encontraron barreras. Aun así, vale la pena probar el sitio con personas reales y con el agente de IA."
      : "The automated tests found no barriers. It's still worth testing the site with real people and with the AI agent.";
  }
  if (lang === "es") {
    return `Encontramos ${issues.length} tipos de barrera (${c.critical} críticas, ${c.serious} graves). La más importante: «${worst.title}». Con las correcciones automáticas el puntaje pasa de ${before.value} a ${after.value}; el resto necesita revisión humana o el agente de IA.`;
  }
  return `We found ${issues.length} kinds of barrier (${c.critical} critical, ${c.serious} serious). The most important: “${worst.title}”. With the automatic fixes the score goes from ${before.value} to ${after.value}; the rest needs human review or the AI agent.`;
}
