import type { Lang, Score } from "../../../shared/types.js";

/** Colores con contraste de al menos 4.5:1 contra el texto blanco (la insignia también debe ser accesible). */
const COLORS: Record<Score["grade"], string> = {
  A: "#1f7a45",
  B: "#4a7d1e",
  C: "#8a6100",
  D: "#b34700",
  F: "#b42318",
};

const LABEL: Record<Lang, string> = { es: "accesibilidad", en: "accessibility" };

const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Ancho aproximado del texto en Verdana 11 px (suficiente para una insignia). */
function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += /[il.,:;|' ]/.test(ch) ? 3.6 : /[mwMW]/.test(ch) ? 9.6 : /[A-Z0-9]/.test(ch) ? 7.5 : 6.4;
  return Math.round(w);
}

/** Insignia al estilo de shields.io: «accesibilidad | 92 · A». */
export function badgeSvg(score: Pick<Score, "value" | "grade"> | null, lang: Lang = "es"): string {
  const label = LABEL[lang];
  const value = score ? `${score.value} · ${score.grade}` : lang === "es" ? "sin datos" : "no data";
  const color = score ? COLORS[score.grade] : "#4b5563";
  const lw = textWidth(label) + 14;
  const vw = textWidth(value) + 14;
  const width = lw + vw;
  const aria = score ? `${label}: ${score.value}/100 (${score.grade})` : `${label}: ${value}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${escapeXml(aria)}">
  <title>${escapeXml(aria)}</title>
  <clipPath id="r"><rect width="${width}" height="20" rx="3" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${lw}" height="20" fill="#374151"/>
    <rect x="${lw}" width="${vw}" height="20" fill="${color}"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
    <text x="${lw / 2}" y="14">${escapeXml(label)}</text>
    <text x="${lw + vw / 2}" y="14" font-weight="bold">${escapeXml(value)}</text>
  </g>
</svg>
`;
}
