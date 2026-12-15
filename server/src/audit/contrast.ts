/** Utilidades de color para calcular y corregir el contraste (fórmula de WCAG 2.x). */

export type RGB = [number, number, number];

export function parseColor(input: string): RGB | null {
  const s = input.trim().toLowerCase();
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split("").map((c) => c + c).join("") : hex[1];
    return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as RGB;
  }
  const rgb = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])].map((n) => Math.max(0, Math.min(255, Math.round(n)))) as RGB;
  return null;
}

export function toHex([r, g, b]: RGB): string {
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

function channel(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function luminance([r, g, b]: RGB): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
}

/**
 * Devuelve el color de texto más parecido al original que cumple el contraste pedido,
 * oscureciéndolo (o aclarándolo sobre fondos oscuros).
 */
export function fixForeground(fg: RGB, bg: RGB, target: number): RGB {
  if (contrastRatio(fg, bg) >= target) return fg;
  const towardBlack = contrastRatio([0, 0, 0], bg) >= contrastRatio([255, 255, 255], bg);
  const goal: RGB = towardBlack ? [0, 0, 0] : [255, 255, 255];
  for (let t = 0.04; t <= 1.0001; t += 0.04) {
    const candidate = mix(fg, goal, t);
    if (contrastRatio(candidate, bg) >= target) return candidate;
  }
  return goal;
}
