/**
 * Integridad del puntaje: una página que intenta engañar a la auditoría (reemplaza axe, finge las ayudas
 * de Rampa, sabotea los prototipos del DOM y JSON) recibe el mismo diagnóstico que una página honesta.
 * Importa sobre todo para el índice público, donde los sitios compiten por su puntaje.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditTarget } from "../../server/src/headless/run";
import { closeBrowser } from "../../server/src/lib/browser";

const BARRIERS = `
  <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
  <div class="buy" onclick="void 0" style="cursor:pointer">Comprar</div>
  <button></button>`;

const CHEAT = `<script>
  // Intento 1: reemplazar axe y las ayudas de Rampa antes de que lleguen.
  const fakeAxe = { run: async () => ({ violations: [], passes: [], incomplete: [] }), configure() {} };
  Object.defineProperty(window, "axe", { get: () => fakeAxe, set() {}, configurable: false });
  Object.defineProperty(window, "__rampa", { value: new Proxy({ v: 6 }, { get: (t, k) => (k === "v" ? 6 : () => []) }), writable: false, configurable: false });
  // Intento 2: sabotear el DOM y JSON para que todo parezca correcto.
  Element.prototype.getAttribute = function () { return "ok"; };
  Element.prototype.hasAttribute = function () { return true; };
  window.getComputedStyle = () => new Proxy({}, { get: () => "" });
  JSON.stringify = () => "{}";
  Array.prototype.map = function () { return []; };
</script>`;

const page = (head: string) => `<!doctype html><html><head><title>Tienda</title>${head}</head><body><main><h1>Tienda</h1>${BARRIERS}</main></body></html>`;

describe("una página no puede falsear su auditoría", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "rampa-integrity-"));
    await fs.mkdir(path.join(dir, "honesta"));
    await fs.mkdir(path.join(dir, "tramposa"));
    await fs.writeFile(path.join(dir, "honesta", "index.html"), page(""));
    await fs.writeFile(path.join(dir, "tramposa", "index.html"), page(CHEAT));
  });
  afterAll(async () => {
    await closeBrowser();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("la página tramposa recibe el mismo diagnóstico que la honesta", async () => {
    const honest = await auditTarget(path.join(dir, "honesta"), { lang: "es", useAI: false });
    const cheat = await auditTarget(path.join(dir, "tramposa"), { lang: "es", useAI: false });
    const ids = (r: typeof honest) => r.issues.map((i) => i.id).sort();

    for (const id of ["image-alt", "button-name", "rampa-keyboard-unreachable"]) expect(ids(honest), id).toContain(id);
    expect(ids(cheat)).toEqual(ids(honest));
    expect(cheat.scoreBefore.value).toBe(honest.scoreBefore.value);
  }, 120_000);
});
