import { ArrowLeft, ArrowRight, CircleAlert, CircleCheck, Keyboard, LoaderCircle, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import type { Grade, IndexEntry, IndexResult, IndexStats, IndexSummary, Lang } from "../../../shared/types";
import { api } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { Link } from "../lib/router";
import { ShareButtons } from "../components/ShareButtons";
import { safeHref } from "../lib/safe";

const GRADES: Grade[] = ["A", "B", "C", "D", "F"];
const BAND: Record<Grade, string> = { A: "90–100", B: "75–89", C: "60–74", D: "40–59", F: "0–39" };
/** Mismos colores que la insignia: texto blanco con contraste de 4.5:1 o más. */
const GRADE_BG: Record<Grade, string> = { A: "#1f7a45", B: "#4a7d1e", C: "#8a6100", D: "#b34700", F: "#b42318" };

const TXT = {
  es: {
    title: "Índice público de accesibilidad",
    sub: "Rampa audita conjuntos de sitios con las mismas pruebas reproducibles y publica el ranking. Sin opiniones: cada puntaje enlaza a su informe completo.",
    sites: (n: number) => `${n} sitios`,
    average: "promedio",
    notYet: "Aún sin resultados",
    running: "Auditando ahora",
    open: "Ver ranking",
    back: "Todos los índices",
    updated: (d: string) => `Actualizado el ${d}`,
    progress: (done: number, total: number, current?: string) => `Auditando ${Math.min(done + 1, total)} de ${total}${current ? `: ${current}` : ""}…`,
    empty: "Este índice todavía no tiene resultados. Quien administra el servidor puede generarlo con «npm run index -- <conjunto>».",
    kAudited: "Sitios auditados",
    kFailed: (n: number) => `${n} no se pudieron auditar`,
    kAverage: "Puntaje promedio",
    kMedian: (m: number | null) => `Mediana: ${m ?? "—"}`,
    kKeyboard: "Bloquean a quien usa teclado",
    kKeyboardSub: "no se puede terminar la tarea principal sin mouse",
    kA: "Con calificación A",
    kASub: "90 puntos o más",
    grades: "Calificaciones",
    gradesSub: "Cuántos sitios quedan en cada banda de puntaje.",
    sitesN: (n: number) => (n === 1 ? "1 sitio" : `${n} sitios`),
    common: "Las barreras más comunes",
    commonSub: "En cuántos de los sitios auditados aparece cada una.",
    ofSites: (n: number, total: number) => `${n} de ${total}`,
    ranking: "Ranking",
    rankingLabel: "Ranking de sitios por puntaje de accesibilidad",
    cRank: "Lugar",
    cSite: "Sitio",
    cScore: "Puntaje",
    cGrade: "Calificación",
    cKeyboard: "Solo teclado",
    cTop: "Barrera principal",
    cReport: "Informe",
    kbOk: "Puede",
    kbBlocked: "Bloqueado",
    none: "Ninguna",
    view: "Ver informe",
    failed: "No se pudo auditar",
    method: "Cómo se calcula: el puntaje (0–100) sale solo de pruebas automáticas reproducibles (axe-core, recorrido con teclado, lector de pantalla, zoom al 400 %, espaciado, lectura y tamaño de los botones). Cada barrera resta según su gravedad y cuántos elementos afecta.",
  },
  en: {
    title: "Public accessibility index",
    sub: "Rampa audits sets of sites with the same reproducible tests and publishes the ranking. No opinions: every score links to its full report.",
    sites: (n: number) => `${n} sites`,
    average: "average",
    notYet: "No results yet",
    running: "Auditing now",
    open: "See ranking",
    back: "All indexes",
    updated: (d: string) => `Updated ${d}`,
    progress: (done: number, total: number, current?: string) => `Auditing ${Math.min(done + 1, total)} of ${total}${current ? `: ${current}` : ""}…`,
    empty: "This index has no results yet. The server's admin can generate it with “npm run index -- <set>”.",
    kAudited: "Sites audited",
    kFailed: (n: number) => `${n} couldn't be audited`,
    kAverage: "Average score",
    kMedian: (m: number | null) => `Median: ${m ?? "—"}`,
    kKeyboard: "Block keyboard users",
    kKeyboardSub: "the main task can't be finished without a mouse",
    kA: "Graded A",
    kASub: "90 points or more",
    grades: "Grades",
    gradesSub: "How many sites fall in each score band.",
    sitesN: (n: number) => (n === 1 ? "1 site" : `${n} sites`),
    common: "The most common barriers",
    commonSub: "In how many of the audited sites each one appears.",
    ofSites: (n: number, total: number) => `${n} of ${total}`,
    ranking: "Ranking",
    rankingLabel: "Sites ranked by accessibility score",
    cRank: "Rank",
    cSite: "Site",
    cScore: "Score",
    cGrade: "Grade",
    cKeyboard: "Keyboard only",
    cTop: "Main barrier",
    cReport: "Report",
    kbOk: "Works",
    kbBlocked: "Blocked",
    none: "None",
    view: "See report",
    failed: "Couldn't be audited",
    method: "How it's calculated: the score (0–100) comes only from reproducible automated tests (axe-core, keyboard walk-through, screen reader, 400% zoom, text spacing, reading level and button size). Each barrier subtracts according to its severity and how many elements it affects.",
  },
};

const fmtDate = (iso: string, lang: Lang) => new Intl.DateTimeFormat(lang, { dateStyle: "long", timeStyle: "short" }).format(new Date(iso));

/** Enlace legible para un sitio: los de demostración apuntan a la tienda que sirve el propio Rampa. */
function siteHref(url: string): string | undefined {
  const demo = url.match(/^demo(?::(\/.*))?$/);
  if (demo) return `/demo${demo[1] ?? "/"}`;
  return safeHref(url);
}

function siteLabel(url: string): string {
  if (url.startsWith("demo")) return siteHref(url) ?? url;
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname);
  } catch {
    return url;
  }
}

