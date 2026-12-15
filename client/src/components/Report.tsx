import { ArrowRight, Award, Bot, Check, CircleCheck, CircleX, Download, ExternalLink, History, Info, Link2, LoaderCircle, Printer, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { IMPACTS, PERSONAS, type AuditReport, type Persona } from "../../../shared/types";
import { api, ApiError } from "../lib/api";
import { forgetReport, keepOwnerToken, ownerToken, previousAudit, reauditTarget, remember } from "../lib/history";
import { impactLabel, personaLabel, useI18n } from "../lib/i18n";
import { Link, navigate } from "../lib/router";
import { safeHref } from "../lib/safe";
import { fmtNumber, impactColor, personaIcon } from "../lib/visual";
import { ActionPlan } from "./ActionPlan";
import { AdaptPanel } from "./AdaptPanel";
import { BeforeAfter } from "./BeforeAfter";
import { FixInCode } from "./FixInCode";
import { IssueCard } from "./IssueCard";
import { KeyboardMap } from "./KeyboardMap";
import { ScoreRing } from "./ScoreRing";
import { ScreenReaderPlayer } from "./ScreenReaderPlayer";
import { ShareButtons } from "./ShareButtons";
import { Vivelo } from "./Vivelo";
import { VisionSimulator } from "./VisionSimulator";

type SectionId = "vivelo" | "journey" | "plan" | "issues" | "listen" | "keyboard" | "vision" | "adapt" | "compare" | "code" | "tech";

function siteOf(url: string): string {
  try {
    const u = new URL(url);
    return u.host.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname);
  } catch {
    return url;
  }
}

