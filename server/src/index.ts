import { createApp } from "./app.js";
import { config } from "./config.js";
import { readIndex, runIndex } from "./index/runner.js";
import { getSet } from "./index/sets.js";
import { closeBrowser, getBrowser } from "./lib/browser.js";
import { sweepReports } from "./lib/retention.js";

const { app, queue } = createApp();

const server = app.listen(config.port, () => {
  const mode = config.ai.apiKeyPresent ? `IA activada (${config.ai.model}, esfuerzo ${config.ai.effort})` : "modo reglas (sin ANTHROPIC_API_KEY ni RAMPA_AI=1)";
  console.log(`Rampa escuchando en http://localhost:${config.port} — ${mode}`);
  // Precalentamos el navegador para que la primera auditoría empiece rápido.
  void getBrowser().catch((err) => console.error("No se pudo iniciar Chromium:", err));
  // La muestra del índice público (la tienda de demostración en tres versiones) se audita sola, sin salir a internet.
  const sample = getSet("muestra");
  if (config.indexAutorun && sample && !readIndex(sample.id)) {
    setTimeout(() => {
      void runIndex(sample)
        .then((r) => console.log(`Índice «${sample.id}» listo: ${r.stats?.audited ?? 0} sitios auditados.`))
        .catch((err) => console.error("No se pudo generar la muestra del índice:", err));
    }, 2000).unref();
  }
});

// Contra conexiones lentas a propósito (slowloris): las cabeceras y el cuerpo deben llegar rápido.
// No afecta a las conexiones en vivo (SSE): el límite es para recibir la petición, no para responder.
server.headersTimeout = 20_000;
server.requestTimeout = 30_000;

// Retención: los informes viejos se borran solos (los que usa el índice público se conservan).
function sweep(): void {
  void sweepReports({ dataDir: config.dataDir, maxAgeDays: config.retentionDays, maxReports: config.maxReports })
    .then((r) => {
      if (r.removed.length) console.log(`Retención: ${r.removed.length} informes borrados, ${r.kept} conservados.`);
    })
    .catch((err) => console.error("Retención:", err));
}
setTimeout(sweep, 15_000).unref();
setInterval(sweep, 6 * 60 * 60 * 1000).unref();

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(`${signal}: cerrando con orden (esperando hasta ${config.shutdownGraceMs / 1000} s a las auditorías en curso)…`);
  server.close();
  await queue.drain(config.shutdownGraceMs);
  server.closeAllConnections();
  await closeBrowser();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
