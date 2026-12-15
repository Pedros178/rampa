/**
 * Las pruebas que no dependen del navegador: legibilidad, problemas de adaptación,
 * «Vívelo», la insignia, el resumen en Markdown y la lectura fácil (con un cliente simulado).
 */
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import type { AdaptResult, AuditReport, FocusStep, KeyboardResult, ReadingResult } from "../../shared/types";
import type { AgentClient } from "../../server/src/agent/agent";
import { rewritePlain } from "../../server/src/agent/plain";
import { analyzeReading, buildAdaptIssues, needsPlainLanguage, spacingFixCss } from "../../server/src/audit/adapt";
import { buildExperience, flagsFor, pickGoal, retarget, speechFor } from "../../server/src/audit/experience";
import { readingLang, readingLevel, scoreText, sentences, syllablesEn, syllablesEs } from "../../server/src/audit/readability";
import { badgeSvg } from "../../server/src/lib/badge";
import { reportMarkdown } from "../../server/src/lib/markdown";

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;

const EASY_ES =
  "Puedes pedir tu cita por internet. Es gratis. Solo necesitas tu nombre y tu correo. Te mandamos un mensaje con la hora. Si no puedes ir, avísanos. Así otra persona puede usar tu lugar. Gracias por tu ayuda.";
const HARD_ES =
  "La totalidad de las solicitudes de devolución deberán formalizarse dentro del plazo improrrogable establecido en las condiciones generales de contratación, debiendo acompañarse de la documentación acreditativa correspondiente, sin perjuicio de las responsabilidades administrativas que pudieran derivarse del incumplimiento de las obligaciones contractuales anteriormente especificadas por la entidad.";

describe("legibilidad", () => {
  it("cuenta sílabas en español con diptongos, hiatos y «que/gui»", () => {
    expect(syllablesEs("casa")).toBe(2);
    expect(syllablesEs("puerta")).toBe(2); // diptongo ue
    expect(syllablesEs("poeta")).toBe(3); // hiato oe
    expect(syllablesEs("queso")).toBe(2); // la u no suena
    expect(syllablesEs("guitarra")).toBe(3);
    expect(syllablesEs("hoy")).toBe(1);
    expect(syllablesEs("y")).toBe(1);
    expect(syllablesEs("123")).toBe(0);
  });

  it("cuenta sílabas en inglés con la heurística de Flesch", () => {
    expect(syllablesEn("cat")).toBe(1);
    expect(syllablesEn("table")).toBeGreaterThanOrEqual(1);
    expect(syllablesEn("accessibility")).toBeGreaterThanOrEqual(5);
  });

  it("separa frases por puntuación y saltos de línea", () => {
    expect(sentences("Hola. ¿Cómo estás? Bien!\nAdiós")).toHaveLength(4);
    expect(sentences("   ")).toHaveLength(0);
  });

  it("distingue un texto fácil de uno muy difícil (INFLESZ)", () => {
    const easy = scoreText(EASY_ES, "es");
    const hard = scoreText(HARD_ES, "es");
    expect(easy.score).toBeGreaterThan(hard.score + 30);
    expect(["easy", "very_easy", "normal"]).toContain(easy.level);
    expect(["hard", "very_hard"]).toContain(hard.level);
    expect(hard.stats.longSentences).toBe(1);
  });

  it("usa los cortes de cada escala", () => {
    expect(readingLevel(39, "es")).toBe("very_hard");
    expect(readingLevel(54, "es")).toBe("hard");
    expect(readingLevel(60, "es")).toBe("normal");
    expect(readingLevel(70, "es")).toBe("easy");
    expect(readingLevel(90, "es")).toBe("very_easy");
    expect(readingLevel(29, "en")).toBe("very_hard");
    expect(readingLang("es")).toBe("es");
    expect(readingLang("fr")).toBeNull();
  });
});

