import type { AuditEvent, AuditReport, Lang } from "../../../shared/types.js";
import { runAudit } from "../audit/runAudit.js";
import { config } from "../config.js";
import { getBrowser } from "../lib/browser.js";
import { newId } from "../lib/ids.js";
import { openTarget } from "./target.js";

export interface HeadlessOptions {
  lang: Lang;
  useAI: boolean;
  allowPrivate?: boolean;
  id?: string;
  onEvent?: (event: AuditEvent) => void;
}

/** Una auditoría completa sin servidor web (la usan la CLI, la GitHub Action y el índice público). */
export async function auditTarget(input: string, opts: HeadlessOptions): Promise<AuditReport> {
  const target = await openTarget(input, { allowPrivate: opts.allowPrivate });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.auditTimeoutMs);
  try {
    const browser = await getBrowser();
    return await runAudit(browser, {
      id: opts.id ?? newId(),
      url: target.label,
      navigateUrl: target.navigateUrl,
      lang: opts.lang,
      useAI: opts.useAI,
      sink: { emit: (event) => opts.onEvent?.(event) },
      guard: target.guard,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    await target.close();
  }
}
