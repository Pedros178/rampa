import { describe, expect, it } from "vitest";
import type { AuditReport, Issue } from "../../shared/types";
import { actionPlan, csvCell, issuesCsv, planMarkdown, statementMarkdown } from "../../client/src/lib/exporters";
import { WCAG, wcagLabel, wcagUrl } from "../../shared/wcag";
import { forgetAll, forgetReport, HISTORY_KEY, HISTORY_MAX, keepOwnerToken, loadHistory, OWNER_KEY, OWNER_MAX, ownerToken, pageKey, previousAudit, reauditTarget, remember } from "../../client/src/lib/history";

const EVIL = "=HYPERLINK(\"https://evil.example\") @octocat #12 <img src=x onerror=alert(1)> [clic](https://evil.example)";

function issue(over: Partial<Issue>): Issue {
  return {
    id: "x",
    source: "rules",
    title: "Problema",
    impact: "moderate",
    personas: ["keyboard"],
    wcag: ["2.1.1"],
    explanation: "",
    howToFix: "Arréglalo.",
    selectors: ["#a"],
    ruleIds: ["r"],
    count: 1,
    boxes: [],
    patches: [],
    autoFixed: false,
    ...over,
  };
}

function report(over: Partial<AuditReport> = {}): AuditReport {
  return {
    id: "abcdefgh1234",
    url: "https://www.ejemplo.mx/tienda/",
    title: "Tienda",
    lang: "es",
    mode: "rules",
    createdAt: "2026-12-10T12:00:00.000Z",
    summary: "",
    scoreBefore: { value: 40, grade: "D", counts: { critical: 1, serious: 1, moderate: 1, minor: 0 } },
    scoreAfter: { value: 70, grade: "C", counts: { critical: 0, serious: 1, moderate: 0, minor: 0 } },
    issues: [
      issue({ id: "m", title: "Moderado sin arreglo", impact: "moderate" }),
      issue({ id: "c", title: "Crítico con arreglo", impact: "critical", autoFixed: true, count: 4, personas: ["keyboard", "screen_reader"] }),
      issue({ id: "s", title: EVIL, impact: "serious", howToFix: EVIL, codeAfter: "<button>Ok</button>" }),
    ],
    ...over,
  } as AuditReport;
}

