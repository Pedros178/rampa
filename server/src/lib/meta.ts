import fs from "node:fs/promises";
import path from "node:path";
import type { AuditReport, Lang } from "../../../shared/types.js";
import { config } from "../config.js";
import { readIndex } from "../index/runner.js";
import { getSet } from "../index/sets.js";
import { REPORT_ID } from "./assets.js";
import { shortUrl } from "./card.js";
import { clip, escapeHtml } from "./html.js";

/** Lo que ven buscadores, redes y apps de mensajería al recibir un enlace de Rampa. */
export interface PageMeta {
  lang: Lang;
  title: string;
  description: string;
  /** Ruta de la página (se vuelve absoluta con el origen público). */
  path: string;
  /** Imagen de vista previa: ruta propia ("/…"). */
  image: string;
  imageAlt: string;
  noindex?: boolean;
}

const HOME: Record<Lang, Pick<PageMeta, "title" | "description" | "imageAlt">> = {
  es: {
    title: "Rampa · ¿Todo el mundo puede usar tu sitio?",
    description:
      "Rampa recorre tu sitio como una persona ciega, sin mouse o con baja visión, te explica cada barrera en palabras simples y te entrega las correcciones listas. Gratis y de código abierto.",
    imageAlt: "Rampa: auditoría de accesibilidad con IA. ¿Todo el mundo puede usar tu sitio?",
  },
  en: {
    title: "Rampa · Can everyone use your site?",
    description:
      "Rampa walks your site like a blind person, a keyboard-only user or someone with low vision would, explains every barrier in plain words and hands you ready-made fixes. Free and open source.",
    imageAlt: "Rampa: AI accessibility audit. Can everyone use your site?",
  },
};

const STATIC: Record<string, Record<Lang, Pick<PageMeta, "title" | "description">>> = {
  "/indice": {
    es: {
      title: "Índice público de accesibilidad · Rampa",
      description: "Rankings de accesibilidad con las mismas pruebas reproducibles para cada sitio. Cada puntaje enlaza a su informe completo.",
    },
    en: {
      title: "Public accessibility index · Rampa",
      description: "Accessibility rankings with the same reproducible tests for every site. Every score links to its full report.",
    },
  },
  "/metodologia": {
    es: {
      title: "Cómo mide Rampa · Metodología",
      description: "Qué prueba Rampa, cómo calcula el puntaje, qué hace la IA (y qué no) y los límites de las pruebas automáticas.",
    },
    en: {
      title: "How Rampa measures · Methodology",
      description: "What Rampa tests, how the score is computed, what the AI does (and doesn't) and the limits of automated testing.",
    },
  },
  "/privacidad": {
    es: { title: "Privacidad · Rampa", description: "Qué datos guarda Rampa, por cuánto tiempo y quién puede verlos. Sin cookies ni rastreadores." },
    en: { title: "Privacy · Rampa", description: "What data Rampa keeps, for how long and who can see it. No cookies, no trackers." },
  },
};

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

async function reportMeta(id: string): Promise<PageMeta | null> {
  if (!REPORT_ID.test(id)) return null;
  const dir = path.join(config.dataDir, "reports", id);
  let r: AuditReport;
  try {
    r = JSON.parse(await fs.readFile(path.join(dir, "report.json"), "utf8")) as AuditReport;
  } catch {
    return null;
  }
  const lang: Lang = r.lang === "en" ? "en" : "es";
  const site = shortUrl(r.url);
  const name = clip(r.title || site, 70);
  const n = r.issues.length;
  const s = r.scoreBefore;
  const after = r.scoreAfter.value > s.value ? r.scoreAfter.value : null;
  const description =
    lang === "es"
      ? `Rampa auditó ${site}: ${s.value}/100 (${s.grade}), ${n} ${n === 1 ? "barrera" : "barreras"} de accesibilidad.` +
        (after !== null ? ` Con las correcciones de Rampa: ${after}/100.` : "")
      : `Rampa audited ${site}: ${s.value}/100 (${s.grade}), ${n} accessibility ${n === 1 ? "barrier" : "barriers"}.` +
        (after !== null ? ` With Rampa's fixes: ${after}/100.` : "");
  const hasCard = await exists(path.join(dir, "card.png"));
  return {
    lang,
    title: `${name} · ${s.value}/100 (${s.grade}) · Rampa`,
    description,
    path: `/a/${id}`,
    image: hasCard ? `/api/reports/${id}/assets/card.png` : "/og.png",
    imageAlt: lang === "es" ? `Puntaje de accesibilidad de ${site}: ${s.value} de 100, calificación ${s.grade}.` : `Accessibility score for ${site}: ${s.value} out of 100, grade ${s.grade}.`,
    // Los informes son privados por enlace: se pueden compartir, pero no se indexan.
    noindex: true,
  };
}

