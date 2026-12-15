import type { ReadingLevel } from "../../../shared/types.js";

/**
 * Dificultad de lectura con fórmulas clásicas y verificables:
 * - Español: índice de Szigriszt-Pazos con la escala INFLESZ (Barrio-Cantalejo et al., 2008).
 * - Inglés: Flesch Reading Ease.
 * Las dos dan un número de 0 (muy difícil) a 100 (muy fácil).
 */

const STRONG = new Set(["a", "e", "o", "á", "é", "ó", "í", "ú"]);
const VOWEL_ES = /[aeiouáéíóúü]/;

/** Sílabas de una palabra en español (aproximación: núcleos vocálicos con diptongos e hiatos). */
export function syllablesEs(word: string): number {
  let w = word.toLowerCase().replace(/[^a-záéíóúüñ]/g, "");
  if (!w) return 0;
  if (w === "y") return 1;
  // «que», «qui», «gue», «gui»: la u no suena.
  w = w.replace(/([qg])u(?=[eéií])/g, "$1");
  // «y» final después de vocal funciona como vocal débil (hoy, muy, rey).
  w = w.replace(/([aeiou])y$/, "$1i");
  let count = 0;
  let prev = "";
  for (const ch of w) {
    if (!VOWEL_ES.test(ch)) {
      prev = "";
      continue;
    }
    if (!prev) count++;
    // Dos vocales fuertes juntas (o una débil acentuada) forman hiato: son dos sílabas.
    else if (STRONG.has(prev) && STRONG.has(ch)) count++;
    prev = ch;
  }
  return Math.max(1, count);
}

/** Sílabas de una palabra en inglés (heurística habitual de los contadores de Flesch). */
export function syllablesEn(word: string): number {
  let w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const groups = w.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function words(text: string): string[] {
  return text.split(/\s+/).filter((w) => /\p{L}/u.test(w));
}

export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => words(s).length > 0);
}

export interface TextStats {
  words: number;
  sentences: number;
  syllables: number;
  longSentences: number;
}

export type ReadingLang = "es" | "en";

export const LONG_SENTENCE: Record<ReadingLang, number> = { es: 30, en: 25 };

export function stats(text: string, lang: ReadingLang): TextStats {
  const count = lang === "es" ? syllablesEs : syllablesEn;
  const list = sentences(text);
  let w = 0;
  let syl = 0;
  let long = 0;
  for (const s of list) {
    const ws = words(s);
    w += ws.length;
    for (const word of ws) syl += count(word);
    if (ws.length > LONG_SENTENCE[lang]) long++;
  }
  return { words: w, sentences: Math.max(1, list.length), syllables: syl, longSentences: long };
}

export function readingScore(s: TextStats, lang: ReadingLang): number {
  if (s.words === 0) return 100;
  const perWord = s.syllables / s.words;
  const perSentence = s.words / s.sentences;
  const raw = lang === "es" ? 206.835 - 62.3 * perWord - perSentence : 206.835 - 1.015 * perSentence - 84.6 * perWord;
  return Math.round(Math.min(100, Math.max(0, raw)));
}

/** Escala INFLESZ para español; para inglés, la equivalente de Flesch. */
export function readingLevel(score: number, lang: ReadingLang): ReadingLevel {
  const cuts = lang === "es" ? [40, 55, 65, 80] : [30, 50, 65, 80];
  if (score < cuts[0]) return "very_hard";
  if (score < cuts[1]) return "hard";
  if (score < cuts[2]) return "normal";
  if (score < cuts[3]) return "easy";
  return "very_easy";
}

export function scoreText(text: string, lang: ReadingLang): { score: number; level: ReadingLevel; stats: TextStats } {
  const s = stats(text, lang);
  const score = readingScore(s, lang);
  return { score, level: readingLevel(score, lang), stats: s };
}

export function readingLang(contentLang: string): ReadingLang | null {
  return contentLang === "es" || contentLang === "en" ? contentLang : null;
}