describe("lectura fácil en la página", () => {
  const blocks = [
    { selector: "p.intro", text: EASY_ES, markup: false },
    { selector: "p.legal", text: HARD_ES, markup: false },
    { selector: "p.legal2", text: HARD_ES, markup: true },
  ];

  it("no mide con poco texto ni en idiomas sin fórmula", () => {
    expect(analyzeReading([{ selector: "p", text: "Hola mundo.", markup: false }], "es").score).toBeNull();
    const fr = analyzeReading(blocks, null);
    expect(fr.score).toBeNull();
    expect(fr.formula).toBeNull();
  });

  it("encuentra los párrafos más difíciles y decide si hace falta lectura fácil", () => {
    const r = analyzeReading(blocks, "es");
    expect(r.formula).toBe("inflesz");
    expect(r.score).not.toBeNull();
    expect(r.hardCount).toBe(2);
    expect(r.hardest.map((p) => p.selector)).toEqual(["p.legal", "p.legal2"]);
    expect(needsPlainLanguage(r)).toBe(true);
    expect(needsPlainLanguage(analyzeReading([{ selector: "p", text: `${EASY_ES} ${EASY_ES} ${EASY_ES}`, markup: false }], "es"))).toBe(false);
  });
});

function adapt(partial: Partial<AdaptResult> = {}): AdaptResult {
  const reading: ReadingResult = { lang: "es", formula: "inflesz", score: null, level: null, words: 0, sentences: 0, avgSentence: 0, longSentences: 0, hardCount: 0, hardest: [] };
  return {
    reflow: { width: 320, overflowPx: 0, clipped: 0, offenders: [], shot: { image: null, height: 640 }, fixCss: "" },
    spacing: { clipped: [] },
    reading,
    touch: { targets: [], counts: { fail: 0, small: 0, ok: 0 } },
    ...partial,
  } as AdaptResult;
}

