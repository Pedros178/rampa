import { createApp } from "./app.js";
import { config } from "./config.js";
import { readIndex, runIndex } from "./index/runner.js";
import { getSet } from "./index/sets.js";
import { closeBrowser, getBrowser } from "./lib/browser.js";

const { app } = createApp();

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

async function shutdown(): Promise<void> {
  server.close();
  await closeBrowser();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
