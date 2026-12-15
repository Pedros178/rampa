import type { Browser } from "playwright";
import type { AuditReport, Grade, Impact, Lang } from "../../../shared/types.js";
import { clip, escapeHtml } from "./html.js";

/** Tamaño estándar de las vistas previas al compartir (Open Graph / X / LinkedIn / WhatsApp). */
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

export interface CardInput {
  lang: Lang;
  kicker: string;
  title: string;
  subtitle?: string;
  score?: { before: number; gradeBefore: Grade; after?: number; gradeAfter?: Grade };
  counts?: Partial<Record<Impact, number>>;
  /** Etiquetas sin color (p. ej. lo que simula Rampa), para tarjetas sin puntaje. */
  tags?: string[];
  footer: string;
}

const COLORS = { critical: "#ff6b6b", serious: "#ffa94d", moderate: "#ffd43b", minor: "#74c0fc" } as const;

function scoreColor(v: number): string {
  if (v >= 90) return "#69db7c";
  if (v >= 75) return "#c6f36b";
  if (v >= 60) return "#ffd43b";
  if (v >= 40) return "#ffa94d";
  return "#ff6b6b";
}

const T = {
  es: {
    after: "Con las correcciones de Rampa",
    of: "de 100",
    impact: { critical: ["crítica", "críticas"], serious: ["grave", "graves"], moderate: ["moderada", "moderadas"], minor: ["menor", "menores"] },
  },
  en: {
    after: "With Rampa's fixes",
    of: "out of 100",
    impact: { critical: ["critical", "critical"], serious: ["serious", "serious"], moderate: ["moderate", "moderate"], minor: ["minor", "minor"] },
  },
};

/**
 * HTML de la tarjeta. Todo el texto variable (título de la página auditada, dirección…) se escapa:
 * viene de sitios ajenos. Además la tarjeta se dibuja sin JavaScript, sin red y con una CSP que lo bloquea todo.
 */
