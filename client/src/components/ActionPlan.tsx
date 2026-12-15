import { Check, ClipboardList, Download, FileText, Sheet, UserRound, Zap } from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { AuditReport, Issue } from "../../../shared/types";
import { wcagLabel } from "../../../shared/wcag";
import { actionPlan, issuesCsv, planMarkdown, statementMarkdown } from "../lib/exporters";
import { impactLabel, useI18n } from "../lib/i18n";
import { impactColor } from "../lib/visual";

/** Descarga un texto generado en el navegador (no pasa por el servidor). */
function downloadText(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function useCopied(): [string | null, (key: string, text: string) => void] {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 1800);
    });
  };
  return [copied, copy];
}

function PlanList({ title, sub, icon: Icon, items }: { title: string; sub: string; icon: typeof Zap; items: Issue[] }) {
  const { t, lang, fmt } = useI18n();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="card p-5 sm:p-6">
      <h3 id={headingId} className="flex items-center gap-2 font-display text-lg font-semibold">
        <Icon size={18} className="text-lime-400" aria-hidden="true" />
        {title}
        <span className="rounded-full bg-white/10 px-2 text-sm tabular-nums">{items.length}</span>
      </h3>
      <p className="mt-1 text-sm text-mist-300">{sub}</p>
      {items.length ? (
        <ol className="mt-4 space-y-2">
          {items.map((i) => (
            <li key={i.id} className="flex items-start gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2.5">
              <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: impactColor[i.impact] }} aria-hidden="true" />
              <span className="min-w-0">
                <span className="block font-medium leading-snug">{i.title}</span>
                <span className="mt-0.5 block text-xs text-mist-300">
                  {impactLabel[lang][i.impact]} · {i.count === 1 ? t.planElement : fmt(t.planElements, { n: i.count })}
                  {i.wcag.length > 0 && ` · WCAG ${i.wcag.map((w) => wcagLabel(w, lang)).join(", ")}`}
                </span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-mist-400">{t.planEmpty}</p>
      )}
    </section>
  );
}

export function ActionPlan({ report }: { report: AuditReport }) {
  const { t, lang } = useI18n();
  const plan = useMemo(() => actionPlan(report), [report]);
  const [copied, copy] = useCopied();
  const [showStatement, setShowStatement] = useState(false);
  const [org, setOrg] = useState("");
  const [contact, setContact] = useState("");
  const panelId = useId();
  const orgId = useId();
  const contactId = useId();
  const reportUrl = `${window.location.origin}/a/${report.id}`;
  const statement = useMemo(() => statementMarkdown(report, lang, { org, contact, reportUrl }), [report, lang, org, contact, reportUrl]);
  const button = "flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm hover:bg-white/10";

  return (
    <div className="space-y-6">
      {report.issues.length === 0 ? (
        <p className="card p-6 text-mist-200">{t.planNone}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <PlanList title={t.planQuick} sub={t.planQuickSub} icon={Zap} items={plan.quick} />
          <PlanList title={t.planHuman} sub={t.planHumanSub} icon={UserRound} items={plan.human} />
        </div>
      )}

      <div className="no-print flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => copy("tasks", planMarkdown(report, lang, reportUrl))}>
          {copied === "tasks" ? <Check size={16} aria-hidden="true" /> : <ClipboardList size={16} aria-hidden="true" />}
          <span aria-live="polite">{copied === "tasks" ? t.copied : t.copyTasks}</span>
        </button>
        <button type="button" className={button} onClick={() => downloadText(`rampa-${report.id}.csv`, issuesCsv(report, lang), "text/csv;charset=utf-8")}>
          <Sheet size={16} aria-hidden="true" />
          {t.downloadCsv}
        </button>
        <button type="button" className={button} aria-expanded={showStatement} aria-controls={panelId} onClick={() => setShowStatement((v) => !v)}>
          <FileText size={16} aria-hidden="true" />
          {t.statement}
        </button>
      </div>

      <div id={panelId} hidden={!showStatement} className="no-print card p-5 sm:p-6">
        <h3 className="font-display text-lg font-semibold">{t.statement}</h3>
        <p className="mt-1 max-w-3xl text-sm text-mist-300">{t.statementSub}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={orgId} className="mb-1.5 block text-sm font-medium text-mist-200">
              {t.statementOrg}
            </label>
            <input
              id={orgId}
              type="text"
              maxLength={120}
              autoComplete="organization"
              value={org}
              onChange={(e) => setOrg(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-ink-950/60 px-3 py-2.5 text-mist-100"
            />
          </div>
          <div>
            <label htmlFor={contactId} className="mb-1.5 block text-sm font-medium text-mist-200">
              {t.statementContact}
            </label>
            <input
              id={contactId}
              type="text"
              maxLength={200}
              autoComplete="email"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-ink-950/60 px-3 py-2.5 text-mist-100"
            />
          </div>
        </div>
        <pre
          role="region"
          aria-label={t.statementPreview}
          tabIndex={0}
          className="mt-4 max-h-80 overflow-auto whitespace-pre-wrap rounded-xl border border-white/10 bg-ink-950/70 p-4 font-mono text-xs leading-relaxed text-mist-200"
        >
          {statement}
        </pre>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => copy("statement", statement)}>
            {copied === "statement" ? <Check size={16} aria-hidden="true" /> : <ClipboardList size={16} aria-hidden="true" />}
            <span aria-live="polite">{copied === "statement" ? t.copied : t.statementCopy}</span>
          </button>
          <button type="button" className={button} onClick={() => downloadText(`${lang === "es" ? "declaracion-accesibilidad" : "accessibility-statement"}-${report.id}.md`, statement, "text/markdown;charset=utf-8")}>
            <Download size={16} aria-hidden="true" />
            {t.statementDownload}
          </button>
        </div>
      </div>
    </div>
  );
}
