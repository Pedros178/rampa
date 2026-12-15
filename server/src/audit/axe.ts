import fs from "node:fs";
import { createRequire } from "node:module";
import type { AxeNode, AxeViolation, Box, Impact, Lang } from "../../../shared/types.js";
import type { AuditSession } from "./session.js";
import { asText } from "../lib/text.js";

const require = createRequire(import.meta.url);
const axeSource: string = (require("axe-core") as { source: string }).source;
const axeLocaleEs: unknown = JSON.parse(fs.readFileSync(require.resolve("axe-core/locales/es.json"), "utf8"));

/** Etiquetas de axe: WCAG 2.0/2.1/2.2 niveles A y AA + buenas prácticas. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const MAX_NODES = 25;

interface RawNode {
  target: unknown[];
  html: string;
  failureSummary?: string;
  any?: { id: string; data?: Record<string, unknown> | string | null }[];
}
interface RawViolation {
  id: string;
  impact: Impact | null;
  help: string;
  description: string;
  helpUrl: string;
  tags: string[];
  nodes: RawNode[];
}
interface RawResult {
  violations: RawViolation[];
  passes: number;
  incomplete: number;
}

export interface AxeOutcome {
  violations: AxeViolation[];
  stats: { passes: number; violations: number; incomplete: number };
}

/** "wcag143" → "1.4.3" */
export function wcagFromTags(tags: string[]): string[] {
  const out = new Set<string>();
  for (const tag of tags) {
    const m = tag.match(/^wcag(\d)(\d)(\d{1,2})$/);
    if (m) out.add(`${m[1]}.${m[2]}.${m[3]}`);
  }
  return [...out];
}

export function isBestPractice(v: { wcag: string[] }): boolean {
  return v.wcag.length === 0;
}

function ratio(raw: unknown): number {
  if (typeof raw === "number") return raw;
  if (typeof raw === "string") return Number.parseFloat(raw);
  return Number.NaN;
}

export async function runAxe(session: AuditSession, lang: Lang): Promise<AxeOutcome> {
  const options = { locale: lang === "es" ? axeLocaleEs : null, tags: TAGS };
  // axe-core corre en el mundo aislado de Rampa: la página no puede reemplazarlo ni alterar sus resultados.
  const raw = await session.evaluate<RawResult>(`(async (o) => {
    if (o.locale) axe.configure({ locale: o.locale });
    const r = await axe.run(document, { runOnly: { type: "tag", values: o.tags }, resultTypes: ["violations"], elementRef: false, iframes: false });
    return {
      violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, description: v.description, helpUrl: v.helpUrl, tags: v.tags,
        nodes: v.nodes.map((n) => ({ target: n.target, html: n.html, failureSummary: n.failureSummary, any: (n.any || []).map((c) => ({ id: c.id, data: c.data })) })) })),
      passes: r.passes.length,
      incomplete: r.incomplete.length,
    };
  })(${JSON.stringify(options)})`, [{ name: "axe", source: axeSource }]);

  const violations: AxeViolation[] = [];
  for (const v of raw.violations) {
    const nodes = v.nodes.slice(0, MAX_NODES);
    const selectors = nodes.map((n) => (n.target.every((t) => typeof t === "string") ? n.target.join(" ") : ""));
    const boxes = await session.run<(Box | null)[]>(`window.__rampa.boxesOf(${JSON.stringify(selectors)})`).catch(() => selectors.map(() => null));
    const mapped: AxeNode[] = nodes.map((n, i) => {
      const node: AxeNode = {
        target: selectors[i] || (Array.isArray(n.target[0]) ? n.target[0].map(asText).join(" ") : asText(n.target[0])),
        html: n.html.length > 400 ? `${n.html.slice(0, 399)}…` : n.html,
        summary: (n.failureSummary ?? "").replace(/\s+/g, " ").trim(),
        box: boxes[i] ?? null,
      };
      const data = n.any?.find((c) => c.data !== null && typeof c.data === "object" && "fgColor" in c.data)?.data as Record<string, unknown> | undefined;
      if (data) {
        node.contrast = {
          fg: asText(data.fgColor),
          bg: asText(data.bgColor),
          ratio: ratio(data.contrastRatio),
          expected: ratio(data.expectedContrastRatio),
          fontSize: asText(data.fontSize) || undefined,
          fontWeight: asText(data.fontWeight) || undefined,
        };
      }
      return node;
    });
    violations.push({
      id: v.id,
      impact: v.impact ?? "moderate",
      help: v.help,
      description: v.description,
      helpUrl: safeHelpUrl(v.helpUrl),
      wcag: wcagFromTags(v.tags),
      total: v.nodes.length,
      nodes: mapped,
    });
  }
  return { violations, stats: { passes: raw.passes, violations: raw.violations.length, incomplete: raw.incomplete } };
}

/** Solo se enlaza a la documentación oficial de axe por https; cualquier otra cosa se descarta. */
export function safeHelpUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password) return "";
    if (host !== "dequeuniversity.com" && !host.endsWith(".dequeuniversity.com") && host !== "deque.com" && !host.endsWith(".deque.com")) return "";
    return url.href;
  } catch {
    return "";
  }
}
