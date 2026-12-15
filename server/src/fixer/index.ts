import type { AuditReport, Usage } from "../../../shared/types.js";
import type { AgentClient } from "../agent/agent.js";
import { aiFixes, type AiFixResult } from "./ai.js";
import { applySafeFixes, type PendingIssue } from "./safe.js";
import { fixSummaryMarkdown } from "./summary.js";
import { Workspace, type FixChange } from "./workspace.js";

export interface FixOptions {
  ai?: boolean;
  /** false: no escribe en disco (simulación). */
  write?: boolean;
  client?: AgentClient;
  model?: string;
  signal?: AbortSignal;
  /** Para pruebas: usar este espacio de trabajo en lugar de leer la carpeta. */
  workspace?: Workspace;
}

export interface FixResult {
  changes: FixChange[];
  pending: PendingIssue[];
  /** Archivos modificados (rutas relativas al repositorio). */
  files: string[];
  markdown: string;
  ai?: { applied: number; rejected: AiFixResult["rejected"]; error?: string };
  usage?: Usage;
}

/**
 * Corrige en el código fuente lo que encontró una auditoría: primero los arreglos seguros de Rampa
 * (deterministas) y, si se pide, ediciones exactas propuestas por Claude para el resto.
 */
export async function fixRepo(report: AuditReport, repoDir: string, opts: FixOptions = {}): Promise<FixResult> {
  const ws = opts.workspace ?? Workspace.load(repoDir);
  const safe = applySafeFixes(ws, report);
  let pending = safe.pending;
  let ai: FixResult["ai"];
  let usage: Usage | undefined;

  if (opts.ai && pending.length) {
    try {
      const r = await aiFixes(ws, report, pending, { client: opts.client, model: opts.model, signal: opts.signal, mainHtml: safe.mainHtml, mainCss: safe.mainCss });
      ai = { applied: r.applied, rejected: r.rejected };
      usage = r.usage;
      const fixed = new Set(ws.changes.map((c) => c.issueId));
      pending = pending.filter((p) => !fixed.has(p.issue.id));
    } catch (err) {
      ai = { applied: 0, rejected: [], error: err instanceof Error ? err.message : String(err) };
    }
  }

  const files = opts.write === false ? ws.changed().map((f) => f.rel) : ws.write();
  return { changes: ws.changes, pending, files, markdown: fixSummaryMarkdown(report, ws.changes, pending), ai, usage };
}
