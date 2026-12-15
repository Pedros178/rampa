import { ArrowLeftRight } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../lib/i18n";

export function BeforeAfter({ before, after }: { before: string; after: string }) {
  const { t, lang } = useI18n();
  const [pos, setPos] = useState(50);

  return (
    <div>
      <div className="no-print flex items-center gap-4">
        <span className="text-sm font-semibold text-critical">{t.before}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label={t.compareLabel}
          aria-valuetext={`${pos}% ${t.after}`}
          className="h-2 flex-1 cursor-ew-resize accent-lime-400"
        />
        <span className="text-sm font-semibold text-ok">{t.after}</span>
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label={t.compareTitle}
        className="relative mt-4 max-h-[760px] overflow-y-auto rounded-xl border border-white/10 bg-white"
      >
        <div className="relative">
          <img src={before} alt={lang === "es" ? "La página antes de las correcciones" : "The page before the fixes"} className="block w-full" />
          <img
            src={after}
            alt={lang === "es" ? "La página con las correcciones aplicadas" : "The page with the fixes applied"}
            className="absolute left-0 top-0 block w-full"
            style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
          />
          <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-lime-400 shadow-[0_0_14px_rgba(198,243,107,.8)]" style={{ left: `${pos}%` }} aria-hidden="true">
            <span className="sticky top-1/2 -ml-4 grid size-9 place-items-center rounded-full bg-lime-400 text-ink-950 shadow-lg">
              <ArrowLeftRight size={18} />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
