import { CircleAlert, CircleCheck, Lock, X as XIcon } from "lucide-react";
import { useState } from "react";
import { roleName } from "../../../shared/roles";
import type { KeyboardResult } from "../../../shared/types";
import { useI18n } from "../lib/i18n";
import { PageCanvas } from "./PageCanvas";

const OK = "#c6f36b";
const BAD = "#ff6b6b";

export function KeyboardMap({ keyboard, image }: { keyboard: KeyboardResult; image: string }) {
  const { t, fmt, lang } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  const steps = keyboard.steps.filter((s) => s.box && s.box.width > 0 && s.box.height > 0);
  const centers = steps.map((s) => ({ x: s.box!.x + s.box!.width / 2, y: s.box!.y + s.box!.height / 2 }));
  const invisible = keyboard.steps.filter((s) => !s.visibleIndicator).length;

  return (
    <div>
      <ul className="flex flex-wrap gap-2 text-sm">
        <li className="rounded-full border border-white/10 px-3 py-1 text-mist-200">{fmt(t.stops, { n: keyboard.steps.length })}</li>
        <li className={`rounded-full px-3 py-1 ${invisible ? "bg-critical/15 text-critical" : "bg-ok/15 text-ok"}`}>{fmt(t.invisibleStops, { n: invisible })}</li>
        <li className={`rounded-full px-3 py-1 ${keyboard.unreachable.length ? "bg-serious/15 text-serious" : "bg-ok/15 text-ok"}`}>
          {fmt(t.unreachable, { n: keyboard.unreachable.length })}
        </li>
        {keyboard.trapped && (
          <li className="flex items-center gap-1.5 rounded-full bg-critical/15 px-3 py-1 text-critical">
            <Lock size={14} aria-hidden="true" />
            {t.trapped}
          </li>
        )}
        {!keyboard.skipLink && (
          <li className="rounded-full bg-moderate/15 px-3 py-1 text-moderate">{lang === "es" ? "Sin enlace para saltar al contenido" : "No skip link"}</li>
        )}
      </ul>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div
          tabIndex={0}
          role="region"
          aria-label={lang === "es" ? "Mapa del recorrido con teclado" : "Keyboard path map"}
          className="max-h-[720px] overflow-y-auto rounded-xl border border-white/10 bg-white"
        >
          <PageCanvas src={image} alt={lang === "es" ? "Página con el recorrido del teclado dibujado encima" : "Page with the keyboard path drawn on top"}>
            {(size) => {
              // Los marcadores se dibujan en px de página: se agrandan para que se lean al reducir la captura.
              const k = Math.max(1, size.width / 700);
              return (
              <g>
                {centers.length > 1 && (
                  <polyline
                    points={centers.map((c) => `${c.x},${c.y}`).join(" ")}
                    fill="none"
                    stroke="#7c5cff"
                    strokeWidth={2.5 * k}
                    strokeDasharray={`${6 * k} ${6 * k}`}
                    strokeLinejoin="round"
                    opacity={0.75}
                  />
                )}
                {steps.map((s, i) => {
                  const b = s.box!;
                  const color = s.visibleIndicator ? OK : BAD;
                  const active = hover === s.index;
                  return (
                    <g key={s.index} opacity={hover === null || active ? 1 : 0.35}>
                      <rect x={b.x - 3} y={b.y - 3} width={b.width + 6} height={b.height + 6} rx={5} fill="none" stroke={color} strokeWidth={(active ? 4 : 2.5) * k} />
                      <circle cx={centers[i].x} cy={b.y - 3} r={12 * k} fill={color} stroke="#0b0d12" strokeWidth={2 * k} />
                      <text x={centers[i].x} y={b.y - 3} dy="0.35em" textAnchor="middle" fontSize={12 * k} fontWeight={700} fill="#0b0d12" fontFamily="Inter, sans-serif">
                        {s.index}
                      </text>
                    </g>
                  );
                })}
                {keyboard.unreachable.map((u, i) =>
                  u.box ? (
                    <g key={`u${i}`}>
                      <rect x={u.box.x - 3} y={u.box.y - 3} width={u.box.width + 6} height={u.box.height + 6} rx={5} fill="rgb(255 169 77 / 0.18)" stroke="#ffa94d" strokeWidth={3 * k} strokeDasharray={`${5 * k} ${4 * k}`} />
                      <g transform={`translate(${u.box.x + u.box.width - 2}, ${u.box.y - 2})`}>
                        <circle r={11 * k} fill="#ffa94d" stroke="#0b0d12" strokeWidth={2 * k} />
                        <path d={`M${-4.5 * k},${-4.5 * k} L${4.5 * k},${4.5 * k} M${4.5 * k},${-4.5 * k} L${-4.5 * k},${4.5 * k}`} stroke="#0b0d12" strokeWidth={2.6 * k} strokeLinecap="round" />
                      </g>
                    </g>
                  ) : null,
                )}
              </g>
              );
            }}
          </PageCanvas>
        </div>

        <div className="min-w-0">
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-mist-300">
            <li className="flex items-center gap-1.5">
              <span className="size-3 rounded-full" style={{ background: OK }} aria-hidden="true" />
              {t.legendStop}
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-3 rounded-full" style={{ background: BAD }} aria-hidden="true" />
              {t.legendInvisible}
            </li>
            <li className="flex items-center gap-1.5">
              <span className="grid size-3 place-items-center rounded-full bg-serious text-ink-950" aria-hidden="true">
                <XIcon size={9} strokeWidth={4} />
              </span>
              {t.legendUnreachable}
            </li>
          </ul>
          {/* Contenedor con scroll: enfocable para que el teclado también pueda desplazarlo (WCAG 2.1.1). */}
          <div role="region" tabIndex={0} aria-label={fmt(t.stops, { n: keyboard.steps.length })} className="mt-4 max-h-[460px] overflow-y-auto pr-1">
          {/* El resaltado al pasar el ratón es solo visual: la misma información está en el texto de cada paso. */}
          {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
          <ol className="space-y-1 text-sm" onMouseLeave={() => setHover(null)}>
            {keyboard.steps.map((s) => (
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
              <li
                key={s.index}
                onMouseEnter={() => setHover(s.index)}
                className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-white/5"
              >
                <span
                  className="grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-ink-950"
                  style={{ background: s.visibleIndicator ? OK : BAD }}
                  aria-hidden="true"
                >
                  {s.index}
                </span>
                <span className="min-w-0">
                  <span className="text-mist-100">{s.name || <em className="text-mist-400">{lang === "es" ? "(sin nombre)" : "(no name)"}</em>}</span>
                  <span className="text-mist-400"> · {roleName(lang, s.role).toLowerCase()}</span>
                  <span className="sr-only">
                    {" "}
                    · {s.visibleIndicator ? t.legendStop : t.legendInvisible}
                  </span>
                </span>
                {s.visibleIndicator ? (
                  <CircleCheck size={15} className="ml-auto mt-0.5 shrink-0 text-ok" aria-hidden="true" />
                ) : (
                  <CircleAlert size={15} className="ml-auto mt-0.5 shrink-0 text-critical" aria-hidden="true" />
                )}
              </li>
            ))}
          </ol>
          </div>
          {keyboard.unreachable.length > 0 && (
            <div className="mt-4">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-mist-400">{t.legendUnreachable}</h4>
              <ul className="mt-2 space-y-1 text-sm">
                {keyboard.unreachable.map((u, i) => (
                  <li key={i} className="flex items-center gap-2 text-mist-200">
                    <XIcon size={14} className="shrink-0 text-serious" aria-hidden="true" />
                    <span className="truncate">{u.text || u.selector}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
