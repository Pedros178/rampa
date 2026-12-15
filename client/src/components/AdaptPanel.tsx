import { ArrowRight, BookOpen, Bot, CircleCheck, Hand, Type, ZoomIn } from "lucide-react";
import { useState } from "react";
import type { AdaptResult, Lang, ReadingLevel, TouchStatus } from "../../../shared/types";
import { useI18n } from "../lib/i18n";
import { CodeBlock, CropHighlight } from "./IssueCard";
import { PageCanvas } from "./PageCanvas";

const TXT = {
  es: {
    reflowTitle: "Zoom al 400 %",
    reflowWho: "Para personas con baja visión que agrandan todo el texto.",
    reflowBad: (px: number, n: number) => `En una pantalla de 320 px (lo mismo que 1280 px con zoom al 400 %) la página se sale ${px} px por la derecha y ${n} textos quedan cortados.`,
    reflowOk: "La página se reacomoda bien en una pantalla de 320 px: no hace falta desplazarse a los lados.",
    reflowAfter: "Con el CSS que Rampa probó en la página",
    now: "Ahora",
    narrowAlt: (when: string) => `La página en una pantalla de 320 px de ancho (${when})`,
    cssLabel: "CSS que lo arregla",
    spacingTitle: "Espaciado de texto",
    spacingWho: "Para personas con dislexia o baja visión que separan más las letras y los renglones.",
    spacingBad: (n: number) => `Con el espaciado de WCAG 1.4.12 (renglones a 1.5, letras a 0.12 em, palabras a 0.16 em), ${n} textos se cortan:`,
    spacingOk: "Con más espacio entre letras, palabras y renglones, ningún texto se corta.",
    spacingAfter: (n: number) => (n === 0 ? "Con las correcciones de Rampa ya no se corta ninguno." : `Con las correcciones siguen cortados ${n}.`),
    cropAlt: "Así se ve con el espaciado aumentado",
    readingTitle: "Lectura fácil",
    readingWho: "Para personas con discapacidad intelectual, dislexia, poca escolaridad o que leen en otro idioma.",
    readingNone: "No hay suficiente texto en español o inglés para medir la dificultad.",
    formula: { inflesz: "Índice INFLESZ (Szigriszt-Pazos)", flesch: "Flesch Reading Ease" },
    stats: (w: number, avg: number, long: number, max: number) => `${w} palabras · ${avg} palabras por frase en promedio · ${long} frases de más de ${max} palabras`,
    hardest: "Los párrafos más difíciles",
    original: "Original",
    easy: "Versión en lectura fácil (IA)",
    noRewrite: "Con el agente de IA, Rampa escribe aquí la versión en lectura fácil de cada párrafo y la mide otra vez.",
    gauge: (s: number, l: string) => `Puntaje de lectura: ${s} de 100, ${l}`,
    touchTitle: "Botones para dedos con temblor",
    touchWho: "Para personas con temblor, artritis o poca precisión al tocar la pantalla.",
    touchHint: "Pasa el cursor por la captura: el círculo tiene el tamaño de la yema de un dedo.",
    touchAlt: "Página con cada botón y enlace marcado según su tamaño",
    legend: { fail: "Menos de 24 px y amontonados (falla WCAG 2.5.8)", small: "Entre 24 y 44 px (justo)", ok: "44 px o más", inline: "Enlaces dentro de un texto (excepción)" },
    smallest: "Los más difíciles de tocar",
  },
  en: {
    reflowTitle: "400% zoom",
    reflowWho: "For people with low vision who enlarge all the text.",
    reflowBad: (px: number, n: number) => `On a 320 px screen (the same as 1280 px at 400% zoom) the page spills ${px} px off the right edge and ${n} pieces of text get cut off.`,
    reflowOk: "The page reflows fine on a 320 px screen: no sideways scrolling needed.",
    reflowAfter: "With the CSS Rampa tested on the page",
    now: "Now",
    narrowAlt: (when: string) => `The page on a 320 px wide screen (${when})`,
    cssLabel: "CSS that fixes it",
    spacingTitle: "Text spacing",
    spacingWho: "For people with dyslexia or low vision who space out letters and lines.",
    spacingBad: (n: number) => `With WCAG 1.4.12 spacing (1.5 line height, 0.12 em letters, 0.16 em words), ${n} pieces of text get cut off:`,
    spacingOk: "With more space between letters, words and lines, no text gets cut off.",
    spacingAfter: (n: number) => (n === 0 ? "With Rampa's fixes none are cut off any more." : `With the fixes ${n} are still cut off.`),
    cropAlt: "How it looks with increased spacing",
    readingTitle: "Plain language",
    readingWho: "For people with intellectual disabilities, dyslexia, little schooling or reading in another language.",
    readingNone: "Not enough Spanish or English text to measure difficulty.",
    formula: { inflesz: "INFLESZ index (Szigriszt-Pazos)", flesch: "Flesch Reading Ease" },
    stats: (w: number, avg: number, long: number, max: number) => `${w} words · ${avg} words per sentence on average · ${long} sentences over ${max} words`,
    hardest: "The hardest paragraphs",
    original: "Original",
    easy: "Plain-language version (AI)",
    noRewrite: "With the AI agent, Rampa writes the plain-language version of each paragraph here and measures it again.",
    gauge: (s: number, l: string) => `Reading score: ${s} out of 100, ${l}`,
    touchTitle: "Buttons for shaky fingers",
    touchWho: "For people with tremors, arthritis or low precision when tapping.",
    touchHint: "Move the pointer over the screenshot: the circle is the size of a fingertip.",
    touchAlt: "Page with every button and link marked by size",
    legend: { fail: "Under 24 px and crowded (fails WCAG 2.5.8)", small: "Between 24 and 44 px (borderline)", ok: "44 px or more", inline: "Links inside a sentence (exception)" },
    smallest: "The hardest to tap",
  },
};

