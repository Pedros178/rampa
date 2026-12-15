import { Bot, Check, Circle, Info, LoaderCircle, Minus } from "lucide-react";
import { useEffect, useRef } from "react";
import { PHASES } from "../../../shared/types";
import { useI18n } from "../lib/i18n";
import type { LiveState } from "../pages/AuditPage";

export function LiveView({ state, notice }: { state: LiveState; notice: string | null }) {
  const { t, fmt } = useI18n();
  const logRef = useRef<HTMLOListElement>(null);

  // Cada mensaje nuevo baja el registro hasta el final.
  const logCount = state.logs.length;
  useEffect(() => {
    const el = logRef.current;
    if (el && logCount > 0) el.scrollTop = el.scrollHeight;
  }, [logCount]);

  const phases = PHASES;
  const doneCount = phases.filter((p) => state.phases[p] === "done" || state.phases[p] === "skip").length;
  const progress = Math.round((doneCount / phases.length) * 100);
  const focus = state.focus;

  return (
    <div className="mx-auto max-w-7xl px-5 pb-10 pt-4 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-mist-400">{t.liveTitle}</p>
          <h1 className="truncate font-display text-3xl font-semibold tracking-tight sm:text-4xl">{state.url ?? "…"}</h1>
        </div>
        <p className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-sm text-mist-200" role="status">
          <span className="pulse-ring size-2.5 rounded-full bg-lime-400" aria-hidden="true" />
          {state.status === "queued" ? fmt(t.queued, { n: state.position ?? 1 }) : t.running}
          {state.mode && <span className="text-mist-400">· {state.mode === "ai" ? t.modeAI : t.modeRules}</span>}
        </p>
      </div>
      {notice && (
        <p className="mt-4 flex items-center gap-2 rounded-xl border border-moderate/30 bg-moderate/10 px-4 py-2.5 text-sm text-yellow-100">
          <Info size={16} aria-hidden="true" />
          {notice}
        </p>
      )}

      <div
        className="mt-6 h-1.5 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t.running}
      >
        <div className="h-full rounded-full bg-gradient-to-r from-lime-400 to-violet-400 transition-[width] duration-700" style={{ width: `${progress}%` }} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.65fr_1fr]">
        <section aria-label={t.liveBrowser} className="card self-start overflow-hidden">
          <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
            <span className="flex gap-1.5" aria-hidden="true">
              <span className="size-3 rounded-full bg-[#ff5f57]" />
              <span className="size-3 rounded-full bg-[#febc2e]" />
              <span className="size-3 rounded-full bg-[#28c840]" />
            </span>
            <span className="flex-1 truncate rounded-lg bg-white/5 px-3 py-1 text-center text-xs text-mist-300">{state.url ?? ""}</span>
          </div>
          <div className="relative aspect-[1280/800] bg-ink-950">
            {state.frame ? (
              <img src={state.frame} alt="" className="absolute inset-0 size-full object-cover object-top" />
            ) : (
              <div className="absolute inset-0 grid place-items-center text-sm text-mist-400">
                <span className="flex items-center gap-2">
                  <LoaderCircle className="animate-spin" size={18} aria-hidden="true" />
                  {t.waitingFrame}
                </span>
              </div>
            )}
            {focus?.box && (
              <div
                // Una caja nueva por cada parada: nunca se ve a medio camino entre dos elementos.
                key={`${focus.label}-${focus.box.x}-${focus.box.y}`}
                aria-hidden="true"
                className="fade-in pointer-events-none absolute rounded-md"
                style={{
                  left: `${(focus.box.x / focus.viewport.width) * 100}%`,
                  top: `${(focus.box.y / focus.viewport.height) * 100}%`,
                  width: `${(focus.box.width / focus.viewport.width) * 100}%`,
                  height: `${(focus.box.height / focus.viewport.height) * 100}%`,
                  boxShadow: focus.visible ? "0 0 0 3px #c6f36b, 0 0 24px 4px rgba(198,243,107,.45)" : "0 0 0 3px #ff6b6b, 0 0 24px 4px rgba(255,107,107,.5)",
                }}
              >
                <span
                  className="absolute -top-7 left-0 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold text-ink-950"
                  style={{ background: focus.visible ? "#c6f36b" : "#ff6b6b" }}
                >
                  {focus.label}
                  {!focus.visible && ` · ${t.focusNoIndicator}`}
                </span>
              </div>
            )}
          </div>
        </section>

        <aside className="flex min-h-0 flex-col gap-6">
          <section className="card p-5" aria-labelledby="phases-title">
            <h2 id="phases-title" className="sr-only">
              {t.running}
            </h2>
            <ol className="space-y-2.5">
              {phases.map((p) => {
                const s = state.phases[p];
                return (
                  <li key={p} className="flex items-center gap-3 text-sm">
                    <span
                      className={`grid size-6 shrink-0 place-items-center rounded-full ${s === "done" ? "bg-lime-400 text-ink-950" : s === "active" ? "bg-violet-400/20 text-violet-300" : "bg-white/5 text-mist-400"}`}
                      aria-hidden="true"
                    >
                      {s === "done" ? <Check size={14} strokeWidth={3} /> : s === "active" ? <LoaderCircle size={14} className="animate-spin" /> : s === "skip" ? <Minus size={14} /> : <Circle size={8} />}
                    </span>
                    <span className={s === "pending" ? "text-mist-400" : s === "skip" ? "text-mist-400 line-through" : "text-mist-100"}>{t.phases[p]}</span>
                    {s === "skip" && <span className="text-xs text-mist-400">({t.skipped})</span>}
                  </li>
                );
              })}
            </ol>
          </section>

          <section className="card flex min-h-[260px] flex-1 flex-col p-5" aria-labelledby="log-title">
            <h2 id="log-title" className="font-display text-sm font-semibold uppercase tracking-wider text-mist-400">
              {t.liveLog}
            </h2>
            <ol ref={logRef} role="log" aria-live="polite" aria-labelledby="log-title" tabIndex={0} className="mt-3 max-h-[420px] flex-1 space-y-2 overflow-y-auto pr-1 text-sm">
              {state.logs.map((l, i) => (
                <li key={`${l.at}-${i}`} className="fade-up flex gap-2.5">
                  {l.kind === "agent" ? (
                    <Bot size={16} className="mt-0.5 shrink-0 text-violet-300" aria-hidden="true" />
                  ) : (
                    <span
                      className={`mt-[7px] size-1.5 shrink-0 rounded-full ${l.kind === "found" ? "bg-serious" : l.kind === "warn" ? "bg-critical" : "bg-mist-400"}`}
                      aria-hidden="true"
                    />
                  )}
                  <span className={l.kind === "agent" ? "text-violet-200" : l.kind === "found" ? "text-mist-100" : "text-mist-300"}>{l.text}</span>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
