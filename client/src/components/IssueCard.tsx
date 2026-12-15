import { Bot, Check, CircleCheck, CircleX, Copy, Wrench } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Issue } from "../../../shared/types";
import { wcagLabel, wcagLevel, wcagUrl } from "../../../shared/wcag";
import { impactLabel, personaLabel, useI18n } from "../lib/i18n";
import { impactColor, personaIcon } from "../lib/visual";

export function CodeBlock({ label, code, tone }: { label: string; code: string; tone: "bad" | "good" | "plain" }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  // Si el código no cabe y se desplaza, el bloque debe poder enfocarse para moverlo con el teclado (WCAG 2.1.1).
  const preRef = useRef<HTMLPreElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    const el = preRef.current;
    if (!el) return;
    // Se vuelve a medir cuando cambia el código (cambia el contenido, no siempre el tamaño de la caja).
    const check = () => setScrollable(code.length > 0 && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1));
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [code]);
  return (
    <div className="min-w-0 flex-1 overflow-hidden rounded-xl border border-white/10 bg-ink-950/70">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
        <span className={`flex items-center gap-1.5 text-xs font-semibold ${tone === "bad" ? "text-critical" : tone === "good" ? "text-ok" : "text-mist-200"}`}>
          {tone === "bad" ? <CircleX size={14} aria-hidden="true" /> : tone === "good" ? <CircleCheck size={14} aria-hidden="true" /> : null}
          {label}
        </span>
        <button
          type="button"
          className="no-print flex items-center gap-1 rounded-md px-2 py-1 text-xs text-mist-300 hover:bg-white/5 hover:text-mist-100"
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            });
          }}
        >
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          <span>{copied ? t.copied : t.copyCode}</span>
          <span className="sr-only">
            {" "}
            · {label}
          </span>
        </button>
      </div>
      <pre
        ref={preRef}
        className="code max-h-72 overflow-auto p-3 text-mist-200"
        {...(scrollable ? { tabIndex: 0, role: "region", "aria-label": label } : {})}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function IssueCard({ issue, index }: { issue: Issue; index: number }) {
  const { t, lang, fmt } = useI18n();
  const color = impactColor[issue.impact];
  const headingId = `issue-${issue.id}`;

  return (
    <article aria-labelledby={headingId} className="card relative overflow-hidden p-5 sm:p-6">
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: color }} aria-hidden="true" />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full px-2.5 py-0.5 font-semibold text-ink-950" style={{ background: color }}>
              {impactLabel[lang][issue.impact]}
            </span>
            {issue.source === "ai" ? (
              <span className="flex items-center gap-1 rounded-full bg-violet-400/15 px-2.5 py-0.5 text-violet-200">
                <Bot size={13} aria-hidden="true" />
                {t.foundByAI}
              </span>
            ) : (
              <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-mist-300">{t.foundByRules}</span>
            )}
            {issue.count > 1 && <span className="text-mist-400">{fmt(t.affectedElements, { n: issue.count })}</span>}
          </div>
          <h3 id={headingId} className="mt-2 font-display text-xl font-semibold leading-snug">
            <span className="mr-2 text-mist-400 tabular-nums">{index + 1}.</span>
            {issue.title}
          </h3>
        </div>
        <div className="flex flex-col items-end gap-1.5 text-xs">
          {issue.resolvedAfter === true && (
            <span className="flex items-center gap-1 rounded-full bg-ok/15 px-2.5 py-1 font-medium text-ok">
              <CircleCheck size={14} aria-hidden="true" />
              {t.verified}
            </span>
          )}
          {issue.resolvedAfter === false && issue.autoFixed && (
            <span className="flex items-center gap-1 rounded-full bg-moderate/15 px-2.5 py-1 font-medium text-moderate">{t.stillThere}</span>
          )}
          {issue.autoFixed && issue.resolvedAfter === undefined && (
            <span className="flex items-center gap-1 rounded-full bg-lime-400/15 px-2.5 py-1 font-medium text-lime-300">
              <Wrench size={13} aria-hidden="true" />
              {t.fixedPreview}
            </span>
          )}
        </div>
      </header>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_minmax(0,380px)]">
        <div className="min-w-0 space-y-4">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-mist-400">{t.whatHappens}</h4>
            <p className="mt-1.5 leading-relaxed text-mist-100">{issue.explanation}</p>
          </div>
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-mist-400">{t.whoAffected}</h4>
            <ul className="mt-2 flex flex-wrap gap-2">
              {issue.personas.map((p) => {
                const Icon = personaIcon[p];
                return (
                  <li key={p} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1 text-sm text-mist-200">
                    <Icon size={15} aria-hidden="true" />
                    {personaLabel[lang][p]}
                  </li>
                );
              })}
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-mist-400">{t.howToFix}</h4>
            <p className="mt-1.5 leading-relaxed text-mist-200">{issue.howToFix}</p>
          </div>
          {(issue.codeBefore || issue.codeAfter) && (
            <div className="flex flex-col gap-3 xl:flex-row">
              {issue.codeBefore && <CodeBlock label={t.before} code={issue.codeBefore} tone="bad" />}
              {issue.codeAfter && <CodeBlock label={t.after} code={issue.codeAfter} tone="good" />}
            </div>
          )}
          {issue.wcag.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mist-400">
              <span>{t.wcag}</span>
              {issue.wcag.map((w) => {
                const href = wcagUrl(w);
                const label = wcagLabel(w, lang);
                return href ? (
                  <a
                    key={w}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-md bg-white/5 px-2 py-0.5 text-mist-200 underline decoration-white/20 underline-offset-2 hover:bg-white/10 hover:text-mist-100"
                  >
                    {label}
                    {wcagLevel(w) && <span className="ml-1 text-mist-400">({wcagLevel(w)})</span>}
                  </a>
                ) : (
                  <span key={w} className="rounded-md bg-white/5 px-2 py-0.5 font-mono text-mist-300">
                    {w}
                  </span>
                );
              })}
            </p>
          )}
        </div>

        {issue.crop && (
          <figure className="self-start">
            <figcaption className="mb-2 text-xs font-semibold uppercase tracking-wider text-mist-400">{t.where}</figcaption>
            <div className="relative overflow-hidden rounded-xl border border-white/10 bg-white">
              <img src={issue.crop.image} alt="" className="block w-full" loading="lazy" />
              <CropHighlight crop={issue.crop} color={color} />
            </div>
          </figure>
        )}
      </div>
    </article>
  );
}

export function CropHighlight({ crop, color }: { crop: NonNullable<Issue["crop"]>; color: string }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  return (
    <>
      <img
        src={crop.image}
        alt=""
        aria-hidden="true"
        className="hidden"
        onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
      />
      {size && (
        <svg className="pointer-events-none absolute inset-0 size-full" viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden="true">
          <rect
            x={crop.highlight.x - 4}
            y={crop.highlight.y - 4}
            width={crop.highlight.width + 8}
            height={crop.highlight.height + 8}
            rx={6}
            fill="none"
            stroke={color}
            strokeWidth={3}
            strokeDasharray="7 5"
          />
        </svg>
      )}
    </>
  );
}
