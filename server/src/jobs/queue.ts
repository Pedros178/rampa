import type { AuditEvent, Lang } from "../../../shared/types.js";

export type JobStatus = "queued" | "running" | "done" | "error";

export interface Job {
  id: string;
  status: JobStatus;
  createdAt: number;
  /** Historial de eventos (sin imágenes) para quien se conecte tarde o se reconecte. */
  history: AuditEvent[];
  lastFrame: AuditEvent | null;
  listeners: Set<(event: AuditEvent) => void>;
  controller: AbortController;
  lang: Lang;
}

/** Motivo con el que se cancelan las auditorías en curso al apagar el servidor. */
export const SHUTDOWN = "shutdown";

const RESTARTING: Record<Lang, string> = {
  es: "El servidor se está reiniciando. Vuelve a intentarlo en un minuto.",
  en: "The server is restarting. Please try again in a minute.",
};

const MAX_HISTORY = 800;
const KEEP_FINISHED_MS = 30 * 60 * 1000;

/**
 * Cola en memoria con límite de concurrencia: cada auditoría abre un navegador,
 * así que solo corren N a la vez y el resto espera su turno (y ve su posición en vivo).
 * Para escalar a varias máquinas, esta clase es la que se reemplaza por Redis + trabajadores.
 */
export class JobQueue {
  private jobs = new Map<string, Job>();
  private waiting: { job: Job; run: (job: Job) => Promise<void> }[] = [];
  private running = 0;
  private closed = false;

  constructor(
    private readonly maxConcurrent: number,
    private readonly maxQueue: number,
  ) {
    setInterval(() => this.sweep(), 60_000).unref();
  }

  get size(): number {
    return this.waiting.length;
  }

  isFull(): boolean {
    return this.closed || this.waiting.length >= this.maxQueue;
  }

  get active(): number {
    return this.running;
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  enqueue(id: string, run: (job: Job) => Promise<void>, lang: Lang = "es"): Job {
    const job: Job = {
      lang,
      id,
      status: "queued",
      createdAt: Date.now(),
      history: [],
      lastFrame: null,
      listeners: new Set(),
      controller: new AbortController(),
    };
    this.jobs.set(id, job);
    this.waiting.push({ job, run });
    this.publishPositions();
    this.pump();
    return job;
  }

  emit(job: Job, event: AuditEvent): void {
    if (event.type === "frame") job.lastFrame = event;
    else {
      job.history.push(event);
      if (job.history.length > MAX_HISTORY) job.history.splice(0, job.history.length - MAX_HISTORY);
    }
    for (const listener of job.listeners) listener(event);
  }

  subscribe(job: Job, listener: (event: AuditEvent) => void): () => void {
    job.listeners.add(listener);
    return () => job.listeners.delete(listener);
  }

  /**
   * Apagado ordenado: no acepta más trabajos, avisa a los que esperaban y deja terminar los que corren
   * hasta `graceMs`; los que sigan después se cancelan.
   */
  async drain(graceMs: number): Promise<void> {
    this.closed = true;
    for (const { job } of this.waiting.splice(0)) {
      job.status = "error";
      this.emit(job, { type: "error", message: RESTARTING[job.lang] });
    }
    const deadline = Date.now() + graceMs;
    while (this.running > 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
    if (this.running === 0) return;
    for (const job of this.jobs.values()) if (job.status === "running") job.controller.abort(SHUTDOWN);
    const hard = Date.now() + 5_000;
    while (this.running > 0 && Date.now() < hard) await new Promise((r) => setTimeout(r, 100));
  }

  restartingMessage(lang: Lang): string {
    return RESTARTING[lang];
  }

  private pump(): void {
    while (!this.closed && this.running < this.maxConcurrent && this.waiting.length > 0) {
      const next = this.waiting.shift()!;
      this.running++;
      next.job.status = "running";
      this.emit(next.job, { type: "status", status: "running" });
      this.publishPositions();
      void next
        .run(next.job)
        .catch(() => undefined)
        .finally(() => {
          this.running--;
          this.pump();
        });
    }
  }

  private publishPositions(): void {
    this.waiting.forEach(({ job }, i) => this.emit(job, { type: "status", status: "queued", position: i + 1 }));
  }

  /** Olvida una auditoría terminada (por ejemplo, cuando su dueño borra el informe). */
  forget(id: string): void {
    const job = this.jobs.get(id);
    if (job && (job.status === "done" || job.status === "error")) this.jobs.delete(id);
  }

  private sweep(): void {
    const now = Date.now();
    for (const [id, job] of this.jobs) {
      if ((job.status === "done" || job.status === "error") && now - job.createdAt > KEEP_FINISHED_MS && job.listeners.size === 0) {
        this.jobs.delete(id);
      }
    }
  }
}