function Section({ id, title, sub, children }: { id: SectionId; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <h2 id={`${id}-title`} className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
        {title}
      </h2>
      {sub && <p className="mt-2 max-w-3xl text-mist-300">{sub}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

export function Report({ report }: { report: AuditReport }) {
  const { t, lang, fmt } = useI18n();
  const [filter, setFilter] = useState<Persona | "all">("all");
  const [copied, setCopied] = useState(false);
  const [badgeCopied, setBadgeCopied] = useState(false);
  // El historial vive solo en este navegador: se guarda este informe y se busca el anterior de la misma página.
  const [previous] = useState(() => previousAudit(report, remember(report)));
  const [reauditing, setReauditing] = useState(false);
  const [reauditError, setReauditError] = useState<string | null>(null);
  const target = reauditTarget(report.url, window.location.origin);
  const reaudit = async () => {
    if (!target) return;
    setReauditing(true);
    setReauditError(null);
    try {
      const res = await api.create({ url: target, lang, useAI: report.mode === "ai" });
      if (res.notice) sessionStorage.setItem(`rampa.notice.${res.id}`, res.notice);
      keepOwnerToken(res.id, res.deleteToken);
      navigate(`/a/${res.id}`);
    } catch (err) {
      setReauditError(err instanceof Error ? err.message : String(err));
      setReauditing(false);
    }
  };
  const delta = previous ? report.scoreBefore.value - previous.score : 0;
  // Solo el navegador que creó la auditoría tiene la llave para borrarla.
  const [deleteToken] = useState(() => ownerToken(report.id));
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const removeReport = async () => {
    if (!deleteToken || !window.confirm(t.deleteConfirm)) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.remove(report.id, deleteToken);
      forgetReport(report.id);
      navigate("/");
    } catch (err) {
      // Si ya no existe, también se olvida aquí.
      if (err instanceof ApiError && err.status === 404) {
        forgetReport(report.id);
        navigate("/");
        return;
      }
      setDeleteError(t.deleteFailed);
      setDeleting(false);
    }
  };

  const personasPresent = useMemo(() => PERSONAS.filter((p) => report.issues.some((i) => i.personas.includes(p))), [report.issues]);
  const issues = filter === "all" ? report.issues : report.issues.filter((i) => i.personas.includes(filter));
  const sections: SectionId[] = [
    ...(report.experience ? (["vivelo"] as const) : []),
    ...(report.journey ? (["journey"] as const) : []),
    "plan",
    "issues",
    "listen",
    "keyboard",
    "vision",
    ...(report.adapt ? (["adapt"] as const) : []),
    "compare",
    ...(report.issues.length ? (["code"] as const) : []),
    "tech",
  ];
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "long", timeStyle: "short" }).format(new Date(report.createdAt));
  const resolved = report.issues.filter((i) => i.resolvedAfter === true).length;

  return (
    <div className="mx-auto max-w-7xl px-5 pb-10 sm:px-8">
      {/* Encabezado */}
      <header className="glow relative overflow-hidden rounded-3xl border border-white/10 p-6 sm:p-10">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative grid gap-10 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-sm text-mist-300">
              <span>{t.reportFor}</span>
              <span aria-hidden="true">·</span>
              <span>{date}</span>
              <span
                className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  report.mode === "ai" ? "bg-violet-400/20 text-violet-200" : "bg-white/10 text-mist-200"
                }`}
              >
                {report.mode === "ai" && <Bot size={13} aria-hidden="true" />}
                {report.mode === "ai" ? t.modeAI : t.modeRules}
              </span>
            </p>
            <h1 className="mt-3 break-words font-display text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">{report.title || report.url}</h1>
            {report.title && (
            <a
              href={safeHref(report.url)}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex max-w-full items-center gap-1.5 truncate rounded text-mist-300 underline decoration-white/20 underline-offset-4 hover:text-mist-100"
            >
              <span className="truncate">{report.url}</span>
              <ExternalLink size={14} aria-hidden="true" className="shrink-0" />
            </a>
            )}
            <p className="mt-6 max-w-3xl text-lg leading-relaxed text-mist-100">{report.summary}</p>
            {report.aiNote && (
              <p className="mt-4 flex max-w-3xl items-start gap-2 rounded-xl border border-moderate/30 bg-moderate/10 px-4 py-3 text-sm text-yellow-100">
                <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                {fmt(t.aiFallback, { note: report.aiNote })}
              </p>
            )}
            {previous && (
              <p className="mt-4 flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm">
                <History size={16} className="shrink-0 text-mist-300" aria-hidden="true" />
                <span className="text-mist-200">
                  {t.progressPrev} ·{" "}
                  {fmt(t.progressText, {
                    date: new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(new Date(previous.createdAt)),
                    before: previous.score,
                    now: report.scoreBefore.value,
                  })}
                </span>
                <strong className={delta > 0 ? "text-ok" : delta < 0 ? "text-red-300" : "text-mist-200"}>
                  {delta > 0 ? fmt(t.progressUp, { n: delta }) : delta < 0 ? fmt(t.progressDown, { n: -delta }) : t.progressSame}
                </strong>
                <Link href={`/a/${previous.id}`} className="text-lime-300 underline underline-offset-4 hover:text-lime-200">
                  {t.progressSee}
                </Link>
              </p>
            )}
            <div className="no-print mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(window.location.href).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  });
                }}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm hover:bg-white/10"
              >
                {copied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
                <span aria-live="polite">{copied ? t.copied : t.copyLink}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const origin = window.location.origin;
                  const alt = `${lang === "es" ? "Accesibilidad" : "Accessibility"}: ${report.scoreBefore.value}/100`;
                  const md = `[![${alt}](${origin}/api/reports/${report.id}/badge.svg)](${origin}/a/${report.id})`;
                  void navigator.clipboard?.writeText(md).then(() => {
                    setBadgeCopied(true);
                    setTimeout(() => setBadgeCopied(false), 1800);
                  });
                }}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm hover:bg-white/10"
              >
                {badgeCopied ? <Check size={16} aria-hidden="true" /> : <Award size={16} aria-hidden="true" />}
                <span aria-live="polite">{badgeCopied ? t.copied : t.copyBadge}</span>
              </button>
              <a
                href={`/api/reports/${report.id}`}
                download={`rampa-${report.id}.json`}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm hover:bg-white/10"
              >
                <Download size={16} aria-hidden="true" />
                {t.downloadJson}
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm hover:bg-white/10"
              >
                <Printer size={16} aria-hidden="true" />
                {t.print}
              </button>
              {target && (
                <button
                  type="button"
                  onClick={() => void reaudit()}
                  disabled={reauditing}
                  className="flex items-center gap-2 rounded-xl border border-lime-400/40 bg-lime-400/10 px-4 py-2.5 text-sm font-semibold text-lime-200 hover:bg-lime-400/20 disabled:opacity-70"
                >
                  {reauditing ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />}
                  {reauditing ? t.reauditing : t.reaudit}
                </button>
              )}
              <Link href="/" className="flex items-center gap-2 rounded-xl bg-lime-400 px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-lime-300">
                <RotateCcw size={16} aria-hidden="true" />
                {t.newAudit}
              </Link>
            </div>
            <div className="mt-4">
              <ShareButtons
                url={`${window.location.origin}/a/${report.id}`}
                title={report.title || report.url}
                text={
                  lang === "es"
                    ? `${siteOf(report.url)}: ${report.scoreBefore.value}/100 en accesibilidad, según Rampa. ¿Todo el mundo puede usar tu sitio?`
                    : `${siteOf(report.url)}: ${report.scoreBefore.value}/100 for accessibility, according to Rampa. Can everyone use your site?`
                }
              />
            </div>
            {reauditError && (
              <p role="alert" className="no-print mt-3 max-w-3xl rounded-xl border border-critical/40 bg-critical/10 px-4 py-2.5 text-sm text-red-200">
                {reauditError}
              </p>
            )}
          </div>

          <div className="flex flex-col items-center gap-4">
            <div className="flex items-center gap-3 sm:gap-5">
              <ScoreRing score={report.scoreBefore} label={t.scoreBefore} />
              <ArrowRight size={26} className="text-mist-400" aria-hidden="true" />
              <ScoreRing score={report.scoreAfter} label={t.scoreAfter} delay={500} />
            </div>
            <ul className="flex flex-wrap justify-center gap-2 text-xs" aria-label={fmt(t.issuesCount, { n: report.issues.length })}>
              {IMPACTS.map((imp) => (
                <li key={imp} className="flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-mist-200">
                  <span className="size-2 rounded-full" style={{ background: impactColor[imp] }} aria-hidden="true" />
                  <span className="tabular-nums">{report.issues.filter((i) => i.impact === imp).length}</span> {impactLabel[lang][imp]}
                </li>
              ))}
            </ul>
            <p className="max-w-xs text-center text-xs text-mist-400">{t.scoreHelp}</p>
          </div>
        </div>
      </header>

      {/* Navegación por secciones */}
      <nav aria-label={t.reportFor} className="no-print sticky top-0 z-20 -mx-5 mt-6 overflow-x-auto border-b border-white/10 bg-ink-900/85 px-5 backdrop-blur sm:-mx-8 sm:px-8">
        <ul className="flex gap-1 py-2 text-sm">
          {sections.map((s) => (
            <li key={s}>
              <a href={`#${s}`} className="block whitespace-nowrap rounded-lg px-3 py-2 text-mist-300 hover:bg-white/5 hover:text-mist-100">
                {t.sections[s]}
                {s === "issues" && <span className="ml-1.5 rounded-full bg-white/10 px-1.5 text-xs tabular-nums">{report.issues.length}</span>}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-12 space-y-20">
        {report.experience && (
          <Section id="vivelo" title={t.viveloTitle} sub={t.viveloSub}>
            <Vivelo experience={report.experience} lang={report.lang} />
          </Section>
        )}

        {report.journey && (
          <Section id="journey" title={t.journeyTitle}>
            <div className="card p-6">
              <p className="flex flex-wrap items-center gap-3">
                <span className="text-lg text-mist-100">“{report.journey.goal}”</span>
                <span
                  className={`rounded-full px-3 py-1 text-sm font-semibold ${
                    report.journey.outcome === "success"
                      ? "bg-ok/15 text-ok"
                      : report.journey.outcome === "partial"
                        ? "bg-moderate/15 text-moderate"
                        : "bg-critical/15 text-critical"
                  }`}
                >
                  {t.outcome[report.journey.outcome]}
                </span>
              </p>
              <ol className="relative mt-6 space-y-5 border-l border-white/10 pl-6">
                {report.journey.steps.map((s, i) => (
                  <li key={i} className="relative">
                    <span
                      className={`absolute -left-[37px] grid size-6 place-items-center rounded-full ${s.ok ? "bg-ok text-ink-950" : "bg-critical text-ink-950"}`}
                      aria-hidden="true"
                    >
                      {s.ok ? <Check size={14} strokeWidth={3} /> : <CircleX size={14} strokeWidth={3} />}
                    </span>
                    <p className="font-medium text-mist-100">
                      <span className="sr-only">{s.ok ? "✓ " : "✗ "}</span>
                      {s.action}
                    </p>
                    <p className="mt-0.5 text-mist-300">{s.observation}</p>
                  </li>
                ))}
              </ol>
            </div>
          </Section>
        )}

        <Section id="plan" title={t.planTitle} sub={t.planSub}>
          <ActionPlan report={report} />
        </Section>

        <Section id="issues" title={t.issuesTitle}>
          {personasPresent.length > 1 && (
            <div role="group" aria-label={t.filterLabel} className="no-print mb-6 flex flex-wrap gap-2">
              {(["all", ...personasPresent] as const).map((p) => {
                const Icon = p === "all" ? null : personaIcon[p];
                const count = p === "all" ? report.issues.length : report.issues.filter((i) => i.personas.includes(p)).length;
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={filter === p}
                    onClick={() => setFilter(p)}
                    className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm ${
                      filter === p ? "border-lime-400 bg-lime-400 font-semibold text-ink-950" : "border-white/10 text-mist-200 hover:bg-white/5"
                    }`}
                  >
                    {Icon && <Icon size={15} aria-hidden="true" />}
                    {p === "all" ? t.filterAll : personaLabel[lang][p]}
                    <span className="tabular-nums opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
          )}
          {resolved > 0 && (
            <p className="mb-6 flex items-center gap-2 text-sm text-ok">
              <CircleCheck size={16} aria-hidden="true" />
              {lang === "es"
                ? `${resolved} de ${report.issues.length} problemas desaparecieron al aplicar las correcciones automáticas.`
                : `${resolved} of ${report.issues.length} issues disappeared once the automatic fixes were applied.`}
            </p>
          )}
          <div className="space-y-5">
            {issues.length === 0 ? <p className="text-mist-300">{t.noIssues}</p> : issues.map((issue, i) => <IssueCard key={issue.id} issue={issue} index={i} />)}
          </div>
        </Section>

        <Section id="listen" title={t.listenTitle} sub={t.listenSub}>
          <ScreenReaderPlayer lines={report.screenReader.lines} image={report.page.before} lang={report.lang} />
        </Section>

        <Section id="keyboard" title={t.keyboardTitle} sub={t.keyboardSub}>
          <KeyboardMap keyboard={report.keyboard} image={report.page.before} />
        </Section>

        <Section id="vision" title={t.visionTitle} sub={t.visionSub}>
          <VisionSimulator shots={report.vision} />
        </Section>

        {report.adapt && (
          <Section id="adapt" title={t.adaptTitle} sub={t.adaptSub}>
            <AdaptPanel adapt={report.adapt} pageImage={report.page.before} />
          </Section>
        )}

        <Section id="compare" title={t.compareTitle} sub={t.compareSub}>
          <BeforeAfter before={report.page.before} after={report.page.after} />
        </Section>

        {report.issues.length > 0 && (
          <Section id="code" title={t.codeTitle} sub={t.codeSub}>
            <FixInCode report={report} />
          </Section>
        )}

        <Section id="tech" title={t.techTitle}>
          <div className="card space-y-4 p-6 text-sm text-mist-300">
            <p>
              {fmt(t.techStats, {
                passes: report.axeStats.passes,
                violations: report.axeStats.violations,
                incomplete: report.axeStats.incomplete,
              })}
            </p>
            {report.usage && (
              <p>
                {fmt(t.techUsage, {
                  turns: report.usage.turns,
                  input: fmtNumber(report.usage.inputTokens + report.usage.cacheReadTokens + report.usage.cacheWriteTokens, lang),
                  cached: fmtNumber(report.usage.cacheReadTokens, lang),
                  output: fmtNumber(report.usage.outputTokens, lang),
                })}
                {report.model && <span className="ml-1 font-mono text-xs text-mist-400">({report.model})</span>}
              </p>
            )}
            <p>{fmt(t.techDuration, { s: (report.durationMs / 1000).toFixed(1) })}</p>
            {report.axe.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left">
                  <caption className="mb-2 text-left font-semibold text-mist-100">{t.techRules}</caption>
                  <thead className="text-xs uppercase tracking-wider text-mist-400">
                    <tr>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        {t.rule}
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        {t.impact}
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        {t.wcag}
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        {t.elements}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.axe.map((v) => (
                      <tr key={v.id} className="border-t border-white/5">
                        <td className="py-2 pr-4">
                          {safeHref(v.helpUrl) ? (
                            <a href={safeHref(v.helpUrl)} target="_blank" rel="noreferrer" className="font-mono text-mist-100 underline decoration-white/20 underline-offset-2">
                              {v.id}
                            </a>
                          ) : (
                            <span className="font-mono text-mist-100">{v.id}</span>
                          )}
                          <span className="block text-xs text-mist-400">{v.help}</span>
                        </td>
                        <td className="py-2 pr-4">
                          <span className="flex items-center gap-1.5">
                            <span className="size-2 rounded-full" style={{ background: impactColor[v.impact] }} aria-hidden="true" />
                            {impactLabel[lang][v.impact]}
                          </span>
                        </td>
                        <td className="py-2 pr-4 font-mono text-xs">{v.wcag.join(", ") || "—"}</td>
                        <td className="py-2 text-right tabular-nums">{v.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Section>

        {deleteToken && (
          <section aria-labelledby="delete-title" className="no-print rounded-2xl border border-critical/30 bg-critical/5 p-6">
            <h2 id="delete-title" className="font-display text-lg font-semibold">
              {t.deleteTitle}
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-mist-300">{t.deleteSub}</p>
            <button
              type="button"
              onClick={() => void removeReport()}
              disabled={deleting}
              className="mt-4 flex items-center gap-2 rounded-xl border border-critical/50 px-4 py-2.5 text-sm font-semibold text-red-200 hover:bg-critical/15 disabled:opacity-70"
            >
              {deleting ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
              {deleting ? t.deleting : t.deleteReport}
            </button>
            {deleteError && (
              <p role="alert" className="mt-3 text-sm text-red-200">
                {deleteError}
              </p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