describe("plan de acción", () => {
  it("separa lo que Rampa ya sabe arreglar de lo que necesita a una persona, por gravedad", () => {
    const plan = actionPlan(report());
    expect(plan.quick.map((i) => i.id)).toEqual(["c", "s"]);
    expect(plan.human.map((i) => i.id)).toEqual(["m"]);
  });

  it("la lista de tareas en Markdown neutraliza el texto del sitio y de la IA", () => {
    const md = planMarkdown(report(), "es", "https://rampa.mx/a/abcdefgh1234");
    expect(md).toContain("- [ ] **Crítico** · Crítico con arreglo (4 elementos · WCAG 2.1.1 Teclado)");
    expect(md).toContain("<https://rampa.mx/a/abcdefgh1234>");
    expect(md).not.toContain("<img");
    expect(md).not.toMatch(/(^|[^\\])\[clic\]\(/);
    expect(md).not.toMatch(/@octocat/);
    expect(md).not.toMatch(/(^|[^&])#12/);
    expect(md.indexOf("Arreglos rápidos")).toBeLessThan(md.indexOf("Necesitan revisión"));
  });

  it("sin barreras lo dice, sin inventar tareas", () => {
    expect(planMarkdown(report({ issues: [] }), "en")).toContain("found no barriers");
  });
});

describe("CSV", () => {
  it("evita la inyección de fórmulas y escapa comillas, comas y saltos de línea", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell('di "hola", adiós')).toBe('"di ""hola"", adiós"');
    expect(csvCell("dos\nlíneas")).toBe('"dos\nlíneas"');
    expect(csvCell(3)).toBe("3");
  });

  it("una fila por barrera, en orden de prioridad, con BOM para Excel", () => {
    const csv = issuesCsv(report(), "es");
    expect(csv.startsWith("﻿Prioridad,Gravedad,Problema")).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toMatch(/^1,Crítico,Crítico con arreglo,4,2\.1\.1 Teclado,/);
    // La fila con el texto malicioso nunca empieza una celda con «=».
    expect(lines[2]).not.toMatch(/(^|,)"?=/);
    expect(lines[2]).toContain(`"'=HYPERLINK(""https://evil.example"")`);
  });
});

describe("declaración de accesibilidad", () => {
  it("es un borrador honesto: parcialmente conforme, con las barreras y espacios para completar", () => {
    const md = statementMarkdown(report(), "es", { org: "Ayuntamiento <b>X</b>", reportUrl: "https://rampa.mx/a/abcdefgh1234" });
    expect(md).toContain("# Declaración de accesibilidad de ejemplo.mx/tienda/");
    expect(md).toContain("Borrador generado por Rampa");
    expect(md).toContain("**Parcialmente conforme**");
    expect(md).toContain("Ayuntamiento &lt;b&gt;X&lt;/b&gt; se compromete");
    expect(md).toContain("- Crítico con arreglo (WCAG 2.1.1 Teclado) — afecta a solo teclado, personas ciegas.");
    expect(md).toContain("[correo o formulario de contacto]");
    expect(md).toContain("Tenemos lista la corrección de 2 barreras. Una barrera necesita la revisión de una persona.");
    expect(md).not.toContain("<img");
  });

  it("sin barreras no declara conformidad: pide la evaluación manual", () => {
    const md = statementMarkdown(report({ issues: [] }), "en", { contact: "a11y@ejemplo.mx" });
    expect(md).not.toContain("Partially conformant");
    expect(md).toContain("A manual evaluation is still needed");
    // El correo lo escribe la propia persona: queda intacto para que funcione en su sitio.
    expect(md).toContain("write to us at a11y@ejemplo.mx.");
  });
});

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

describe("historial en el navegador", () => {
  it("guarda, ordena, no repite y compara con la auditoría anterior de la misma página", () => {
    const s = new MemoryStorage();
    const old = report({ id: "oldoldold123", createdAt: "2026-12-01T10:00:00.000Z", scoreBefore: { value: 11, grade: "F", counts: { critical: 3, serious: 0, moderate: 0, minor: 0 } } });
    const other = report({ id: "otherother12", url: "https://otro.mx/", createdAt: "2026-12-05T10:00:00.000Z" });
    const now = report();
    remember(old, s);
    remember(other, s);
    remember(now, s);
    remember(now, s);
    const list = loadHistory(s);
    expect(list.map((e) => e.id)).toEqual(["abcdefgh1234", "otherother12", "oldoldold123"]);
    expect(previousAudit(now, list)?.id).toBe("oldoldold123");
    expect(previousAudit(old, list)).toBeNull();
    forgetAll(s);
    expect(loadHistory(s)).toEqual([]);
  });

  it("descarta lo que no tenga la forma esperada y respeta el máximo", () => {
    const s = new MemoryStorage();
    s.setItem(HISTORY_KEY, JSON.stringify([{ id: "../../etc", url: "javascript:alert(1)" }, 42, null, { ...remember(report(), new MemoryStorage())[0], url: "javascript:alert(1)" }]));
    expect(loadHistory(s)).toEqual([]);
    s.setItem(HISTORY_KEY, "{no es json");
    expect(loadHistory(s)).toEqual([]);
    for (let i = 0; i < HISTORY_MAX + 5; i++) remember(report({ id: `id${String(i).padStart(10, "0")}`, createdAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString() }), s);
    expect(loadHistory(s)).toHaveLength(HISTORY_MAX);
    // Sin almacenamiento (bloqueado por el navegador) no falla.
    expect(loadHistory(null)).toEqual([]);
    expect(() => remember(report(), null)).not.toThrow();
  });

  it("reconoce la misma página aunque cambie www, mayúsculas o la barra final", () => {
    expect(pageKey("https://www.Ejemplo.mx/tienda/")).toBe(pageKey("https://ejemplo.mx/tienda"));
    expect(pageKey("https://ejemplo.mx/a")).not.toBe(pageKey("https://ejemplo.mx/b"));
  });

  it("sabe qué enviar para volver a auditar", () => {
    expect(reauditTarget("https://rampa.mx/demo/", "https://rampa.mx")).toBe("demo");
    expect(reauditTarget("http://localhost:3000/demo/", "http://localhost:5173")).toBe("demo");
    expect(reauditTarget("https://rampa.mx/demo/mejorada/", "https://rampa.mx")).toBeNull();
    expect(reauditTarget("https://ejemplo.mx/tienda", "https://rampa.mx")).toBe("https://ejemplo.mx/tienda");
    expect(reauditTarget("javascript:alert(1)", "https://rampa.mx")).toBeNull();
  });

  it("guarda la llave para borrar cada informe y la olvida al borrarlo", () => {
    const s = new MemoryStorage();
    const token = "A".repeat(32);
    keepOwnerToken("abcdefgh1234", token, s);
    keepOwnerToken("abcdefgh1234", undefined, s);
    keepOwnerToken("../../etc", token, s);
    keepOwnerToken("otherother12", "corta", s);
    expect(ownerToken("abcdefgh1234", s)).toBe(token);
    expect(ownerToken("otherother12", s)).toBeNull();
    remember(report(), s);
    remember(report({ id: "otherother12" }), s);
    forgetReport("abcdefgh1234", s);
    expect(ownerToken("abcdefgh1234", s)).toBeNull();
    expect(loadHistory(s).map((e) => e.id)).toEqual(["otherother12"]);
    expect(s.getItem(OWNER_KEY)).toBeNull();
    // Datos raros o demasiados: se descartan sin romper nada.
    s.setItem(OWNER_KEY, JSON.stringify([["abcdefgh1234", "<script>"], "x", null]));
    expect(ownerToken("abcdefgh1234", s)).toBeNull();
    for (let i = 0; i < OWNER_MAX + 5; i++) keepOwnerToken(`id${String(i).padStart(10, "0")}`, token, s);
    expect(JSON.parse(s.getItem(OWNER_KEY)!)).toHaveLength(OWNER_MAX);
    expect(ownerToken(`id${String(OWNER_MAX + 4).padStart(10, "0")}`, s)).toBe(token);
    expect(() => keepOwnerToken("abcdefgh1234", token, null)).not.toThrow();
  });
});

describe("catálogo WCAG 2.2", () => {
  it("tiene los 86 criterios vigentes (31 A, 24 AA, 31 AAA) y el 4.1.1 marcado como obsoleto", () => {
    const levels = Object.entries(WCAG).filter(([k]) => k !== "4.1.1").map(([, v]) => v.level);
    expect(levels).toHaveLength(86);
    expect(levels.filter((l) => l === "A")).toHaveLength(31);
    expect(levels.filter((l) => l === "AA")).toHaveLength(24);
    expect(levels.filter((l) => l === "AAA")).toHaveLength(31);
    expect(WCAG["4.1.1"]?.en).toMatch(/obsolete/);
  });

  it("da nombre y enlace oficial, y no inventa criterios", () => {
    expect(wcagLabel("2.1.1", "es")).toBe("2.1.1 Teclado");
    expect(wcagLabel("1.4.10", "en")).toBe("1.4.10 Reflow");
    expect(wcagUrl("2.5.8")).toBe("https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html");
    expect(wcagLabel("9.9.9", "es")).toBe("9.9.9");
    expect(wcagUrl("9.9.9")).toBeNull();
    expect(wcagUrl("__proto__")).toBeNull();
    expect(wcagLabel("constructor", "es")).toBe("constructor");
  });
});
