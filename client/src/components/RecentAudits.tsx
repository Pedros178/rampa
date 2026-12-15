import { ChevronRight, History, Trash2 } from "lucide-react";
import { useState } from "react";
import { forgetAll, loadHistory, type HistoryEntry } from "../lib/history";
import { useI18n } from "../lib/i18n";
import { Link } from "../lib/router";
import { scoreColor } from "../lib/visual";

function label(e: HistoryEntry): string {
  try {
    const u = new URL(e.url);
    return e.title || u.host.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname);
  } catch {
    return e.title || e.url;
  }
}

/** Los últimos informes abiertos en este navegador (guardados solo en localStorage). */
export function RecentAudits() {
  const { t, lang, fmt } = useI18n();
  const [entries, setEntries] = useState(() => loadHistory().slice(0, 6));
  if (!entries.length) return null;
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });

  return (
    <section className="mx-auto mb-16 max-w-4xl px-5 sm:px-8" aria-labelledby="recent-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="recent-title" className="flex items-center gap-2 font-display text-xl font-semibold">
            <History size={20} className="text-lime-400" aria-hidden="true" />
            {t.recentTitle}
          </h2>
          <p className="mt-1 text-sm text-mist-300">{t.recentSub}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            forgetAll();
            setEntries([]);
          }}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-mist-300 underline decoration-white/20 underline-offset-4 hover:text-mist-100"
        >
          <Trash2 size={15} aria-hidden="true" />
          {t.recentClear}
        </button>
      </div>
      <ul className="mt-4 divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10 bg-ink-850/60">
        {entries.map((e) => (
          <li key={e.id}>
            <Link href={`/a/${e.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-white/5">
              <span
                className="grid size-11 shrink-0 place-items-center rounded-xl font-display text-lg font-semibold tabular-nums text-ink-950"
                style={{ background: scoreColor(e.score) }}
              >
                {e.score}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{label(e)}</span>
                <span className="block text-xs text-mist-300">
                  {date.format(new Date(e.createdAt))} · {e.grade}
                  {e.scoreAfter > e.score && ` · ${fmt(t.recentAfter, { n: e.scoreAfter })}`}
                </span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-mist-400" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
