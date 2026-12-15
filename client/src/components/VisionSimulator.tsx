import { useState } from "react";
import type { VisionMode, VisionShot } from "../../../shared/types";
import { useI18n } from "../lib/i18n";

export function VisionSimulator({ shots }: { shots: VisionShot[] }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<VisionMode>(shots.find((s) => s.mode === "blurredVision")?.mode ?? shots[0]?.mode ?? "normal");
  const shot = shots.find((s) => s.mode === mode) ?? shots[0];
  if (!shot) return null;
  const [name, description] = t.vision[shot.mode];

  return (
    <div>
      <div role="group" aria-label={t.visionTitle} className="no-print flex flex-wrap gap-2">
        {shots.map((s) => (
          <button
            key={s.mode}
            type="button"
            aria-pressed={s.mode === mode}
            onClick={() => setMode(s.mode)}
            className={`rounded-xl border px-3.5 py-2 text-sm transition-colors ${
              s.mode === mode ? "border-lime-400 bg-lime-400 font-semibold text-ink-950" : "border-white/10 text-mist-200 hover:bg-white/5"
            }`}
          >
            {t.vision[s.mode][0]}
          </button>
        ))}
      </div>
      <p className="mt-4 max-w-3xl text-mist-200" aria-live="polite">
        <strong className="text-mist-100">{name}.</strong> {description}
      </p>
      <div className="mt-4 overflow-hidden rounded-xl border border-white/10">
        <img src={shot.image} alt={`${name}: ${description}`} className="block w-full" />
      </div>
    </div>
  );
}
