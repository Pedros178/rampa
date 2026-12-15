import { useEffect, useState } from "react";
import type { Score } from "../../../shared/types";
import { scoreColor } from "../lib/visual";

export function ScoreRing({ score, label, size = 150, delay = 0 }: { score: Score; label: string; size?: number; delay?: number }) {
  // Con «reducir movimiento», el número aparece directo, sin animación.
  const [reduce] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [animated, setShown] = useState(0);
  const shown = reduce ? score.value : animated;
  useEffect(() => {
    if (reduce) return;
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / 1100));
      setShown(Math.round(score.value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [score.value, delay, reduce]);

  const stroke = 11;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = scoreColor(score.value);

  return (
    <figure className="flex flex-col items-center gap-2">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90 overflow-visible">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - shown / 100)}
            style={{ filter: `drop-shadow(0 0 10px ${color})` }}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <span className="font-display text-5xl font-semibold tabular-nums" style={{ fontSize: size * 0.3 }}>
              {shown}
            </span>
            <span className="block text-sm font-semibold" style={{ color }}>
              {score.grade}
            </span>
          </div>
        </div>
      </div>
      <figcaption className="text-sm text-mist-300">
        <span className="sr-only">
          {score.value} / 100, {score.grade}.{" "}
        </span>
        {label}
      </figcaption>
    </figure>
  );
}