export const LEVEL_NAME: Record<Lang, Record<ReadingLevel, string>> = {
  es: { very_hard: "muy difícil", hard: "algo difícil", normal: "normal", easy: "bastante fácil", very_easy: "muy fácil" },
  en: { very_hard: "very difficult", hard: "difficult", normal: "standard", easy: "fairly easy", very_easy: "easy" },
};

const LEVEL_COLOR: Record<ReadingLevel, string> = {
  very_hard: "var(--color-critical)",
  hard: "var(--color-serious)",
  normal: "var(--color-moderate)",
  easy: "var(--color-lime-400)",
  very_easy: "var(--color-ok)",
};

const TOUCH_COLOR: Record<TouchStatus, string> = { fail: "#ff6b6b", small: "#ffa94d", ok: "#69db7c", inline: "#8b93a7" };

function Card({ icon: Icon, title, who, children }: { icon: typeof ZoomIn; title: string; who: string; children: React.ReactNode }) {
  return (
    <article className="card p-5 sm:p-6">
      <header className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lime-400/15 text-lime-300" aria-hidden="true">
          <Icon size={20} />
        </span>
        <div>
          <h3 className="font-display text-xl font-semibold">{title}</h3>
          <p className="text-sm text-mist-300">{who}</p>
        </div>
      </header>
      <div className="mt-5">{children}</div>
    </article>
  );
}

