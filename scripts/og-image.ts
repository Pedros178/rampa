/**
 * Genera client/public/og.png: la vista previa de la portada al compartir el enlace de Rampa.
 * Uso: npx tsx scripts/og-image.ts [--sample ruta.png]  (con --sample dibuja además una tarjeta de informe de ejemplo)
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { renderCard } from "../server/src/lib/card.js";

const browser = await chromium.launch();
try {
  const home = await renderCard(browser, {
    lang: "es",
    kicker: "Auditoría de accesibilidad con IA",
    title: "¿Todo el mundo puede usar tu sitio?",
    subtitle: "Rampa lo recorre como una persona ciega, sin mouse o con baja visión, y te da las correcciones listas.",
    tags: ["Lector de pantalla", "Solo teclado", "Baja visión", "Daltonismo", "Zoom al 400 %", "Lectura fácil"],
    footer: "Gratis y de código abierto",
  });
  const out = path.resolve("client/public/og.png");
  fs.writeFileSync(out, home);
  console.log(`${out} (${home.length} bytes)`);

  const i = process.argv.indexOf("--sample");
  if (i > 0 && process.argv[i + 1]) {
    const sample = await renderCard(browser, {
      lang: "es",
      kicker: "Informe de accesibilidad",
      title: "Tienda Lumen <script>alert(1)</script> — muebles hechos a mano",
      subtitle: "lumen.mx/tienda",
      score: { before: 43, gradeBefore: "D", after: 92, gradeAfter: "A" },
      counts: { critical: 3, serious: 5, moderate: 2, minor: 1 },
      footer: "Auditado el 15 de diciembre de 2026",
    });
    fs.writeFileSync(process.argv[i + 1], sample);
    console.log(`${process.argv[i + 1]} (${sample.length} bytes)`);
  }
} finally {
  await browser.close();
}