function GradeBadge({ grade, size = "md" }: { grade: Grade; size?: "md" | "sm" }) {
  return (
    <span
      className={`inline-grid place-items-center rounded-lg font-display font-semibold text-white ${size === "sm" ? "size-7 text-sm" : "size-9 text-base"}`}
      style={{ background: GRADE_BG[grade] }}
    >
      {grade}
    </span>
  );
}

function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-5">
      <p className="text-sm text-mist-300">{label}</p>
      <p className="mt-2 font-display text-4xl font-semibold tracking-tight">{value}</p>
      {sub && <p className="mt-1 text-sm text-mist-400">{sub}</p>}
    </div>
  );
}

function useIndexList() {
  const [data, setData] = useState<IndexSummary[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .indexList()
        .then((d) => alive && setData(d))
        .catch(() => alive && setError(true));
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return { data, error };
}

export function IndexList() {
  const { lang } = useI18n();
  const x = TXT[lang];
  const { data, error } = useIndexList();
  useEffect(() => {
    document.title = `${x.title} · Rampa`;
  }, [x.title]);

  return (
    <div className="mx-auto max-w-7xl px-5 pb-10 sm:px-8">
      <header className="glow relative overflow-hidden rounded-3xl border border-white/10 p-6 sm:p-10">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative max-w-3xl">
          <p className="flex items-center gap-2 text-sm font-semibold text-lime-400">
            <Trophy size={16} aria-hidden="true" /> Rampa
          </p>
          <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{x.title}</h1>
          <p className="mt-4 text-lg text-mist-300">{x.sub}</p>
        </div>
      </header>

      {error && <p className="mt-8 text-critical">Error</p>}
      {!data && !error && (
        <p className="mt-8 flex items-center gap-2 text-mist-300">
          <LoaderCircle className="animate-spin" size={18} aria-hidden="true" /> …
        </p>
      )}
      {data && (
        <ul className="mt-8 grid gap-6 md:grid-cols-2">
          {data.map((s) => (
            <li key={s.set.id} className="card flex flex-col p-6">
              <h2 className="font-display text-2xl font-semibold tracking-tight">{s.set.title[lang]}</h2>
              <p className="mt-2 flex-1 text-mist-300">{s.set.description[lang]}</p>
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-mist-300">
                <span>{x.sites(s.sites)}</span>
                {s.stats?.average != null && (
                  <span>
                    <span className="font-display text-lg font-semibold text-mist-100">{s.stats.average}</span>/100 {x.average}
                  </span>
                )}
                {!s.stats && !s.running && <span>{x.notYet}</span>}
                {s.running && (
                  <span className="flex items-center gap-1.5 text-lime-300">
                    <LoaderCircle className="animate-spin" size={14} aria-hidden="true" /> {x.running}
                  </span>
                )}
              </div>
              <Link
                href={`/indice/${s.set.id}`}
                className="mt-5 inline-flex w-fit items-center gap-2 rounded-xl bg-lime-400 px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-lime-300"
              >
                {x.open}
                <span className="sr-only">: {s.set.title[lang]}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Barras horizontales A→F (orden natural), un solo tono; el número va en la punta. */
function GradeBars({ stats, x }: { stats: IndexStats; x: (typeof TXT)["es"] }) {
  const max = Math.max(1, ...GRADES.map((g) => stats.grades[g]));
  const total = Math.max(1, stats.audited);
  return (
    <ul className="space-y-3">
      {GRADES.map((g) => {
        const n = stats.grades[g];
        const pct = Math.round((n / total) * 100);
        return (
          <li key={g} className="group relative grid grid-cols-[6.25rem_1fr] items-center gap-3">
            <span className="flex items-center gap-2 whitespace-nowrap text-sm text-mist-300">
              <GradeBadge grade={g} size="sm" />
              <span className="tabular-nums text-xs text-mist-400">{BAND[g]}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="relative block h-6 flex-1" aria-hidden="true">
                <span className="absolute inset-y-0 left-0 rounded-r-[4px] bg-lime-400 transition-[width]" style={{ width: n ? `max(4px, ${(n / max) * 100}%)` : 0 }} />
              </span>
              <span className="w-16 text-right text-sm tabular-nums text-mist-100">
                {x.sitesN(n)}
                <span className="sr-only"> ({pct} %)</span>
              </span>
            </span>
            <span
              role="presentation"
              className="pointer-events-none absolute -top-8 left-28 z-10 hidden rounded-lg border border-white/10 bg-ink-800 px-2.5 py-1 text-xs text-mist-100 shadow-lg group-hover:block"
            >
              {g} · {x.sitesN(n)} · {pct} %
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Lista de medidores: nombre, barra contra el total de sitios y cifra. */
function CommonBarriers({ stats, x }: { stats: IndexStats; x: (typeof TXT)["es"] }) {
  const total = Math.max(1, stats.audited);
  if (!stats.common.length) return <p className="text-mist-300">{x.none}</p>;
  return (
    <ul className="space-y-4">
      {stats.common.map((c) => (
        <li key={c.id}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-mist-100">{c.title}</span>
            <span className="shrink-0 tabular-nums text-mist-300">{x.ofSites(c.sites, stats.audited)}</span>
          </div>
          <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-lime-400/15" aria-hidden="true">
            <span className="block h-full rounded-full bg-lime-400" style={{ width: `${(c.sites / total) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Posición de cada sitio (los empates comparten lugar: 1, 2, 2, 4…). */
function rankPositions(ranked: IndexEntry[]): number[] {
  const positions: number[] = [];
  let rank = 0;
  let prevScore: number | undefined;
  ranked.forEach((e, i) => {
    if (e.ok && e.score !== prevScore) {
      rank = i + 1;
      prevScore = e.score;
    }
    positions.push(rank);
  });
  return positions;
}

function RankingTable({ entries, x }: { entries: IndexEntry[]; x: (typeof TXT)["es"] }) {
  const ranked = [...entries].sort((a, b) => (b.ok ? (b.score ?? -1) : -2) - (a.ok ? (a.score ?? -1) : -2) || a.name.localeCompare(b.name));
  const positions = rankPositions(ranked);
  return (
    <div role="region" aria-label={x.rankingLabel} tabIndex={0} className="card overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <caption className="sr-only">{x.rankingLabel}</caption>
        <thead className="border-b border-white/10 text-xs uppercase tracking-wide text-mist-400">
          <tr>
            <th scope="col" className="px-4 py-3 font-semibold">{x.cRank}</th>
            <th scope="col" className="px-4 py-3 font-semibold">{x.cSite}</th>
            <th scope="col" className="px-4 py-3 font-semibold">{x.cScore}</th>
            <th scope="col" className="px-4 py-3 font-semibold">{x.cGrade}</th>
            <th scope="col" className="px-4 py-3 font-semibold">{x.cKeyboard}</th>
            <th scope="col" className="px-4 py-3 font-semibold">{x.cTop}</th>
            <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">{x.cReport}</span></th>
          </tr>
        </thead>
        <tbody>
          {ranked.map((e, i) => {
            const top = e.barriers?.[0];
            return (
              <tr key={e.url} className="border-b border-white/5 last:border-0">
                <td className="px-4 py-3 tabular-nums text-mist-300">{e.ok ? positions[i] : "—"}</td>
                <th scope="row" className="px-4 py-3 font-normal">
                  <span className="block font-semibold text-mist-100">{e.name}</span>
                  <a href={siteHref(e.url)} className="text-xs text-mist-400 underline-offset-2 hover:text-mist-200 hover:underline" target="_blank" rel="noreferrer">
                    {siteLabel(e.url)}
                  </a>
                </th>
                <td className="px-4 py-3">
                  {e.ok && e.score !== undefined ? (
                    <span className="flex items-center gap-3">
                      <span className="w-8 text-right font-display text-lg font-semibold tabular-nums">{e.score}</span>
                      <span className="block h-2 w-28 overflow-hidden rounded-full bg-lime-400/15" aria-hidden="true">
                        <span className="block h-full rounded-full bg-lime-400" style={{ width: `${e.score}%` }} />
                      </span>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 text-mist-400">
                      <CircleAlert size={15} aria-hidden="true" /> {x.failed}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">{e.grade ? <GradeBadge grade={e.grade} size="sm" /> : "—"}</td>
                <td className="px-4 py-3">
                  {e.keyboardOutcome === "success" && (
                    <span className="flex items-center gap-1.5 text-ok">
                      <CircleCheck size={15} aria-hidden="true" /> {x.kbOk}
                    </span>
                  )}
                  {e.keyboardOutcome === "blocked" && (
                    <span className="flex items-center gap-1.5 text-critical">
                      <Keyboard size={15} aria-hidden="true" /> {x.kbBlocked}
                    </span>
                  )}
                  {!e.keyboardOutcome && <span className="text-mist-400">—</span>}
                </td>
                <td className="max-w-64 px-4 py-3 text-mist-300">{e.ok ? (top?.title ?? x.none) : <span className="text-mist-400">{e.error}</span>}</td>
                <td className="px-4 py-3 text-right">
                  {e.reportId && (
                    <Link href={`/a/${e.reportId}`} className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-lime-300 hover:bg-white/5">
                      {x.view}
                      <span className="sr-only">: {e.name}</span> <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function IndexSetPage({ id }: { id: string }) {
  const { lang } = useI18n();
  const x = TXT[lang];
  const [data, setData] = useState<IndexResult | null>(null);
  const [error, setError] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () =>
      api
        .index(id)
        .then((d) => {
          if (!alive) return;
          setData(d);
          if (d.running) timer = setTimeout(() => void load(), 3000);
        })
        .catch((e: { status?: number }) => alive && setError(e.status ?? 500));
    void load();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [id]);

  useEffect(() => {
    if (data) document.title = `${data.set.title[lang]} · ${x.title} · Rampa`;
  }, [data, lang, x.title]);

  const stats = data?.stats;
  return (
    <div className="mx-auto max-w-7xl px-5 pb-10 sm:px-8">
      <Link href="/indice" className="inline-flex items-center gap-2 rounded-lg py-2 text-sm text-mist-300 hover:text-mist-100">
        <ArrowLeft size={16} aria-hidden="true" /> {x.back}
      </Link>
      {error && <p className="mt-6 text-critical">{error === 404 ? "404" : "Error"}</p>}
      {!data && !error && (
        <p className="mt-6 flex items-center gap-2 text-mist-300">
          <LoaderCircle className="animate-spin" size={18} aria-hidden="true" /> …
        </p>
      )}
      {data && (
        <>
          <header className="mt-4 max-w-3xl">
            <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">{data.set.title[lang]}</h1>
            <p className="mt-4 text-lg text-mist-300">{data.set.description[lang]}</p>
            <p className="mt-3 text-sm text-mist-400">
              {data.updatedAt && x.updated(fmtDate(data.updatedAt, lang))}
              {data.set.note && <> · {data.set.note[lang]}</>}
            </p>
            {stats && stats.average != null && (
              <div className="mt-4">
                <ShareButtons
                  url={`${window.location.origin}/indice/${data.set.id}`}
                  title={data.set.title[lang]}
                  text={
                    lang === "es"
                      ? `${data.set.title[lang]}: promedio de ${stats.average}/100 en accesibilidad en ${stats.audited} sitios, según Rampa.`
                      : `${data.set.title[lang]}: an average accessibility score of ${stats.average}/100 across ${stats.audited} sites, according to Rampa.`
                  }
                />
              </div>
            )}
          </header>

          <div aria-live="polite">
            {data.running && (
              <p className="mt-6 flex items-center gap-2 rounded-xl border border-lime-400/30 bg-lime-400/10 px-4 py-3 text-sm text-lime-200">
                <LoaderCircle className="animate-spin" size={16} aria-hidden="true" />
                {x.progress(data.running.done, data.running.total, data.running.current)}
              </p>
            )}
          </div>

          {!stats || data.entries.length === 0 ? (
            <p className="card mt-8 p-6 text-mist-300">{x.empty}</p>
          ) : (
            <>
              <section aria-label={x.kAudited} className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <StatTile label={x.kAudited} value={String(stats.audited)} sub={stats.failed ? x.kFailed(stats.failed) : undefined} />
                <StatTile label={x.kAverage} value={stats.average != null ? `${stats.average}` : "—"} sub={x.kMedian(stats.median)} />
                <StatTile label={x.kKeyboard} value={x.ofSites(stats.keyboardBlocked, stats.audited)} sub={x.kKeyboardSub} />
                <StatTile label={x.kA} value={x.ofSites(stats.grades.A, stats.audited)} sub={x.kASub} />
              </section>

              <div className="mt-6 grid gap-6 lg:grid-cols-2 lg:items-start">
                <section aria-labelledby="grades-title" className="card p-6">
                  <h2 id="grades-title" className="font-display text-xl font-semibold">{x.grades}</h2>
                  <p className="mb-5 mt-1 text-sm text-mist-300">{x.gradesSub}</p>
                  <GradeBars stats={stats} x={x} />
                </section>
                <section aria-labelledby="common-title" className="card p-6">
                  <h2 id="common-title" className="font-display text-xl font-semibold">{x.common}</h2>
                  <p className="mb-5 mt-1 text-sm text-mist-300">{x.commonSub}</p>
                  <CommonBarriers stats={stats} x={x} />
                </section>
              </div>

              <section aria-labelledby="ranking-title" className="mt-10">
                <h2 id="ranking-title" className="mb-4 font-display text-2xl font-semibold tracking-tight">{x.ranking}</h2>
                <RankingTable entries={data.entries} x={x} />
                <p className="mt-4 max-w-4xl text-sm text-mist-400">{x.method}</p>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