function indexSetMeta(id: string): PageMeta | null {
  const set = getSet(id);
  if (!set) return null;
  const lang = set.lang;
  const stats = readIndex(set.id)?.stats;
  const extra =
    stats?.average != null
      ? lang === "es"
        ? ` Promedio: ${stats.average}/100 en ${stats.audited} sitios.`
        : ` Average: ${stats.average}/100 across ${stats.audited} sites.`
      : "";
  return {
    lang,
    title: `${clip(set.title[lang], 80)} · Rampa`,
    description: clip(set.description[lang], 200) + extra,
    path: `/indice/${set.id}`,
    image: "/og.png",
    imageAlt: HOME[lang].imageAlt,
  };
}

/** Metadatos de la ruta pedida (informes, índice, páginas fijas o la portada). */
export async function pageMeta(urlPath: string, lang: Lang = "es"): Promise<PageMeta> {
  const clean = urlPath.replace(/\/+$/, "") || "/";
  const report = /^\/a\/([A-Za-z0-9_-]{8,32})$/.exec(clean);
  if (report) {
    const m = await reportMeta(report[1]);
    if (m) return m;
  }
  const set = /^\/indice\/([a-z0-9-]{2,40})$/.exec(clean);
  if (set) {
    const m = indexSetMeta(set[1]);
    if (m) return m;
  }
  const fixed = STATIC[clean];
  if (fixed) return { lang, ...fixed[lang], path: clean, image: "/og.png", imageAlt: HOME[lang].imageAlt };
  // La portada, o una ruta que no existe (la interfaz muestra la portada): esta última no se indexa.
  return { lang, ...HOME[lang], path: clean, image: "/og.png", noindex: clean !== "/" };
}

/**
 * Pone los metadatos en el index.html de la interfaz. Todo se escapa: el título de un informe viene
 * de la página auditada. Los reemplazos usan funciones para que un «$&» en el texto no se interprete.
 */
export function injectMeta(html: string, m: PageMeta, origin: string): string {
  const e = escapeHtml;
  const abs = (p: string) => `${origin}${p}`;
  const tags = [
    `<meta property="og:site_name" content="Rampa" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="${m.lang === "es" ? "es_MX" : "en_US"}" />`,
    `<meta property="og:title" content="${e(m.title)}" />`,
    `<meta property="og:description" content="${e(m.description)}" />`,
    `<meta property="og:url" content="${e(abs(m.path))}" />`,
    `<meta property="og:image" content="${e(abs(m.image))}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${e(m.imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${e(m.title)}" />`,
    `<meta name="twitter:description" content="${e(m.description)}" />`,
    `<meta name="twitter:image" content="${e(abs(m.image))}" />`,
    `<meta name="twitter:image:alt" content="${e(m.imageAlt)}" />`,
    m.noindex ? `<meta name="robots" content="noindex, nofollow" />` : `<link rel="canonical" href="${e(abs(m.path))}" />`,
  ].join("\n    ");
  return html
    .replace(/<html lang="[^"]*">/, () => `<html lang="${m.lang}">`)
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${e(m.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/?>/, () => `<meta name="description" content="${e(m.description)}" />`)
    .replace("</head>", () => `    ${tags}\n  </head>`);
}
