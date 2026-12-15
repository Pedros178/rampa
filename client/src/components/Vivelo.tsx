import { Ban, CircleCheck, EyeOff, Keyboard, Pause, Play, RotateCcw, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Experience, ExperienceMoment, Lang, MomentFlag } from "../../../shared/types";
import { useI18n } from "../lib/i18n";
import { speak } from "../lib/speech";

type Mode = "blind" | "keyboard";
type Version = "before" | "after";

const TXT = {
  es: {
    modeLabel: "Cómo navego",
    blind: "Sin ver la pantalla",
    keyboard: "Sin mouse",
    versionLabel: "Versión de la página",
    before: "Hoy",
    after: "Con las correcciones",
    goal: "Mi objetivo",
    play: "Reproducir",
    pause: "Pausa",
    restart: "Volver a empezar",
    prev: "Momento anterior",
    next: "Momento siguiente",
    position: "Momento",
    of: "de",
    voiceOn: "Voz activada",
    voiceOff: "Voz desactivada",
    showScreen: "Mostrar la pantalla",
    revealFocus: "Revelar dónde está el foco",
    reader: "Lector de pantalla",
    silence: "(silencio)",
    stageBlind: "Pantalla apagada: así la vive una persona ciega",
    stageKeyboard: "Lo que se ve en la pantalla en este momento",
    flags: { invisible: "Foco invisible", unnamed: "Sin nombre", vague: "Nombre que no dice nada" } satisfies Record<MomentFlag, string>,
    blocked: "No pude",
    success: "Lo logré",
    summaryBlind: (unnamed: number, vague: number) => `${unnamed} veces escuché un control sin nombre y ${vague} veces un enlace que no dice a dónde lleva.`,
    summaryKeyboard: (invisible: number, total: number) => `En ${invisible} de ${total} paradas no supe dónde estaba el foco.`,
    tryAfter: "Ver cómo queda con las correcciones",
    target: "lo que necesito",
    speed: "Velocidad",
  },
  en: {
    modeLabel: "How I browse",
    blind: "Without seeing the screen",
    keyboard: "Without a mouse",
    versionLabel: "Page version",
    before: "Today",
    after: "With the fixes",
    goal: "My goal",
    play: "Play",
    pause: "Pause",
    restart: "Start over",
    prev: "Previous moment",
    next: "Next moment",
    position: "Moment",
    of: "of",
    voiceOn: "Voice on",
    voiceOff: "Voice off",
    showScreen: "Show the screen",
    revealFocus: "Reveal where focus is",
    reader: "Screen reader",
    silence: "(silence)",
    stageBlind: "Screen off: how a blind person experiences it",
    stageKeyboard: "What's on screen at this moment",
    flags: { invisible: "Invisible focus", unnamed: "No name", vague: "Name that says nothing" } satisfies Record<MomentFlag, string>,
    blocked: "I couldn't",
    success: "I did it",
    summaryBlind: (unnamed: number, vague: number) => `${unnamed} times I heard a control with no name and ${vague} times a link that doesn't say where it goes.`,
    summaryKeyboard: (invisible: number, total: number) => `At ${invisible} of ${total} stops I couldn't tell where focus was.`,
    tryAfter: "See how it looks with the fixes",
    target: "what I need",
    speed: "Speed",
  },
};

const RELEVANT: Record<Mode, MomentFlag[]> = { blind: ["unnamed", "vague"], keyboard: ["invisible"] };
const RATES = [0.8, 1, 1.4, 1.8];

function isProblem(m: ExperienceMoment, mode: Mode): boolean {
  return m.kind === "blocked" || m.kind === "trap" || m.flags.some((f) => RELEVANT[mode].includes(f));
}