export function cardHtml(input: CardInput): string {
  const t = T[input.lang];
  const e = (s: string) => escapeHtml(s);
  const s = input.score;
  const r = 92;
  const circ = 2 * Math.PI * r;
  const ring = s
    ? `<div class="score">
        <div class="ring">
        <svg width="236" height="236" viewBox="0 0 236 236" aria-hidden="true">
          <circle cx="118" cy="118" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="22"/>
          <circle cx="118" cy="118" r="${r}" fill="none" stroke="${scoreColor(s.before)}" stroke-width="22" stroke-linecap="round"
            stroke-dasharray="${((circ * Math.max(0, Math.min(100, s.before))) / 100).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 118 118)"/>
        </svg>
        <div class="value"><b>${s.before}</b><span>${e(t.of)}</span></div>
        </div>
        <div class="grade" style="background:${scoreColor(s.before)}">${e(s.gradeBefore)}</div>
      </div>`
    : "";
  const after =
    s && typeof s.after === "number" && s.after > s.before
      ? `<p class="after"><span>${e(t.after)}</span> <b style="color:${scoreColor(s.after)}">${s.after}</b><i>${e(s.gradeAfter ?? "")}</i></p>`
      : "";
  const chips = input.counts
    ? (["critical", "serious", "moderate", "minor"] as const)
        .filter((k) => (input.counts?.[k] ?? 0) > 0)
        .map((k) => {
          const n = input.counts?.[k] ?? 0;
          return `<li><i style="background:${COLORS[k]}"></i>${n} ${e(t.impact[k][n === 1 ? 0 : 1])}</li>`;
        })
        .join("")
    : (input.tags ?? []).map((tag) => `<li>${e(clip(tag, 30))}</li>`).join("");
  return `<!doctype html>
<html lang="${input.lang}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${CARD_WIDTH}px; height: ${CARD_HEIGHT}px; }
  body {
    font-family: "Inter", "Noto Sans", "DejaVu Sans", "Liberation Sans", Arial, sans-serif;
    color: #e9ecf2; background: #0b0d12; overflow: hidden; position: relative;
    background-image: radial-gradient(900px 500px at 85% -10%, rgba(167,139,250,.22), transparent 60%),
                      radial-gradient(700px 420px at -5% 110%, rgba(198,243,107,.16), transparent 60%);
  }
  .wrap { position: absolute; inset: 56px 64px; display: flex; flex-direction: column; }
  .brand { display: flex; align-items: center; gap: 14px; font-size: 30px; font-weight: 700; letter-spacing: -.5px; }
  .main { flex: 1; display: flex; align-items: center; gap: 56px; }
  .text { flex: 1; min-width: 0; }
  .kicker { color: #c6f36b; font-size: 24px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px; }
  h1 { margin-top: 14px; font-size: ${input.title.length > 46 ? 48 : 60}px; line-height: 1.08; font-weight: 800; letter-spacing: -1.5px;
       display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
  .sub { margin-top: 16px; font-size: 26px; line-height: 1.35; color: #a9b0c2;
         display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
  ul { list-style: none; display: flex; flex-wrap: wrap; gap: 12px; margin-top: 26px; }
  li { display: flex; align-items: center; gap: 10px; font-size: 24px; padding: 8px 16px; border-radius: 999px; background: rgba(255,255,255,.06); }
  li i { width: 14px; height: 14px; border-radius: 50%; display: inline-block; }
  .score { flex: none; display: flex; flex-direction: column; align-items: center; gap: 18px; }
  .ring { position: relative; width: 236px; height: 236px; }
  .value { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .value b { font-size: 86px; font-weight: 800; letter-spacing: -3px; line-height: 1; }
  .value span { font-size: 20px; color: #8b93a7; margin-top: 4px; }
  .grade { width: 64px; height: 64px; border-radius: 18px; color: #07090d;
           font-size: 38px; font-weight: 800; display: flex; align-items: center; justify-content: center; }
  .after { margin-top: 22px; font-size: 26px; color: #cfd4df; display: flex; align-items: baseline; gap: 10px; }
  .after b { font-size: 40px; font-weight: 800; }
  .after i { font-style: normal; font-weight: 800; color: #a9b0c2; }
  .foot { font-size: 21px; color: #8b93a7; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="brand">
      <svg width="44" height="44" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#151922"/><path d="M12 48h40L12 26z" fill="#c6f36b"/><circle cx="44" cy="20" r="6" fill="#a78bfa"/></svg>
      rampa
    </div>
    <div class="main">
      <div class="text">
        <p class="kicker">${e(clip(input.kicker, 60))}</p>
        <h1>${e(clip(input.title, 110))}</h1>
        ${input.subtitle ? `<p class="sub">${e(clip(input.subtitle, 140))}</p>` : ""}
        ${chips ? `<ul>${chips}</ul>` : ""}
        ${after}
      </div>
      ${ring}
    </div>
    <p class="foot"><span>${e(clip(input.footer, 90))}</span><span>github.com/Pedros178/rampa</span></p>
  </div>
</body>
</html>`;
}

/** Dirección corta para mostrar: dominio sin «www.» y ruta si no es la raíz. */
export function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    // host incluye el puerto si no es el de siempre.
    return u.host.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname);
  } catch {
    return url;
  }
}

export function reportCardInput(r: AuditReport): CardInput {
  const date = new Intl.DateTimeFormat(r.lang, { dateStyle: "long" }).format(new Date(r.createdAt));
  return {
    lang: r.lang,
    kicker: r.lang === "es" ? "Informe de accesibilidad" : "Accessibility report",
    title: r.title || shortUrl(r.url),
    // Sin título propio, la dirección ya es el título: no se repite.
    subtitle: r.title ? shortUrl(r.url) : undefined,
    score: { before: r.scoreBefore.value, gradeBefore: r.scoreBefore.grade, after: r.scoreAfter.value, gradeAfter: r.scoreAfter.grade },
    counts: r.scoreBefore.counts,
    footer: r.lang === "es" ? `Auditado el ${date}` : `Audited on ${date}`,
  };
}

/** Dibuja la tarjeta en un contexto aparte: sin JavaScript, sin red, sin nada del sitio auditado. */
export async function renderCard(browser: Browser, input: CardInput): Promise<Buffer> {
  const context = await browser.newContext({
    viewport: { width: CARD_WIDTH, height: CARD_HEIGHT },
    deviceScaleFactor: 1,
    javaScriptEnabled: false,
    offline: true,
    serviceWorkers: "block",
  });
  try {
    const page = await context.newPage();
    await page.route("**/*", (route) => route.abort());
    await page.setContent(cardHtml(input), { waitUntil: "load", timeout: 10_000 });
    return await page.screenshot({ type: "png", timeout: 10_000 });
  } finally {
    await context.close().catch(() => undefined);
  }
}