function Verdict({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <p className={`flex items-start gap-2 rounded-xl px-4 py-3 text-sm ${ok ? "bg-ok/10 text-ok" : "bg-critical/10 text-red-200"}`}>
      {ok && <CircleCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
      <span>{children}</span>
    </p>
  );
}

function Phone({ src, label, alt }: { src: string; label: string; alt: string }) {
  return (
    <figure className="w-[236px] shrink-0">
      <figcaption className="mb-2 text-center text-xs font-semibold uppercase tracking-wider text-mist-400">{label}</figcaption>
      <div className="rounded-[28px] border-4 border-ink-600 bg-ink-950 p-1.5 shadow-xl">
        <div tabIndex={0} role="region" aria-label={alt} className="h-[440px] overflow-y-auto overflow-x-hidden rounded-[20px] bg-white">
          <img src={src} alt={alt} className="block w-full" loading="lazy" />
        </div>
      </div>
    </figure>
  );
}

export function AdaptPanel({ adapt, pageImage }: { adapt: AdaptResult; pageImage: string }) {
  const { lang } = useI18n();
  const x = TXT[lang];
  const { reflow, spacing, reading, touch } = adapt;
  const reflowBad = reflow.overflowPx > 0 || reflow.clipped > 0;

  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      {/* Zoom al 400 % */}
      <Card icon={ZoomIn} title={x.reflowTitle} who={x.reflowWho}>
        <Verdict ok={!reflowBad}>{reflowBad ? x.reflowBad(reflow.overflowPx, reflow.clipped) : x.reflowOk}</Verdict>
        {reflow.shot.image && (
          <div className="mt-5 flex flex-wrap items-end justify-center gap-4">
            <Phone src={reflow.shot.image} label={x.now} alt={x.narrowAlt(x.now)} />
            {reflowBad && reflow.after?.shot.image && (
              <>
                <ArrowRight className="mb-52 hidden text-mist-400 sm:block" aria-hidden="true" />
                <Phone src={reflow.after.shot.image} label={x.reflowAfter} alt={x.narrowAlt(x.reflowAfter)} />
              </>
            )}
          </div>
        )}
        {reflowBad && reflow.fixCss && (
          <div className="mt-5">
            <CodeBlock label={x.cssLabel} code={reflow.fixCss} tone="good" />
          </div>
        )}
      </Card>

      {/* Espaciado */}
      <Card icon={Type} title={x.spacingTitle} who={x.spacingWho}>
        {spacing.clipped.length === 0 ? (
          <Verdict ok>{x.spacingOk}</Verdict>
        ) : (
          <>
            <Verdict ok={false}>{x.spacingBad(spacing.clipped.length)}</Verdict>
            <ul className="mt-3 flex flex-wrap gap-2 text-sm">
              {[...new Set(spacing.clipped.map((c) => c.text || "—"))].slice(0, 8).map((text) => (
                <li key={text} className="rounded-lg border border-white/10 px-2.5 py-1 text-mist-200">
                  «{text}»
                </li>
              ))}
            </ul>
            {spacing.crop && (
              <figure className="mt-5">
                <figcaption className="mb-2 text-xs font-semibold uppercase tracking-wider text-mist-400">{x.cropAlt}</figcaption>
                <div className="relative inline-block max-w-full overflow-hidden rounded-xl border border-white/10 bg-white">
                  <img src={spacing.crop.image} alt={x.cropAlt} className="block max-w-full" style={{ width: 360 }} loading="lazy" />
                  <CropHighlight crop={spacing.crop} color="var(--color-critical)" />
                </div>
              </figure>
            )}
            {spacing.after && (
              <p className={`mt-4 flex items-center gap-2 text-sm ${spacing.after.clipped === 0 ? "text-ok" : "text-moderate"}`}>
                {spacing.after.clipped === 0 && <CircleCheck size={16} aria-hidden="true" />}
                {x.spacingAfter(spacing.after.clipped)}
              </p>
            )}
          </>
        )}
      </Card>

      {/* Lectura fácil */}
      <Card icon={BookOpen} title={x.readingTitle} who={x.readingWho}>
        {reading.score === null || !reading.level || !reading.lang ? (
          <p className="text-sm text-mist-300">{x.readingNone}</p>
        ) : (
          <>
            <ReadingGauge score={reading.score} level={reading.level} lang={reading.lang} label={x.gauge(reading.score, LEVEL_NAME[lang][reading.level])} />
            <p className="mt-3 text-sm text-mist-300">
              {x.stats(reading.words, reading.avgSentence, reading.longSentences, reading.lang === "es" ? 30 : 25)}
              <span className="block text-xs text-mist-400">{reading.formula ? x.formula[reading.formula] : ""}</span>
            </p>
            {reading.hardest.length > 0 && (
              <div className="mt-5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-mist-400">{x.hardest}</h4>
                <ul className="mt-3 space-y-4">
                  {reading.hardest.map((p) => (
                    <li key={p.selector} className="space-y-2">
                      <Paragraph label={x.original} text={p.text} score={p.score} level={p.level} lang={lang} tone="bad" />
                      {p.rewrite && <Paragraph label={x.easy} text={p.rewrite.text} score={p.rewrite.score} level={p.rewrite.level} lang={lang} tone="good" ai />}
                    </li>
                  ))}
                </ul>
                {!reading.hardest.some((p) => p.rewrite) && (
                  <p className="mt-4 flex items-start gap-2 text-sm text-violet-200">
                    <Bot size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    {x.noRewrite}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </Card>

      {/* Objetivos táctiles */}
      <Card icon={Hand} title={x.touchTitle} who={x.touchWho}>
        <TouchMap touch={touch} image={pageImage} lang={lang} />
      </Card>
    </div>
  );
}

function ReadingGauge({ score, level, lang, label }: { score: number; level: ReadingLevel; lang: "es" | "en"; label: string }) {
  const cuts = lang === "es" ? [0, 40, 55, 65, 80, 100] : [0, 30, 50, 65, 80, 100];
  const levels: ReadingLevel[] = ["very_hard", "hard", "normal", "easy", "very_easy"];
  return (
    <div>
      <p className="flex items-baseline gap-2">
        <span className="font-display text-4xl font-semibold tabular-nums" style={{ color: LEVEL_COLOR[level] }}>
          {score}
        </span>
        <span className="text-mist-400">/ 100</span>
        <span className="ml-1 rounded-full px-2.5 py-0.5 text-sm font-semibold" style={{ color: LEVEL_COLOR[level], background: "rgb(255 255 255 / 0.06)" }}>
          {LEVEL_NAME[lang][level]}
        </span>
      </p>
      <div role="img" aria-label={label} className="relative mt-3 h-3 w-full">
        <div className="flex h-full overflow-hidden rounded-full">
          {levels.map((l, i) => (
            <div key={l} style={{ width: `${cuts[i + 1] - cuts[i]}%`, background: LEVEL_COLOR[l], opacity: l === level ? 1 : 0.3 }} />
          ))}
        </div>
        <div className="absolute -top-1 h-5 w-1 -translate-x-1/2 rounded bg-white shadow" style={{ left: `${Math.min(99, Math.max(1, score))}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-mist-400" aria-hidden="true">
        <span>{LEVEL_NAME[lang].very_hard}</span>
        <span>{LEVEL_NAME[lang].very_easy}</span>
      </div>
    </div>
  );
}

function Paragraph({ label, text, score, level, lang, tone, ai }: { label: string; text: string; score: number; level: ReadingLevel; lang: Lang; tone: "bad" | "good"; ai?: boolean }) {
  return (
    <div className={`rounded-xl border p-3.5 ${tone === "bad" ? "border-critical/25 bg-critical/5" : "border-ok/25 bg-ok/5"}`}>
      <p className="mb-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold">
        <span className={`flex items-center gap-1 ${tone === "bad" ? "text-red-200" : "text-ok"}`}>
          {ai && <Bot size={13} aria-hidden="true" />}
          {label}
        </span>
        <span className="rounded-full bg-white/10 px-2 py-0.5 tabular-nums" style={{ color: LEVEL_COLOR[level] }}>
          {score}/100 · {LEVEL_NAME[lang][level]}
        </span>
      </p>
      <p className="text-sm leading-relaxed text-mist-100">{text}</p>
    </div>
  );
}

function TouchMap({ touch, image, lang }: { touch: AdaptResult["touch"]; image: string; lang: Lang }) {
  const x = TXT[lang];
  const [finger, setFinger] = useState<{ x: number; y: number } | null>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const FINGER = 22; // radio de una yema de dedo, ~44 px CSS
  const hits = finger
    ? new Set(
        touch.targets
          .filter((t) => {
            const dx = Math.max(t.box.x - finger.x, 0, finger.x - (t.box.x + t.box.width));
            const dy = Math.max(t.box.y - finger.y, 0, finger.y - (t.box.y + t.box.height));
            return Math.hypot(dx, dy) <= FINGER;
          })
          .map((t) => t.selector),
      )
    : new Set<string>();
  const worst = touch.targets.filter((t) => t.status === "fail").slice(0, 6);
  const statuses: TouchStatus[] = ["fail", "small", "ok", "inline"];

  return (
    <div>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {statuses.map((s) => (
          <li key={s} className="flex items-center gap-2 text-mist-200">
            <span className="size-3 rounded-sm border-2" style={{ borderColor: TOUCH_COLOR[s] }} aria-hidden="true" />
            <span className="tabular-nums font-semibold">{touch.counts[s]}</span>
            <span className="text-mist-300">{x.legend[s]}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-mist-400">{x.touchHint}</p>
      <div tabIndex={0} role="region" aria-label={x.touchAlt} className="mt-2 max-h-[460px] overflow-y-auto rounded-xl border border-white/10 bg-white">
        <div
          onPointerMove={(e) => {
            if (!natural) return;
            const r = e.currentTarget.getBoundingClientRect();
            const k = natural.width / r.width;
            setFinger({ x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k });
          }}
          onPointerLeave={() => setFinger(null)}
        >
          <PageCanvas src={image} alt={x.touchAlt} onSize={setNatural}>
            {(size) => {
              const k = Math.max(1, size.width / 640);
              return (
                <g>
                  {touch.targets
                    .filter((t) => t.box.y < size.height)
                    .map((t) => {
                      const hit = hits.has(t.selector);
                      return (
                        <rect
                          key={t.selector}
                          x={t.box.x - 2}
                          y={t.box.y - 2}
                          width={t.box.width + 4}
                          height={t.box.height + 4}
                          rx={4}
                          fill={hit ? TOUCH_COLOR[t.status] : t.status === "fail" ? "rgb(255 107 107 / 0.25)" : "none"}
                          fillOpacity={hit ? 0.45 : 1}
                          stroke={TOUCH_COLOR[t.status]}
                          strokeWidth={(t.status === "fail" ? 2.5 : 1.5) * k}
                          strokeDasharray={t.status === "inline" ? `${4 * k} ${3 * k}` : undefined}
                        />
                      );
                    })}
                  {touch.targets
                    .filter((t) => t.status === "fail" && t.box.y < size.height)
                    .map((t) => (
                      <circle key={`c-${t.selector}`} cx={t.box.x + t.box.width / 2} cy={t.box.y + t.box.height / 2} r={12} fill="none" stroke="#ff6b6b" strokeWidth={1 * k} opacity={0.8} />
                    ))}
                  {finger && <circle cx={finger.x} cy={finger.y} r={FINGER} fill="rgb(124 92 255 / 0.28)" stroke="#7c5cff" strokeWidth={2 * k} />}
                </g>
              );
            }}
          </PageCanvas>
        </div>
      </div>
      {worst.length > 0 && (
        <div className="mt-4">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-mist-400">{x.smallest}</h4>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {worst.map((t) => (
              <li key={t.selector} className="rounded-lg border border-critical/30 px-2.5 py-1 text-mist-200">
                {t.name} <span className="tabular-nums text-mist-400">· {Math.round(t.box.width)}×{Math.round(t.box.height)} px</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
