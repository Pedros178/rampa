import { vi } from "vitest";

// La configuración se lee al importar: vi.hoisted corre antes que cualquier import del archivo.
vi.hoisted(() => {
  process.env.RAMPA_TRUST_PROXY = "1";
  process.env.RAMPA_PUBLIC_URL = "";
  process.env.RAILWAY_PUBLIC_DOMAIN = "";
});

import fs from "node:fs";
import http from "node:http";
import type { Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuditReport, Issue } from "../../shared/types";
import { safeHelpUrl } from "../../server/src/audit/axe";
import { failureText } from "../../server/src/index/runner";
import { JobQueue } from "../../server/src/jobs/queue";
import { classifyLoadError, publicErrorMessage, UserFacingError } from "../../server/src/lib/errors";
import { mdText, reportMarkdown } from "../../server/src/lib/markdown";
import { clientKey, ConnectionCap, RequestLimiter } from "../../server/src/lib/rateLimit";
import { sweepReports } from "../../server/src/lib/retention";
import { fixSummaryMarkdown } from "../../server/src/fixer/summary";

describe("clientKey (límites por visitante)", () => {
  it("cuenta IPv4 por dirección, también si llega mapeada en IPv6", () => {
    expect(clientKey("203.0.113.7")).toBe("203.0.113.7");
    expect(clientKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("agrupa IPv6 por su /64 para que rotar direcciones no salte el límite", () => {
    const a = clientKey("2001:db8:abcd:12::1");
    const b = clientKey("2001:db8:abcd:12:ffff:eeee:dddd:cccc");
    const c = clientKey("2001:0db8:abcd:0012:0:0:0:99");
    expect(a).toBe("2001:db8:abcd:12::/64");
    expect(b).toBe(a);
    expect(c).toBe(a);
    expect(clientKey("2001:db8:abcd:13::1")).not.toBe(a);
    expect(clientKey("[2001:db8:abcd:12::5]")).toBe(a);
    expect(clientKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
    expect(clientKey("::1")).toBe("0:0:0:0::/64");
  });

  it("no inventa claves para basura", () => {
    expect(clientKey(undefined)).toBe("unknown");
    expect(clientKey("no-es-ip")).toBe("unknown");
  });
});

describe("RequestLimiter y ConnectionCap", () => {
  it("deja pasar el cupo por minuto y luego pide esperar", () => {
    const limiter = new RequestLimiter(3, 60_000);
    const t0 = 1_000_000_020_000;
    expect([limiter.hit("a", t0), limiter.hit("a", t0), limiter.hit("a", t0)]).toEqual([0, 0, 0]);
    const wait = limiter.hit("a", t0);
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(60);
    expect(limiter.hit("b", t0)).toBe(0); // otro visitante, su propio cupo
    // Dos ventanas después, todo olvidado.
    expect(limiter.hit("a", t0 + 120_000)).toBe(0);
  });

  it("limita las conexiones en vivo por visitante y en total, y libera una sola vez", () => {
    const cap = new ConnectionCap(2, 3);
    const r1 = cap.acquire("a");
    const r2 = cap.acquire("a");
    expect(r1 && r2).toBeTruthy();
    expect(cap.acquire("a")).toBeNull();
    const r3 = cap.acquire("b");
    expect(r3).toBeTruthy();
    expect(cap.acquire("c")).toBeNull(); // tope global
    r1!();
    r1!(); // liberar dos veces no regala cupo
    expect(cap.size).toBe(2);
    expect(cap.acquire("c")).toBeTruthy();
    expect(cap.acquire("d")).toBeNull();
  });
});

describe("mensajes de error públicos", () => {
  it("clasifica los fallos de carga sin copiar el texto interno", () => {
    expect(classifyLoadError("page.goto: net::ERR_NAME_NOT_RESOLVED at https://x.invalid/")).toBe("not_found");
    expect(classifyLoadError("net::ERR_TUNNEL_CONNECTION_FAILED at http://10.0.0.1/")).toBe("blocked");
    expect(classifyLoadError("page.goto: Timeout 25000ms exceeded.")).toBe("timeout");
    expect(classifyLoadError("net::ERR_CERT_AUTHORITY_INVALID")).toBe("tls");
    expect(classifyLoadError("net::ERR_CONNECTION_REFUSED")).toBe("refused");
    expect(classifyLoadError("Download is starting")).toBe("download");
  });

  it("solo muestra el mensaje de errores pensados para el público", () => {
    const internal = new Error("ENOENT: no such file or directory, open '/app/data/secret/x.json'");
    expect(publicErrorMessage(internal, "es")).not.toContain("/app");
    expect(publicErrorMessage(new UserFacingError("La página tardó demasiado en cargar.", "load_timeout"), "es")).toBe(
      "La página tardó demasiado en cargar.",
    );
    expect(failureText(internal, "es")).not.toContain("/app");
    expect(failureText(new Error("page.goto: net::ERR_NAME_NOT_RESOLVED"), "es")).toMatch(/No se encontró/);
  });
});

describe("enlaces y Markdown", () => {
  it("solo enlaza a la documentación oficial de axe por https", () => {
    expect(safeHelpUrl("https://dequeuniversity.com/rules/axe/4.14/image-alt?application=axeAPI")).toMatch(/^https:\/\/dequeuniversity\.com\//);
    expect(safeHelpUrl("javascript:alert(1)")).toBe("");
    expect(safeHelpUrl("http://dequeuniversity.com/rules")).toBe("");
    expect(safeHelpUrl("https://dequeuniversity.com.evil.example/rules")).toBe("");
    expect(safeHelpUrl("https://user:pw@dequeuniversity.com/")).toBe("");
    expect(safeHelpUrl(42)).toBe("");
  });

  const evil = "Mira @octocat y #12 <img src=x onerror=alert(1)> [clic](https://phish.example) ![p](https://t.example/p.gif)";
  const issue = (over: Partial<Issue> = {}): Issue =>
    ({
      id: "image-alt",
      source: "axe",
      title: evil,
      explanation: evil,
      howToFix: evil,
      impact: "serious",
      wcag: ["1.1.1"],
      personas: ["blind"],
      count: 1,
      examples: [],
      autoFixed: false,
      codeAfter: 'antes\n```\n<script>alert(1)</script>\n```\ndespués',
      ...over,
    }) as Issue;
  const report = {
    id: "abcdefgh12345",
    url: "https://ejemplo.mx/",
    lang: "es",
    mode: "ai",
    createdAt: "2026-12-01T00:00:00.000Z",
    summary: evil,
    scoreBefore: { value: 40, grade: "D", counts: { critical: 0, serious: 1, moderate: 0, minor: 0 } },
    scoreAfter: { value: 80, grade: "B", counts: { critical: 0, serious: 0, moderate: 0, minor: 0 } },
    issues: [issue()],
  } as unknown as AuditReport;

  const assertNeutral = (md: string) => {
    expect(md).not.toMatch(/@octocat/); // la mención queda rota con un espacio de ancho cero
    expect(md).not.toMatch(/(^|[^&])#12/);
    expect(md).not.toContain("<img");
    expect(md).not.toMatch(/(^|[^\\])\[clic\]\(/);
    expect(md).not.toMatch(/(^|[^\\])!\[p\]\(/);
  };

  it("neutraliza menciones, referencias, HTML y enlaces del texto no confiable", () => {
    const t = mdText(evil);
    expect(t).toContain("@​octocat");
    expect(t).toContain("&lt;img");
    assertNeutral(t);
  });

  it("el informe en Markdown no deja escapar nada del sitio ni de la IA", () => {
    const md = reportMarkdown(report);
    assertNeutral(md);
    // El bloque de código del arreglo usa una cerca más larga que las comillas del contenido.
    // (dentro de un bloque de código, «<script>» es solo texto: GitHub no lo ejecuta)
    expect(md).toContain("````\nantes\n```\n<script>alert(1)</script>\n```\ndespués\n````");
    expect(md).toContain("<https://ejemplo.mx/>");
  });

  it("el texto del pull request tampoco", () => {
    const md = fixSummaryMarkdown(
      report,
      [{ issueId: "image-alt", file: "src/x`y.html", summary: evil, origin: "ai" } as never],
      [{ issue: issue(), reason: "not_found" } as never],
    );
    assertNeutral(md);
    expect(md).toContain("``src/x`y.html``");
  });
});

describe("retención de informes", () => {
  const DAY = 24 * 60 * 60 * 1000;
  let dir = "";

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "rampa-retention-"));
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  function report(id: string, ageDays: number, complete = true) {
    const d = path.join(dir, "reports", id);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "page-before.jpg"), "x");
    const when = new Date(Date.now() - ageDays * DAY);
    if (complete) {
      fs.writeFileSync(path.join(d, "report.json"), "{}");
      fs.utimesSync(path.join(d, "report.json"), when, when);
    }
    fs.utimesSync(d, when, when);
  }

  it("borra lo viejo y lo incompleto, conserva lo reciente y lo que usa el índice", async () => {
    report("viejo0000001", 40);
    report("reciente0001", 2);
    report("parcialviejo", 1, false);
    report("parcialnuevo", 0, false);
    report("enindice0001", 90);
    fs.mkdirSync(path.join(dir, "index"), { recursive: true });
    fs.writeFileSync(path.join(dir, "index", "muestra.json"), JSON.stringify({ entries: [{ reportId: "enindice0001" }] }));
    fs.writeFileSync(path.join(dir, "index", "roto.json"), "{ a medio escribir");
    // Nombres que no son informes y enlaces simbólicos: nunca se tocan.
    fs.mkdirSync(path.join(dir, "reports", "..raro"), { recursive: true });
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "rampa-outside-"));
    fs.writeFileSync(path.join(outside, "keep.txt"), "no me borres");
    fs.symlinkSync(outside, path.join(dir, "reports", "enlace000001"));
    const old = new Date(Date.now() - 400 * DAY);
    fs.lutimesSync(path.join(dir, "reports", "enlace000001"), old, old);

    const r = await sweepReports({ dataDir: dir, maxAgeDays: 30, maxReports: 0 });
    expect(r.removed.sort()).toEqual(["parcialviejo", "viejo0000001"]);
    const left = fs.readdirSync(path.join(dir, "reports")).sort();
    expect(left).toEqual(["..raro", "enindice0001", "enlace000001", "parcialnuevo", "reciente0001"]);
    expect(fs.readFileSync(path.join(outside, "keep.txt"), "utf8")).toBe("no me borres");
    fs.rmSync(outside, { recursive: true, force: true });
  });

  it("con un tope, borra primero los más viejos", async () => {
    report("tope00000001", 5);
    report("tope00000002", 4);
    report("tope00000003", 3);
    const r = await sweepReports({ dataDir: dir, maxAgeDays: 0, maxReports: 2 });
    // Quedan los dos más nuevos de los terminados (reciente0001 tiene 2 días, tope3 tiene 3).
    expect(r.removed.sort()).toEqual(["tope00000001", "tope00000002"]);
  });
});

describe("cola: apagado ordenado", () => {
  it("avisa a los que esperaban y deja de aceptar trabajos", async () => {
    const q = new JobQueue(0, 10);
    const job = q.enqueue("espera000001", async () => undefined, "es");
    await q.drain(100);
    expect(job.status).toBe("error");
    expect(job.history.at(-1)).toMatchObject({ type: "error", message: expect.stringMatching(/reiniciando/) });
    expect(q.isFull()).toBe(true);
  });
});

describe("servidor HTTP endurecido", () => {
  let server: Server;
  let base = "";
  let queue: JobQueue;
  let dataDir = "";
  let savedDataDir = "";

  beforeAll(async () => {
    const { createApp } = await import("../../server/src/app");
    const { config } = await import("../../server/src/config");
    savedDataDir = config.dataDir;
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "rampa-http-"));
    config.dataDir = dataDir;
    // Cola sin trabajadores: nada abre un navegador.
    queue = new JobQueue(0, 100);
    const { app } = createApp({ queue, requests: new RequestLimiter(40), streams: new ConnectionCap(1, 5) });
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(async () => {
    const { config } = await import("../../server/src/config");
    config.dataDir = savedDataDir;
    fs.rmSync(dataDir, { recursive: true, force: true });
    server.closeAllConnections();
    return new Promise<void>((r) => server.close(() => r()));
  });

  it("expone la versión en la salud y la configuración", async () => {
    const health = (await (await fetch(`${base}/api/health`)).json()) as { version: string };
    expect(health.version).toMatch(/^\d+\.\d+\.\d+/);
    const cfg = (await (await fetch(`${base}/api/config`)).json()) as { version: string };
    expect(cfg.version).toBe(health.version);
  });

  describe("borrar un informe", () => {
    const create = async (ip: string) => {
      const res = await fetch(`${base}/api/audits`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
        body: JSON.stringify({ url: "demo", lang: "es", useAI: false }),
      });
      expect(res.status).toBe(202);
      return (await res.json()) as { id: string; deleteToken?: string };
    };
    const remove = (id: string, token?: string) =>
      fetch(`${base}/api/reports/${id}`, { method: "DELETE", headers: token ? { authorization: `Bearer ${token}` } : {} });
    const finish = (id: string) => {
      // Simula que la auditoría terminó: hay informe y la tarea quedó «hecha».
      fs.writeFileSync(path.join(dataDir, "reports", id, "report.json"), "{}");
      fs.writeFileSync(path.join(dataDir, "reports", id, "shot-1.jpg"), "x");
      queue.get(id)!.status = "done";
    };

    it("quien crea la auditoría recibe una llave; en disco solo queda su huella", async () => {
      const { id, deleteToken } = await create("198.51.100.40");
      expect(deleteToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
      const stored = fs.readFileSync(path.join(dataDir, "reports", id, "owner.sha256"), "utf8");
      expect(stored).toMatch(/^[0-9a-f]{64}$/);
      expect(stored).not.toContain(deleteToken!);
      // La huella nunca se sirve como recurso del informe.
      expect((await fetch(`${base}/api/reports/${id}/assets/owner.sha256`)).status).toBe(404);
    });

    it("no se puede borrar mientras la auditoría está en curso", async () => {
      const { id, deleteToken } = await create("198.51.100.41");
      expect((await remove(id, deleteToken)).status).toBe(409);
      expect(fs.existsSync(path.join(dataDir, "reports", id))).toBe(true);
    });

    it("sin llave o con otra llave: 403; con la suya: 204 y desaparece todo", async () => {
      const a = await create("198.51.100.42");
      const b = await create("198.51.100.43");
      finish(a.id);
      expect((await remove(a.id)).status).toBe(403);
      expect((await remove(a.id, b.deleteToken)).status).toBe(403);
      expect((await remove(a.id, "x".repeat(32))).status).toBe(403);
      expect((await fetch(`${base}/api/reports/${a.id}`)).status).toBe(200);
      const ok = await remove(a.id, a.deleteToken);
      expect(ok.status).toBe(204);
      expect(fs.existsSync(path.join(dataDir, "reports", a.id))).toBe(false);
      expect((await fetch(`${base}/api/reports/${a.id}`)).status).toBe(404);
      expect(queue.get(a.id)).toBeUndefined();
      expect((await remove(a.id, a.deleteToken)).status).toBe(404);
    });

    it("los informes sin dueño (los del índice) no se pueden borrar", async () => {
      const id = "indexrep01";
      fs.mkdirSync(path.join(dataDir, "reports", id), { recursive: true });
      fs.writeFileSync(path.join(dataDir, "reports", id, "report.json"), "{}");
      expect((await remove(id, "a".repeat(32))).status).toBe(403);
      expect(fs.existsSync(path.join(dataDir, "reports", id, "report.json"))).toBe(true);
      expect((await remove("../etc", "a".repeat(32))).status).toBe(404);
    });
  });

  it("manda las cabeceras de seguridad", async () => {
    const res = await fetch(`${base}/api/health`);
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("content-security-policy")).toContain("object-src 'none'");
    expect(res.headers.get("permissions-policy")).toContain("camera=()");
    expect(res.headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(res.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-powered-by")).toBeNull();
    // Sin https no hay HSTS; detrás de un proxy https, sí.
    expect(res.headers.get("strict-transport-security")).toBeNull();
    const secure = await fetch(`${base}/api/health`, { headers: { "x-forwarded-proto": "https" } });
    expect(secure.headers.get("strict-transport-security")).toMatch(/max-age=31536000/);
  });

  it("la insignia se puede incrustar en otros sitios, los informes no se indexan", async () => {
    const badge = await fetch(`${base}/api/reports/noexiste123/badge.svg`);
    expect(badge.headers.get("cross-origin-resource-policy")).toBe("cross-origin");
    expect(badge.headers.get("content-security-policy")).toContain("default-src 'none'");
    const rep = await fetch(`${base}/api/reports/noexiste123`);
    expect(rep.headers.get("x-robots-tag")).toContain("noindex");
  });

  it("responde 400 (no 500) a un JSON mal formado", async () => {
    const res = await fetch(`${base}/api/audits`, { method: "POST", headers: { "content-type": "application/json" }, body: "{ roto" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_request" });
  });

  it("no refleja una cabecera Host inventada en la dirección de la demo", async () => {
    const body = JSON.stringify({ url: "demo", lang: "es", useAI: false });
    const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = http.request(
        `${base}/api/audits`,
        { method: "POST", headers: { host: "evil.example/<x>", "content-type": "application/json", "content-length": Buffer.byteLength(body), "x-forwarded-for": "198.51.100.9" } },
        (r) => {
          let data = "";
          r.on("data", (c) => (data += c));
          r.on("end", () => resolve({ status: r.statusCode ?? 0, body: data }));
        },
      );
      req.on("error", reject);
      req.end(body);
    });
    expect(res.status).toBe(202);
    const { id } = JSON.parse(res.body) as { id: string };
    const meta = queue.get(id)!.history.find((e) => e.type === "meta") as { url: string };
    expect(meta.url).not.toContain("evil");
    expect(meta.url).toMatch(/^http:\/\/localhost:\d+\/demo\/$/);
  });

  it("limita las conexiones en vivo por visitante", async () => {
    const res = await fetch(`${base}/api/audits`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.20" },
      body: JSON.stringify({ url: "demo", lang: "es", useAI: false }),
    });
    const { id } = (await res.json()) as { id: string };
    const first = new AbortController();
    const open = await fetch(`${base}/api/audits/${id}/events`, { headers: { "x-forwarded-for": "198.51.100.20" }, signal: first.signal });
    expect(open.status).toBe(200);
    const second = await fetch(`${base}/api/audits/${id}/events`, { headers: { "x-forwarded-for": "198.51.100.20" } });
    expect(second.status).toBe(429);
    expect(second.headers.get("retry-after")).toBeTruthy();
    // Otro visitante sí puede conectarse.
    const other = new AbortController();
    const otherRes = await fetch(`${base}/api/audits/${id}/events`, { headers: { "x-forwarded-for": "198.51.100.21" }, signal: other.signal });
    expect(otherRes.status).toBe(200);
    other.abort();
    // Al cerrar la primera, el cupo vuelve.
    first.abort();
    await new Promise((r) => setTimeout(r, 100));
    const again = new AbortController();
    const third = await fetch(`${base}/api/audits/${id}/events`, { headers: { "x-forwarded-for": "198.51.100.20" }, signal: again.signal });
    expect(third.status).toBe(200);
    again.abort();
  });

  it("pone un límite general de peticiones por minuto (las imágenes no cuentan)", async () => {
    const ip = { "x-forwarded-for": "2001:db8:1:2::1" };
    for (let i = 0; i < 40; i++) await fetch(`${base}/api/reports/noexiste123/assets/x.jpg`, { headers: ip });
    const responses: Response[] = [];
    for (let i = 0; i < 41; i++) {
      // Rotar dentro del mismo /64 no sirve para saltarse el límite.
      responses.push(await fetch(`${base}/api/config`, { headers: { "x-forwarded-for": `2001:db8:1:2::${i + 2}` } }));
    }
    expect(responses.slice(0, 40).every((r) => r.status === 200)).toBe(true);
    expect(responses[40].status).toBe(429);
    expect(Number(responses[40].headers.get("retry-after"))).toBeGreaterThan(0);
    // La salud siempre responde (para el monitor de la plataforma).
    expect((await fetch(`${base}/api/health`, { headers: ip })).status).toBe(200);
  });
});
