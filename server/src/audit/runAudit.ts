import type { Browser } from "playwright";
import type { AuditReport, Box, ElementCrop, Issue, Lang, Patch, PhaseId, Score } from "../../../shared/types.js";
import { runAgent, type AgentResult } from "../agent/agent.js";
import { config } from "../config.js";
import { AssetStore } from "../lib/assets.js";
import type { NetGuard } from "../lib/netguard.js";
import { runAxe } from "./axe.js";
import { buildRuleIssues, type RuleFindings } from "./issues.js";
import { runKeyboard } from "./keyboard.js";
import { computeScore } from "./score.js";
import { runScreenReader } from "./screenreader.js";
import { AuditSession, type AuditSink } from "./session.js";
import { runVision } from "./vision.js";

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
    await session.open(browser);

    // 1. Cargar la página
    const loaded = await phase("load", async () => {
      session.log("opening", { url: opts.url });
      try {
        await session.goto(opts.navigateUrl);
      } catch (err) {
        const reason = err instanceof Error ? err.message.split("\n")[0].replace(/^page\.goto: /, "") : "error";
        session.log("loadFailed", { reason }, "warn");
        throw new Error(opts.lang === "es" ? `No se pudo abrir la página: ${reason}` : `Couldn't open the page: ${reason}`);
      }
      await session.run("window.__rampa.warmUp(4000)");
      const title = (await session.page.title()).trim();
      session.log("loaded", { title: title || opts.url });
      const before = await session.screenshotPage("page-before.jpg");
      const contentLang = await session.run<string>("window.__rampa.guessLang()");
      const h1 = await session.page.evaluate<string>("(document.querySelector('h1')?.innerText || '').trim().slice(0, 80)");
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
    const keyboard = await phase("keyboard", async () => {
      session.log("keyboardStart");
      return runKeyboard(session, { live: true });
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

    const findings: RuleFindings = { axe: axe.violations, keyboard, screenReader, contentLang: loaded.contentLang, titleHint: loaded.titleHint };
    const ruleIssues = buildRuleIssues(findings, opts.lang);
    const scoreBefore = computeScore(ruleIssues);

    // 6. Agente de IA
    let ai: AgentResult | null = null;
    let aiNote: string | undefined;
    if (opts.useAI) {
      ai = await phase("agent", async () => {
        session.log("agentStart", {}, "agent");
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
        }
      });
    } else {
      opts.sink.emit({ type: "phase", phase: "agent", state: "skip" });
      session.log("agentSkip");
    }

    // 7. Correcciones: página limpia + parches + nueva medición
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
      const keyboardAfter = await runKeyboard(session, { live: true, maxSteps: 50 });
      const srAfter = await runScreenReader(session);
      const afterIssues = buildRuleIssues(
        { axe: axeAfter.violations, keyboard: keyboardAfter, screenReader: srAfter, contentLang: loaded.contentLang, titleHint: loaded.titleHint },
        opts.lang,
      );
      const remaining = new Map(afterIssues.map((i) => [i.id, i.count]));
      for (const issue of merged) {
        if (issue.ruleIds.length === 0) continue;
        issue.resolvedAfter = issue.ruleIds.every((r) => !remaining.has(r));
      }
      const scoreAfter = computeScore(afterIssues);
      const after = await session.screenshotPage("page-after.jpg");
      session.log("fixesDone", { before: scoreBefore.value, after: scoreAfter.value }, "found");
      return { merged, scoreAfter, after };
    });

    // 8. Informe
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
        page: { before: loaded.before.url, after: fixes.after.url, width: loaded.before.width, height: Math.max(loaded.before.height, fixes.after.height) },
        usage: ai?.usage,
      };
      await assets.save("report.json", JSON.stringify(r));
      session.log("reportDone");
      return r;
    });
    return report;
  } finally {
    await session.close();
  }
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
