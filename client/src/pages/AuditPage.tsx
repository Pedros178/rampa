import { LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useReducer, useState } from "react";
import { PHASES, type AuditEvent, type AuditReport, type LogKind, type PhaseId } from "../../../shared/types";
import { LiveView } from "../components/LiveView";
import { Report } from "../components/Report";
import { api } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { Link } from "../lib/router";

export type PhaseState = "pending" | "active" | "done" | "skip";
export interface LiveState {
  url: string | null;
  mode: "ai" | "rules" | null;
  status: "connecting" | "queued" | "running" | "done" | "error";
  position?: number;
  phases: Record<PhaseId, PhaseState>;
  logs: { text: string; kind: LogKind; at: number }[];
  frame: string | null;
  focus: Extract<AuditEvent, { type: "focus" }> | null;
  error: string | null;
}

const initial: LiveState = {
  url: null,
  mode: null,
  status: "connecting",
  phases: Object.fromEntries(PHASES.map((p) => [p, "pending"])) as Record<PhaseId, PhaseState>,
  logs: [],
  frame: null,
  focus: null,
  error: null,
};

function reducer(state: LiveState, e: AuditEvent): LiveState {
  switch (e.type) {
    case "meta":
      return { ...state, url: e.url, mode: e.mode };
    case "status":
      return { ...state, status: e.status, position: e.position };
    case "phase":
      return { ...state, status: "running", phases: { ...state.phases, [e.phase]: e.state === "start" ? "active" : e.state } };
    case "log":
      return { ...state, logs: [...state.logs.slice(-199), { text: e.text, kind: e.kind, at: e.at }] };
    case "frame":
      return { ...state, frame: e.data };
    case "focus":
      return { ...state, focus: e.box ? e : null };
    case "done":
      return { ...state, status: "done" };
    case "error":
      return { ...state, status: "error", error: e.message };
  }
}

export function AuditPage({ id }: { id: string }) {
  const { t, lang } = useI18n();
  const [live, dispatch] = useReducer(reducer, initial);
  const [report, setReport] = useState<AuditReport | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const notice = sessionStorage.getItem(`rampa.notice.${id}`);

  useEffect(() => api.events(id, dispatch), [id]);

  useEffect(() => {
    if (live.status !== "done") return;
    api
      .report(id)
      .then((r) => {
        setReport(r);
        document.title = `${r.title || r.url} · Rampa`;
      })
      .catch((err: Error) => setLoadError(err.message));
  }, [live.status, id]);

  if (report) return <Report report={report} />;

  if (live.status === "error" || loadError) {
    const notFound = live.error === "not_found";
    return (
      <div className="mx-auto max-w-2xl px-5 py-24 text-center sm:px-8" role="alert">
        <h1 className="font-display text-3xl font-semibold">{notFound ? t.notFound : t.auditError}</h1>
        {!notFound && (
          <p className="mt-4 text-mist-300">
            {live.error === "connection_lost"
              ? lang === "es"
                ? "Se perdió la conexión en vivo con el servidor. Recarga la página para ver cómo va tu auditoría."
                : "The live connection to the server was lost. Reload the page to see how your audit is going."
              : (live.error ?? loadError)}
          </p>
        )}
        <Link href="/" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-lime-400 px-5 py-3 font-semibold text-ink-950 hover:bg-lime-300">
          <RotateCcw size={18} aria-hidden="true" />
          {t.tryAgain}
        </Link>
      </div>
    );
  }

  if (live.status === "done") {
    return (
      <div className="grid place-items-center py-40" role="status">
        <LoaderCircle className="animate-spin text-lime-400" size={36} aria-hidden="true" />
        <span className="sr-only">{lang === "es" ? "Cargando el informe…" : "Loading the report…"}</span>
      </div>
    );
  }

  return <LiveView state={live} notice={notice === "ai_limit" ? t.aiLimitNotice : notice === "ai_global_limit" ? t.aiGlobalLimitNotice : null} />;
}