describe("problemas de adaptación", () => {
  it("no reporta nada cuando todo se adapta", () => {
    expect(buildAdaptIssues(adapt(), "es")).toEqual([]);
  });

  it("reporta zoom, espaciado y lectura con su corrección", () => {
    const reading = analyzeReading(
      [
        { selector: "p.legal", text: HARD_ES, markup: false },
        { selector: "p.otro", text: HARD_ES, markup: false },
      ],
      "es",
    );
    reading.hardest[0].rewrite = { text: "Puedes devolver el producto. Tienes 30 días.", score: 85, level: "very_easy" };
    const a = adapt({
      reflow: {
        width: 320,
        overflowPx: 261,
        clipped: 6,
        offenders: [{ selector: "nav.menu", html: '<nav class="menu">…</nav>', kind: "scroll", box: null }],
        shot: { image: null, height: 900 },
        fixCss: ".menu{flex-wrap:wrap !important}",
      },
      spacing: {
        clipped: [
          { selector: "div > button:nth-of-type(1)", fix: ".add", text: "Agregar al carrito", height: 30, box: null },
          { selector: "div > button:nth-of-type(2)", fix: ".add", text: "Agregar al carrito", height: 42, box: null },
        ],
      } as AdaptResult["spacing"],
      reading,
    });
    const issues = buildAdaptIssues(a, "es");
    expect(issues.map((i) => i.id)).toEqual(["rampa-reflow", "rampa-text-spacing", "rampa-reading-level"]);
    const [reflow, spacing, plain] = issues;
    expect(reflow.wcag).toEqual(["1.4.10"]);
    expect(reflow.explanation).toContain("261 px");
    expect(reflow.patches).toEqual([{ op: "add_css", css: ".menu{flex-wrap:wrap !important}" }]);
    expect(spacing.count).toBe(2);
    expect(spacing.explanation).toContain("Agregar al carrito");
    expect(plain.wcag).toEqual(["3.1.5"]);
    expect(plain.codeAfter).toContain("Tienes 30 días");
    expect(plain.patches).toEqual([{ op: "set_text", selector: "p.legal", value: "Puedes devolver el producto. Tienes 30 días." }]);
  });

  it("une las correcciones de espaciado por selector y con la altura mayor", () => {
    const css = spacingFixCss([
      { selector: "a", fix: ".add", text: "", height: 30, box: null },
      { selector: "b", fix: ".add", text: "", height: 44, box: null },
      { selector: "#x", text: "", height: 20, box: null },
    ] as AdaptResult["spacing"]["clipped"]);
    const lines = css.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^\.add\{height:auto !important;min-height:44px;/);
    expect(lines[1]).toMatch(/^#x\{/);
  });
});

function step(index: number, role: string, name: string, extra: Partial<FocusStep> = {}): FocusStep {
  return { index, selector: `#s${index}`, tag: role === "link" ? "a" : "button", role, name, box: null, visibleIndicator: true, ...extra };
}

function keyboard(partial: Partial<KeyboardResult>): KeyboardResult {
  return { steps: [], reachedEnd: true, trapped: false, skipLink: false, unreachable: [], missingIndicator: 0, ...partial };
}

describe("Vívelo", () => {
  const frames = [0, 1, 2, 3].map((index) => ({ index, image: `/f${index}.png`, vbox: null }));

  it("elige primero una tarea que el teclado no permite completar", () => {
    const kb = keyboard({
      steps: [step(1, "link", "Inicio"), step(2, "button", "Buscar")],
      unreachable: [{ selector: "div.add", text: "Agregar al carrito", html: "<div>", box: null }],
    });
    const goal = pickGoal("es", kb);
    expect(goal.goal).toBe("añadir un producto al carrito");
    expect(goal.blockedBy?.selector).toBe("div.add");
    expect(pickGoal("en", keyboard({ steps: [step(1, "button", "Search")] }))).toEqual({ goal: "search the site", reachedAt: 1 });
    expect(pickGoal("es", keyboard({})).goal).toBe("recorrer la página completa");
  });

  it("marca foco invisible, elementos sin nombre y enlaces vagos", () => {
    expect(flagsFor(step(1, "button", "", { visibleIndicator: false }))).toEqual(["invisible", "unnamed"]);
    expect(flagsFor(step(2, "link", "Ver más"))).toEqual(["vague"]);
    expect(flagsFor(step(3, "link", "Envíos y devoluciones"))).toEqual([]);
    expect(speechFor("es", { role: "button", name: "Buscar" })).toBe("Botón, Buscar");
    expect(speechFor("es", { role: "button", name: "🛒" })).toBe("Botón");
  });

  it("cuenta la historia hasta el bloqueo y luego con las correcciones", () => {
    const blocked = { selector: "div.add", text: "Agregar al carrito", html: "<div>", box: null };
    const before = keyboard({
      steps: [step(1, "link", "Inicio"), step(2, "button", "", { visibleIndicator: false }), step(3, "link", "Ver más")],
      unreachable: [blocked],
    });
    const goal = pickGoal("es", before);
    const exp = buildExperience("es", { title: "Tienda", keyboard: before, frames, goal, target: { image: "/t.png", box: null } });
    expect(exp.outcome).toBe("blocked");
    expect(exp.moments.map((m) => m.kind)).toEqual(["start", "step", "step", "step", "blocked"]);
    expect(exp.moments[0].speech).toBe("Tienda");
    expect(exp.moments[2].caption.blind).toContain("¿Botón de qué?");
    expect(exp.moments[2].caption.keyboard).toContain("invisible");
    expect(exp.moments[4].caption.blind).toContain("no puedo añadir un producto al carrito");
    expect(exp.moments[4].image).toBe("/t.png");

    const after = keyboard({ steps: [...before.steps, { ...step(4, "button", "Agregar al carrito"), selector: "div.add" }] });
    const again = retarget(goal, before, after);
    expect(again).toEqual({ goal: goal.goal, reachedAt: 4 });
    const frames5 = [...frames, { index: 4, image: "/f4.png", vbox: null }];
    const fixed = buildExperience("es", { title: "Tienda", keyboard: after, frames: frames5, goal: again, target: null });
    expect(fixed.outcome).toBe("success");
    expect(fixed.moments.at(-1)?.kind).toBe("done");
    expect(fixed.moments.at(-1)?.caption.blind).toBe("Llego a «Agregar al carrito». Puedo añadir un producto al carrito.");
  });

  it("detecta la trampa de foco", () => {
    const kb = keyboard({ steps: [step(1, "link", "Inicio")], trapped: true, reachedEnd: false });
    const exp = buildExperience("en", { title: "", keyboard: kb, frames, goal: pickGoal("en", kb), target: null });
    expect(exp.outcome).toBe("blocked");
    expect(exp.moments.at(-1)?.kind).toBe("trap");
    expect(exp.moments[0].speech).toBe("Untitled page");
  });
});

describe("insignia", () => {
  it("es un SVG accesible con el puntaje y la letra", () => {
    const svg = badgeSvg({ value: 92, grade: "A" }, "es");
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="accesibilidad: 92/100 (A)"');
    expect(svg).toContain("92 · A");
    expect(svg).toContain("#1f7a45");
    expect(badgeSvg(null, "en")).toContain("no data");
  });
});

describe("resumen en Markdown", () => {
  const report = {
    id: "abc",
    url: "https://ejemplo.mx/",
    lang: "es",
    mode: "rules",
    createdAt: "2026-12-01T10:00:00.000Z",
    summary: "La página tiene barreras graves.\nSe corrigen casi todas.",
    scoreBefore: { value: 11, grade: "F" },
    scoreAfter: { value: 43, grade: "D" },
    issues: [
      { id: "image-alt", title: "Imágenes | sin descripción", impact: "critical", count: 3, wcag: ["1.1.1"], explanation: "Sin alt.", howToFix: "Agrega alt.", codeAfter: '<img alt="Taza">', autoFixed: true, resolvedAfter: true },
      { id: "rampa-reading-level", title: "Texto difícil", impact: "moderate", count: 1, wcag: [], explanation: "Difícil.", howToFix: "Simplifica.", autoFixed: false },
    ],
    adapt: adapt({ reflow: { width: 320, overflowPx: 120, clipped: 2, offenders: [], shot: { image: null, height: 0 }, fixCss: "", after: { overflowPx: 0, clipped: 0, shot: { image: null, height: 0 } } } }),
  } as unknown as AuditReport;

  it("incluye puntaje, tabla de barreras y adaptación", () => {
    const md = reportMarkdown(report, { badge: "![b](x.svg)", reportUrl: "https://rampa.app/a/abc" });
    expect(md).toContain("# Informe de accesibilidad de Rampa");
    expect(md).toContain("![b](x.svg)");
    expect(md).toContain("| 0–100 | **11** (F) | **43** (D) |");
    expect(md).toContain("> La página tiene barreras graves. Se corrigen casi todas.");
    expect(md).toContain("Imágenes \\| sin descripción"); // el «|» no rompe la tabla
    expect(md).toContain("sí, verificado");
    expect(md).toContain("| 🟡 Moderada | Texto difícil | 1 | — | — |");
    expect(md).toContain("(con el CSS de Rampa se reacomoda por completo)");
    expect(md).toContain("[Ver el informe completo](https://rampa.app/a/abc)");
  });
});

describe("lectura fácil con IA (cliente simulado)", () => {
  function client(reply: unknown, stop = "end_turn"): AgentClient & { params: Record<string, unknown>[] } {
    const params: Record<string, unknown>[] = [];
    return {
      params,
      beta: {
        messages: {
          stream(p) {
            params.push(p as unknown as Record<string, unknown>);
            const msg = {
              id: "msg_1",
              type: "message",
              role: "assistant",
              model: "claude-opus-5-5",
              content: [{ type: "text", text: JSON.stringify(reply) }],
              stop_reason: stop,
              stop_sequence: null,
              usage: { input_tokens: 900, output_tokens: 120, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
            } as unknown as BetaMessage;
            return { finalMessage: async () => msg };
          },
        },
      },
    };
  }

  it("devuelve un texto por párrafo, en su lugar, y pide salida estructurada", async () => {
    const fake = client({ rewrites: [{ index: 1, text: "  Tienes  30 días. " }, { index: 9, text: "fuera de rango" }] });
    const r = await rewritePlain(["Uno.", "Dos."], "es", { client: fake, model: "claude-opus-5-5" });
    expect(r.texts).toEqual([null, "Tienes 30 días."]);
    expect(r.usage).toMatchObject({ inputTokens: 900, outputTokens: 120, turns: 1 });
    const p = fake.params[0];
    expect(p.thinking).toEqual({ type: "adaptive" });
    expect((p.output_config as { format: { type: string } }).format.type).toBe("json_schema");
    expect(p.fallbacks).toBe("default");
    expect(String((p.messages as { content: string }[])[0].content)).toContain("[1] Dos.");
  });

  it("no pide modelo de respaldo con Haiku y falla con un rechazo", async () => {
    const haiku = client({ rewrites: [] });
    await rewritePlain(["Uno."], "en", { client: haiku, model: "claude-haiku-5-5" });
    expect(haiku.params[0].fallbacks).toBeUndefined();
    await expect(rewritePlain(["Uno."], "es", { client: client({}, "refusal"), model: "claude-opus-5-5" })).rejects.toThrow("rechazó");
  });
});
