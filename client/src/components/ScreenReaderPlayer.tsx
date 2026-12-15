import { ChevronRight, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Lang, SpeechLine } from "../../../shared/types";
import { useI18n } from "../lib/i18n";
import { PageCanvas } from "./PageCanvas";

const RATES = [0.8, 1, 1.4, 1.8];

function pickVoice(lang: Lang): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  return voices.find((v) => v.lang.toLowerCase().startsWith(lang) && v.localService) ?? voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ?? null;
}

export function ScreenReaderPlayer({ lines, image, lang }: { lines: SpeechLine[]; image: string; lang: Lang }) {
  const { t } = useI18n();
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [hasVoice, setHasVoice] = useState(true);
  const listRef = useRef<HTMLOListElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [scale, setScale] = useState(1);

  const visible = useMemo(() => (onlyProblems ? lines.filter((l) => l.problemCode) : lines), [lines, onlyProblems]);
  const line = visible[Math.min(current, visible.length - 1)];

  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) {
      setHasVoice(false);
      return;
    }
    const check = () => setHasVoice(pickVoice(lang) !== null || synth.getVoices().length > 0);
    check();
    synth.addEventListener?.("voiceschanged", check);
    return () => synth.removeEventListener?.("voiceschanged", check);
  }, [lang]);

  const stop = useCallback(() => {
    window.clearTimeout(timer.current);
    window.speechSynthesis?.cancel();
  }, []);

  useEffect(() => stop, [stop]);

  // Reproduce la línea actual y avanza sola.
  useEffect(() => {
    if (!playing || !line) return;
    const next = () => {
      setCurrent((i) => {
        if (i + 1 >= visible.length) {
          setPlaying(false);
          return i;
        }
        return i + 1;
      });
    };
    const synth = window.speechSynthesis;
    const voice = synth ? pickVoice(lang) : null;
    if (synth && (voice || synth.getVoices().length > 0)) {
      const u = new SpeechSynthesisUtterance(line.text);
      u.lang = lang === "es" ? "es-ES" : "en-US";
      if (voice) u.voice = voice;
      u.rate = rate * 1.1;
      u.onend = () => {
        timer.current = window.setTimeout(next, 120);
      };
      synth.cancel();
      synth.speak(u);
    } else {
      timer.current = window.setTimeout(next, Math.max(900, line.text.length * 55) / rate);
    }
    return () => {
      window.clearTimeout(timer.current);
      synth?.cancel();
    };
  }, [playing, line, rate, lang, visible.length]);

  // Mantiene visibles la línea activa y su recuadro sobre la página.
  useEffect(() => {
    const item = listRef.current?.querySelector<HTMLElement>(`[data-index="${current}"]`);
    if (item && listRef.current) {
      const list = listRef.current;
      const top = item.offsetTop - list.offsetTop;
      if (top < list.scrollTop || top > list.scrollTop + list.clientHeight - item.offsetHeight) {
        list.scrollTo({ top: top - list.clientHeight / 3, behavior: "smooth" });
      }
    }
    const stage = stageRef.current;
    if (stage && line?.box) {
      stage.scrollTo({ top: Math.max(0, line.box.y * scale - stage.clientHeight / 3), behavior: "smooth" });
    }
  }, [current, line, scale]);

  const go = (i: number) => {
    stop();
    setCurrent(Math.max(0, Math.min(visible.length - 1, i)));
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex min-w-0 flex-col">
        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => go(current - 1)}
            className="grid size-10 place-items-center rounded-xl border border-white/10 hover:bg-white/5"
            aria-label={lang === "es" ? "Frase anterior" : "Previous phrase"}
          >
            <SkipBack size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (playing) stop();
              setPlaying((p) => !p);
            }}
            className="flex h-10 items-center gap-2 rounded-xl bg-lime-400 px-4 font-semibold text-ink-950 hover:bg-lime-300"
          >
            {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {playing ? t.pause : t.play}
          </button>
          <button
            type="button"
            onClick={() => go(current + 1)}
            className="grid size-10 place-items-center rounded-xl border border-white/10 hover:bg-white/5"
            aria-label={lang === "es" ? "Frase siguiente" : "Next phrase"}
          >
            <SkipForward size={18} aria-hidden="true" />
          </button>
          <label className="ml-auto flex items-center gap-2 text-sm text-mist-300">
            {t.speed}
            <select
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              className="rounded-lg border border-white/10 bg-ink-800 px-2 py-1.5 text-mist-100"
            >
              {RATES.map((r) => (
                <option key={r} value={r}>
                  {r}×
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="no-print mt-3 flex items-center gap-2 text-sm text-mist-300">
          <input
            type="checkbox"
            checked={onlyProblems}
            onChange={(e) => {
              stop();
              setPlaying(false);
              setCurrent(0);
              setOnlyProblems(e.target.checked);
            }}
            className="size-4 accent-lime-400"
          />
          {t.onlyProblems}
        </label>
        {!hasVoice && <p className="mt-2 text-xs text-mist-400">{t.noVoice}</p>}

        <ol ref={listRef} className="relative mt-4 max-h-[560px] space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-ink-950/50 p-2" lang={lang}>
          {visible.map((l, i) => {
            const active = i === current;
            return (
              <li key={l.id} data-index={i}>
                <button
                  type="button"
                  onClick={() => {
                    go(i);
                  }}
                  aria-current={active ? "true" : undefined}
                  className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    active ? "bg-white/10" : "hover:bg-white/5"
                  }`}
                >
                  <span className={`mt-1 shrink-0 ${active ? "text-lime-400" : "text-transparent"}`} aria-hidden="true">
                    <ChevronRight size={14} />
                  </span>
                  <span className="min-w-0">
                    <span className={l.problemCode ? "text-critical" : active ? "text-mist-100" : "text-mist-300"}>{l.text}</span>
                    {l.problem && <span className="mt-0.5 block text-xs text-critical/80">↳ {l.problem}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div
        ref={stageRef}
        tabIndex={0}
        role="region"
        aria-label={lang === "es" ? "Página con la frase actual resaltada" : "Page with the current phrase highlighted"}
        className="relative max-h-[680px] overflow-y-auto rounded-xl border border-white/10 bg-white"
      >
        <ScaledCanvas image={image} box={line?.box ?? null} problem={!!line?.problemCode} onScale={setScale} />
      </div>
    </div>
  );
}

function ScaledCanvas({
  image,
  box,
  problem,
  onScale,
}: {
  image: string;
  box: SpeechLine["box"];
  problem: boolean;
  onScale: (s: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const img = el.querySelector("img");
      if (img && img.naturalWidth) onScale(img.clientWidth / img.naturalWidth);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [onScale]);
  return (
    <div ref={ref}>
      <PageCanvas src={image} alt="" onSize={(s) => onScale((ref.current?.clientWidth ?? s.width) / s.width)}>
        {() =>
          box && (
            <rect
              x={box.x - 6}
              y={box.y - 6}
              width={box.width + 12}
              height={box.height + 12}
              rx={8}
              fill={problem ? "rgb(255 107 107 / 0.14)" : "rgb(198 243 107 / 0.16)"}
              stroke={problem ? "#ff6b6b" : "#86b51f"}
              strokeWidth={4}
              className="transition-all duration-200"
            />
          )
        }
      </PageCanvas>
    </div>
  );
}