export function Vivelo({ experience, lang: reportLang }: { experience: { before: Experience; after?: Experience }; lang: Lang }) {
  const { lang } = useI18n();
  const x = TXT[lang];
  const [mode, setMode] = useState<Mode>("blind");
  const [version, setVersion] = useState<Version>("before");
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [voice, setVoice] = useState(true);
  const [rate, setRate] = useState(1);
  const [showScreen, setShowScreen] = useState(false);
  const [reveal, setReveal] = useState(false);
  const cancel = useRef<(() => void) | null>(null);

  const exp = version === "after" && experience.after ? experience.after : experience.before;
  const moments = exp.moments;
  const m = moments[Math.min(index, moments.length - 1)];
  const atEnd = index >= moments.length - 1;
  const caption = mode === "blind" ? m.caption.blind : m.caption.keyboard;

  const stop = useCallback(() => {
    cancel.current?.();
    cancel.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  // Reproduce el momento actual y avanza solo.
  useEffect(() => {
    if (!playing) return;
    const minMs = Math.max(2200, caption.length * 48) / rate;
    const started = Date.now();
    let timer: number | undefined;
    const advance = () => {
      const wait = Math.max(0, minMs - (Date.now() - started));
      timer = window.setTimeout(() => {
        setIndex((i) => {
          if (i + 1 >= moments.length) {
            setPlaying(false);
            return i;
          }
          return i + 1;
        });
      }, wait + 350);
    };
    const text = mode === "blind" ? m.speech || caption : "";
    if (voice && text) cancel.current = speak(text, reportLang, rate, advance);
    else advance();
    return () => {
      window.clearTimeout(timer);
      stop();
    };
    // `m` cambia con cada momento (y con la versión antes/después): aunque dos momentos digan lo mismo, se reproduce.
  }, [playing, m, mode, voice, rate, caption, moments.length, reportLang, stop]);

  const go = (i: number) => {
    stop();
    setIndex(Math.max(0, Math.min(moments.length - 1, i)));
  };

  const stats = useMemo(() => {
    const steps = moments.filter((mm) => mm.kind === "step");
    return {
      total: steps.length,
      invisible: steps.filter((mm) => mm.flags.includes("invisible")).length,
      unnamed: steps.filter((mm) => mm.flags.includes("unnamed")).length,
      vague: steps.filter((mm) => mm.flags.includes("vague")).length,
    };
  }, [moments]);

  const box = m.box && m.box.width > 0 ? m.box : null;
  const vw = exp.viewport.width;
  const vh = exp.viewport.height;
  const showImage = mode === "keyboard" || showScreen;
  const drawBox = box && (m.kind === "blocked" || (mode === "keyboard" && reveal) || (mode === "blind" && showScreen && m.kind === "step"));
  const flags = m.flags.filter((f) => RELEVANT[mode].includes(f));

  return (
    <div className="card overflow-hidden">
      {/* Opciones */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-4">
        <Segmented
          label={x.modeLabel}
          value={mode}
          onChange={(v) => {
            setMode(v);
            stop();
          }}
          options={[
            { value: "blind", label: x.blind, icon: EyeOff },
            { value: "keyboard", label: x.keyboard, icon: Keyboard },
          ]}
        />
        {experience.after && (
          <Segmented
            label={x.versionLabel}
            value={version}
            onChange={(v) => {
              setVersion(v);
              stop();
              setIndex(0);
            }}
            options={[
              { value: "before", label: x.before },
              { value: "after", label: x.after },
            ]}
          />
        )}
      </div>

      <p className="px-4 pt-4 text-sm text-mist-300 sm:px-6">
        <span className="font-semibold text-mist-100">{x.goal}:</span> {exp.goal}
      </p>

      {/* Escenario */}
      <div className="p-4 sm:px-6">
        <div
          role="img"
          aria-label={mode === "blind" && !showScreen ? x.stageBlind : x.stageKeyboard}
          className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-white/10 bg-black"
        >
          {m.image && (
            <img
              src={m.image}
              alt=""
              className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${showImage ? (mode === "blind" ? "opacity-25" : "opacity-100") : "opacity-0"}`}
            />
          )}
          {drawBox && box && (
            <div
              key={`${index}-${version}`}
              className={`fade-in absolute rounded-md border-[3px] ${m.kind === "blocked" ? "border-dashed border-critical" : "border-violet-400"}`}
              style={{
                left: `${((box.x - 4) / vw) * 100}%`,
                top: `${((box.y - 4) / vh) * 100}%`,
                width: `${((box.width + 8) / vw) * 100}%`,
                height: `${((box.height + 8) / vh) * 100}%`,
                boxShadow: m.kind === "blocked" ? "0 0 0 9999px rgb(0 0 0 / 0.45)" : "0 0 0 9999px rgb(0 0 0 / 0.25)",
              }}
            >
              {m.kind === "blocked" && (
                <span className="absolute -top-7 left-0 whitespace-nowrap rounded-md bg-critical px-2 py-0.5 text-xs font-semibold text-ink-950">{x.target}</span>
              )}
            </div>
          )}

          {flags.length > 0 && (
            <ul className="absolute left-3 top-3 flex flex-wrap gap-1.5">
              {flags.map((f) => (
                <li key={f} className="rounded-full bg-critical px-2.5 py-1 text-xs font-semibold text-ink-950">
                  {x.flags[f]}
                </li>
              ))}
            </ul>
          )}

          {/* Modo sin vista: lo que dice el lector, grande y en el centro */}
          {mode === "blind" && m.kind !== "blocked" && (
            <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center px-6">
              <p className="flex max-w-xl items-center gap-3 rounded-2xl border border-white/15 bg-ink-950/80 px-5 py-4 text-lg text-mist-100 shadow-2xl sm:text-2xl">
                <Volume2 size={24} className="shrink-0 text-lime-300" aria-hidden="true" />
                <span>
                  <span className="sr-only">{x.reader}: </span>
                  {m.speech || x.silence}
                </span>
              </p>
            </div>
          )}

          {/* Pensamiento en primera persona */}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/70 to-transparent px-5 pb-4 pt-12 sm:px-8 sm:pb-6">
            <p aria-live="polite" className="max-w-3xl text-base font-medium leading-snug text-white sm:text-xl">
              {caption}
            </p>
          </div>

          {/* Tarjeta final */}
          {atEnd && (m.kind === "blocked" || m.kind === "trap" || m.kind === "done") && !playing && (
            <div className="fade-in absolute right-3 top-3 max-w-xs rounded-2xl border border-white/15 bg-ink-950/90 p-4 shadow-2xl">
              <p className={`flex items-center gap-2 font-display text-lg font-semibold ${exp.outcome === "blocked" ? "text-critical" : "text-ok"}`}>
                {exp.outcome === "blocked" ? <Ban size={18} aria-hidden="true" /> : <CircleCheck size={18} aria-hidden="true" />}
                {exp.outcome === "blocked" ? x.blocked : x.success} {exp.goal}
              </p>
              <p className="mt-1.5 text-sm text-mist-200">{mode === "blind" ? x.summaryBlind(stats.unnamed, stats.vague) : x.summaryKeyboard(stats.invisible, stats.total)}</p>
              {version === "before" && experience.after && (
                <button
                  type="button"
                  onClick={() => {
                    setVersion("after");
                    setIndex(0);
                    setPlaying(true);
                  }}
                  className="mt-3 rounded-lg bg-lime-400 px-3 py-1.5 text-sm font-semibold text-ink-950 hover:bg-lime-300"
                >
                  {x.tryAfter}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Controles */}
        <div className="no-print mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => go(index - 1)} aria-label={x.prev} className="grid size-10 place-items-center rounded-xl border border-white/10 hover:bg-white/5">
            <SkipBack size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (playing) {
                stop();
                setPlaying(false);
              } else {
                if (atEnd) setIndex(0);
                setPlaying(true);
              }
            }}
            className="flex h-10 items-center gap-2 rounded-xl bg-lime-400 px-4 font-semibold text-ink-950 hover:bg-lime-300"
          >
            {playing ? <Pause size={18} aria-hidden="true" /> : atEnd ? <RotateCcw size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {playing ? x.pause : atEnd ? x.restart : x.play}
          </button>
          <button type="button" onClick={() => go(index + 1)} aria-label={x.next} className="grid size-10 place-items-center rounded-xl border border-white/10 hover:bg-white/5">
            <SkipForward size={18} aria-hidden="true" />
          </button>

          <div className="relative mx-1 min-w-[160px] flex-1 rounded has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-lime-400 has-[:focus-visible]:outline-solid">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 flex h-2 -translate-y-1/2 gap-0.5" aria-hidden="true">
              {moments.map((mm, i) => (
                <span
                  key={i}
                  className="h-full flex-1 rounded-sm"
                  style={{ background: isProblem(mm, mode) ? "var(--color-critical)" : i <= index ? "var(--color-lime-400)" : "rgb(255 255 255 / 0.15)", opacity: i <= index ? 1 : 0.55 }}
                />
              ))}
            </div>
            <input
              type="range"
              min={0}
              max={moments.length - 1}
              value={index}
              onChange={(e) => go(Number(e.target.value))}
              aria-label={x.position}
              aria-valuetext={`${x.position} ${index + 1} ${x.of} ${moments.length}`}
              className="relative w-full cursor-pointer opacity-0"
            />
          </div>
          <span className="text-sm tabular-nums text-mist-300" aria-hidden="true">
            {index + 1}/{moments.length}
          </span>

          <button
            type="button"
            onClick={() => {
              setVoice((v) => !v);
              stop();
            }}
            aria-pressed={voice}
            className="flex h-10 items-center gap-1.5 rounded-xl border border-white/10 px-3 text-sm hover:bg-white/5"
          >
            {voice ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
            {voice ? x.voiceOn : x.voiceOff}
          </button>
          <label className="flex h-10 items-center gap-2 rounded-xl border border-white/10 px-3 text-sm">
            <span className="sr-only">{x.speed}</span>
            <select value={rate} onChange={(e) => setRate(Number(e.target.value))} className="bg-transparent outline-none">
              {RATES.map((r) => (
                <option key={r} value={r} className="bg-ink-900">
                  {r}×
                </option>
              ))}
            </select>
          </label>
          {mode === "blind" ? (
            <Toggle checked={showScreen} onChange={setShowScreen} label={x.showScreen} />
          ) : (
            <Toggle checked={reveal} onChange={setReveal} label={x.revealFocus} />
          )}
        </div>
      </div>
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: typeof EyeOff }[];
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-xl border border-white/10 p-1">
      {options.map((o) => {
        const Icon = o.icon;
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ${active ? "bg-lime-400 font-semibold text-ink-950" : "text-mist-200 hover:bg-white/5"}`}
          >
            {Icon && <Icon size={15} aria-hidden="true" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-white/10 px-3 text-sm hover:bg-white/5">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-lime-400" />
      {label}
    </label>
  );
}
