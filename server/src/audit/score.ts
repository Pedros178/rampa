import type { Impact, Issue, Score } from "../../../shared/types.js";

const WEIGHT: Record<Impact, number> = { critical: 14, serious: 8, moderate: 3.5, minor: 1 };
const BEST_PRACTICE_FACTOR = 0.5;

/** Criterios de nivel AAA: deseables, pero no obligatorios; cuentan la mitad, como las buenas prácticas. */
const AAA = new Set([
  "1.2.6", "1.2.7", "1.2.8", "1.2.9", "1.3.6", "1.4.6", "1.4.7", "1.4.8", "1.4.9", "2.1.3", "2.2.3", "2.2.4", "2.2.5", "2.2.6",
  "2.3.2", "2.3.3", "2.4.8", "2.4.9", "2.4.10", "2.4.12", "2.4.13", "2.5.5", "2.5.6", "3.1.3", "3.1.4", "3.1.5", "3.1.6",
  "3.2.5", "3.3.5", "3.3.6", "3.3.9",
]);

export function isOptional(wcag: string[]): boolean {
  // Sin criterios WCAG también cuenta como opcional (every() de una lista vacía es true).
  return wcag.every((c) => AAA.has(c));
}

/**
 * Puntaje 0–100 calculado SOLO con pruebas automáticas reproducibles (nunca con la opinión de la IA):
 * cada tipo de problema resta según su gravedad, un poco más si afecta a muchos elementos,
 * y el total se suaviza con una curva exponencial para que el puntaje no llegue a 0 de golpe.
 */
export function computeScore(issues: Pick<Issue, "impact" | "count" | "wcag">[]): Score {
  const counts: Record<Impact, number> = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  let penalty = 0;
  for (const issue of issues) {
    counts[issue.impact]++;
    const spread = Math.min(2, 1 + 0.12 * Math.max(0, issue.count - 1));
    const factor = isOptional(issue.wcag) ? BEST_PRACTICE_FACTOR : 1;
    penalty += WEIGHT[issue.impact] * spread * factor;
  }
  const value = Math.round(100 * Math.exp(-penalty / 75));
  return { value, grade: grade(value), counts };
}

export function grade(value: number): Score["grade"] {
  if (value >= 90) return "A";
  if (value >= 75) return "B";
  if (value >= 60) return "C";
  if (value >= 40) return "D";
  return "F";
}
