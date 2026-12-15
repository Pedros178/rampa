import type { AuditEvent, AuditReport, CreateAuditRequest, IndexResult, IndexSummary, PublicConfig } from "../../../shared/types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function json<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(body.error ?? res.statusText, res.status);
  return body;
}

export const api = {
  config: () => fetch("/api/config").then((r) => json<PublicConfig>(r)),
  create: (req: CreateAuditRequest) =>
    fetch("/api/audits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req) }).then((r) =>
      json<{ id: string; mode: "ai" | "rules"; notice?: string }>(r),
    ),
  report: (id: string) => fetch(`/api/reports/${encodeURIComponent(id)}`).then((r) => json<AuditReport>(r)),
  indexList: () => fetch("/api/index").then((r) => json<IndexSummary[]>(r)),
  index: (id: string) => fetch(`/api/index/${encodeURIComponent(id)}`).then((r) => json<IndexResult>(r)),
  /** Suscripción en vivo (Server-Sent Events). Devuelve la función para cerrarla. */
  events: (id: string, onEvent: (e: AuditEvent) => void): (() => void) => {
    const source = new EventSource(`/api/audits/${encodeURIComponent(id)}/events`);
    source.addEventListener("message", (msg) => {
      try {
        const event = JSON.parse(msg.data) as AuditEvent;
        onEvent(event);
        if (event.type === "done" || event.type === "error") source.close();
      } catch {
        // mensaje mal formado: se ignora
      }
    });
    // Si el servidor rechaza la conexión (p. ej. demasiadas abiertas), el navegador no reintenta: se avisa.
    source.addEventListener("error", () => {
      if (source.readyState === EventSource.CLOSED) onEvent({ type: "error", message: "connection_lost" });
    });
    return () => source.close();
  },
};
