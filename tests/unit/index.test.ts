/** El índice público: estadísticas, corrida con auditorías simuladas y conjuntos de sitios incluidos. */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuditReport, IndexEntry } from "../../shared/types";
import { config } from "../../server/src/config";
import { computeStats, readIndex, runIndex } from "../../server/src/index/runner";
import { loadSets, type IndexSet } from "../../server/src/index/sets";

let tmp = "";
beforeAll(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "rampa-index-"));
  config.dataDir = tmp;
});
afterAll(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

const entry = (name: string, score: number, grade: IndexEntry["grade"], barriers: string[], kb: "success" | "blocked" = "success"): IndexEntry => ({
  name,
  url: `https://${name}.example/`,
  ok: true,
  score,
  grade,
  barriers: barriers.map((id) => ({ id, title: id.toUpperCase(), impact: "serious" })),
  keyboardOutcome: kb,
  auditedAt: "2026-12-01T00:00:00.000Z",
});

describe("estadísticas del índice", () => {
  it("promedio, mediana, calificaciones y barreras más comunes", () => {
    const stats = computeStats([
      entry("a", 95, "A", ["contrast"]),
      entry("b", 40, "D", ["contrast", "alt", "alt"], "blocked"),
      entry("c", 10, "F", ["alt", "contrast", "lang"], "blocked"),
      { name: "d", url: "https://d.example/", ok: false, error: "x", auditedAt: "2026-12-01T00:00:00.000Z" },
    ]);
    expect(stats.audited).toBe(3);
    expect(stats.failed).toBe(1);
    expect(stats.average).toBe(48);
    expect(stats.median).toBe(40);
    expect(stats.grades).toEqual({ A: 1, B: 0, C: 0, D: 1, F: 1 });
    expect(stats.common[0]).toEqual({ id: "contrast", title: "CONTRAST", sites: 3 });
    expect(stats.common[1]).toEqual({ id: "alt", title: "ALT", sites: 2 }); // se cuenta una vez por sitio
    expect(stats.keyboardBlocked).toBe(2);
  });
});

describe("corrida del índice", () => {
  it("audita cada sitio, registra los que fallan y guarda el ranking", async () => {
    const set: IndexSet = {
      id: "prueba",
      lang: "es",
      title: { es: "Prueba", en: "Test" },
      description: { es: "x", en: "x" },
      sites: [
        { name: "Uno", url: "https://uno.example/" },
        { name: "Dos", url: "https://dos.example/" },
      ],
    };
    const progress: string[] = [];
    const result = await runIndex(set, {
      onProgress: (e, done, total) => progress.push(`${done}/${total} ${e.name} ${e.ok}`),
      audit: async (url) => {
        if (url.includes("dos")) throw new Error("getaddrinfo ENOTFOUND dos.example");
        return {
          id: "rep1234567",
          url,
          createdAt: "2026-12-01T00:00:00.000Z",
          scoreBefore: { value: 72, grade: "C", counts: { critical: 0, serious: 2, moderate: 1, minor: 0 } },
          issues: [{ id: "color-contrast", title: "Texto con poco contraste", impact: "serious" }],
          experience: { before: { outcome: "success" } },
        } as unknown as AuditReport;
      },
    });
    expect(progress).toEqual(["1/2 Uno true", "2/2 Dos false"]);
    expect(result.entries[0]).toMatchObject({ name: "Uno", ok: true, score: 72, grade: "C", reportId: "rep1234567", keyboardOutcome: "success" });
    expect(result.entries[1]).toMatchObject({ name: "Dos", ok: false });
    expect(result.entries[1].error).toMatch(/No se encontró el sitio/);
    expect(result.running).toBeUndefined();
    expect(readIndex("prueba")?.stats?.average).toBe(72);
  });
});

describe("conjuntos incluidos", () => {
  it("son válidos: la muestra local y los 32 gobiernos estatales", () => {
    const sets = loadSets(path.resolve("server/index-sets"));
    const ids = sets.map((s) => s.id);
    expect(ids).toContain("muestra");
    expect(ids).toContain("mx-estados");
    expect(sets.find((s) => s.id === "mx-estados")!.sites).toHaveLength(32);
    for (const s of sets) for (const site of s.sites) expect(site.url).toMatch(/^(demo(:\/.*)?|https:\/\/[a-z0-9.-]+\/)$/);
  });
});
