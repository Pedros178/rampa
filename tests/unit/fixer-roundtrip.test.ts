/**
 * De punta a punta y sin IA: auditar una copia de la tienda de demostración, corregir su código
 * fuente con `fixRepo` y volver a auditarla. Las barreras con arreglo seguro deben desaparecer de verdad.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "../../server/src/config";
import { fixRepo } from "../../server/src/fixer/index";
import { auditTarget } from "../../server/src/headless/run";
import { closeBrowser } from "../../server/src/lib/browser";

let tmp = "";
let site = "";

beforeAll(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "rampa-fix-"));
  site = path.join(tmp, "sitio");
  // Solo la tienda original (sin las versiones corregidas de las subcarpetas).
  await fs.mkdir(site, { recursive: true });
  for (const f of ["index.html", "styles.css", "img"]) await fs.cp(path.resolve("server/demo-site", f), path.join(site, f), { recursive: true });
  config.dataDir = path.join(tmp, "data");
});

afterAll(async () => {
  await closeBrowser();
  await fs.rm(tmp, { recursive: true, force: true });
});

describe("auditar → corregir el código → volver a auditar", () => {
  it("sube el puntaje y quita las barreras corregidas", async () => {
    const before = await auditTarget(site, { lang: "es", useAI: false, allowPrivate: true });
    const fixed = await fixRepo(before, site);
    expect(fixed.files.sort()).toEqual(["index.html", "styles.css"]);

    const after = await auditTarget(site, { lang: "es", useAI: false, allowPrivate: true });
    const remaining = new Set(after.issues.map((i) => i.id));
    for (const id of ["html-has-lang", "document-title", "meta-viewport", "color-contrast", "tabindex", "rampa-focus-visible", "rampa-keyboard-unreachable", "rampa-reflow", "rampa-text-spacing", "link-in-text-block"]) {
      expect(remaining.has(id), id).toBe(false);
    }
    // Lo que necesita criterio humano sigue ahí, y el resumen lo dice.
    expect(remaining.has("image-alt")).toBe(true);
    expect(fixed.pending.map((p) => p.issue.id)).toContain("image-alt");
    expect(after.scoreBefore.value).toBeGreaterThan(before.scoreBefore.value + 20);
  }, 180_000);
});
