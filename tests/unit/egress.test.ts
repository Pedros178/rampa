/**
 * El proxy de salida: aunque el filtro de Playwright fuera engañado (por ejemplo con DNS rebinding),
 * el navegador no puede llegar a servicios internos, usar métodos de escritura ni descargar sin límite.
 */
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditSession } from "../../server/src/audit/session";
import { AssetStore } from "../../server/src/lib/assets";
import { EgressProxy, parseAuthority } from "../../server/src/lib/egress";
import { NetGuard } from "../../server/src/lib/netguard";

interface TestServer {
  port: number;
  hits: string[];
  close(): Promise<void>;
}

async function serve(body: string, contentType = "text/html"): Promise<TestServer> {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`);
    res.writeHead(200, { "Content-Type": contentType });
    res.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  return {
    port: (server.address() as net.AddressInfo).port,
    hits,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** Pide algo a través del proxy como lo haría un navegador (forma absoluta de la URL). */
function viaProxy(proxyPort: number, url: string, method = "GET"): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: proxyPort, method, path: url, headers: { host: new URL(url).host } }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

/** Abre un túnel CONNECT y devuelve la primera línea de respuesta del proxy. */
function connect(proxyPort: number, authority: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const s = net.connect(proxyPort, "127.0.0.1", () => s.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`));
    s.once("data", (d) => {
      resolve(d.toString().split("\r\n")[0]);
      s.destroy();
    });
    s.on("error", reject);
  });
}

describe("NetGuard.pin (IP fijada por auditoría)", () => {
  it("usa siempre la primera resolución: un DNS que cambia de respuesta no sirve", async () => {
    let calls = 0;
    const guard = new NetGuard({ resolver: async () => (calls++ === 0 ? ["93.184.216.34"] : ["127.0.0.1"]) });
    expect(await guard.pin("rebind.example", 443)).toBe("93.184.216.34");
    expect(await guard.pin("rebind.example", 443)).toBe("93.184.216.34");
    expect(await guard.pin("REBIND.example", 443)).toBe("93.184.216.34");
    expect(calls).toBe(1);
  });

  it("rechaza nombres que resuelven a cualquier dirección privada y las IP privadas escritas a mano", async () => {
    const guard = new NetGuard({ resolver: async (h) => (h === "mixed.example" ? ["8.8.8.8", "10.0.0.2"] : ["169.254.169.254"]) });
    expect(await guard.pin("mixed.example", 443)).toBeNull();
    expect(await guard.pin("metadata.example", 80)).toBeNull();
    expect(await guard.pin("169.254.169.254", 80)).toBeNull();
    expect(await guard.pin("::ffff:7f00:1", 80)).toBeNull();
    expect(await guard.pin("localhost", 80)).toBeNull();
  });

  it("solo deja el puerto exacto del sitio de demostración en loopback", async () => {
    const guard = new NetGuard({ allowLoopbackPort: 4100, resolver: async () => ["127.0.0.1"] });
    expect(await guard.pin("127.0.0.1", 4100)).toBe("127.0.0.1");
    expect(await guard.pin("127.0.0.1", 6379)).toBeNull();
    expect(await guard.pin("localhost", 22)).toBeNull();
  });
});

describe("EgressProxy", () => {
  let page: TestServer;
  let internal: TestServer;

  beforeAll(async () => {
    page = await serve("<h1>ok</h1>");
    internal = await serve("secreto interno");
  });
  afterAll(async () => {
    await page.close();
    await internal.close();
  });

  it("reenvía lo permitido y bloquea servicios internos, métodos de escritura y puertos raros", async () => {
    const proxy = await EgressProxy.start({ guard: new NetGuard({ allowLoopbackPort: page.port }), extraPorts: [page.port] });
    try {
      expect(await viaProxy(proxy.port, `http://127.0.0.1:${page.port}/`)).toEqual({ status: 200, body: "<h1>ok</h1>" });
      expect((await viaProxy(proxy.port, `http://127.0.0.1:${internal.port}/`)).status).toBe(403);
      expect((await viaProxy(proxy.port, `http://127.0.0.1:${page.port}/`, "POST")).status).toBe(403);
      expect((await viaProxy(proxy.port, "http://169.254.169.254/latest/meta-data/")).status).toBe(403);
      expect(await connect(proxy.port, `127.0.0.1:${internal.port}`)).toContain("403");
      expect(await connect(proxy.port, "8.8.8.8:22")).toContain("403");
      expect(await connect(proxy.port, `127.0.0.1:${page.port}`)).toContain("200");
      expect(internal.hits).toEqual([]);
      expect(proxy.stats.blocked).toBe(5);
    } finally {
      await proxy.close();
    }
  });

  it("corta la descarga al pasar el tope de bytes", async () => {
    const big = await serve("x".repeat(200_000), "text/plain");
    const proxy = await EgressProxy.start({ guard: new NetGuard({ allowLoopbackPort: big.port }), extraPorts: [big.port], maxBytes: 50_000 });
    try {
      const first = await viaProxy(proxy.port, `http://127.0.0.1:${big.port}/`).catch(() => ({ status: 0, body: "" }));
      expect(first.body.length).toBeLessThan(200_000);
      expect((await viaProxy(proxy.port, `http://127.0.0.1:${big.port}/`)).status).toBe(403);
    } finally {
      await proxy.close();
      await big.close();
    }
  });

  it("separa host y puerto, también en IPv6", () => {
    expect(parseAuthority("example.com:443")).toEqual({ host: "example.com", port: 443 });
    expect(parseAuthority("[::1]:8443")).toEqual({ host: "::1", port: 8443 });
    expect(parseAuthority("example.com")).toBeNull();
    expect(parseAuthority("example.com:99999")).toBeNull();
  });
});

describe("el navegador real detrás del proxy", () => {
  let browser: Browser;
  let internal: TestServer;
  let site: TestServer;
  let dataDir: string;

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: process.env.RAMPA_CHROMIUM_PATH || undefined });
    internal = await serve("secreto interno");
    // La página intenta leer el servicio interno por varios caminos.
    site = await serve(`<!doctype html><title>t</title><img src="http://127.0.0.1:0/x">
      <script>
        const target = location.origin.replace(/:\\d+$/, ":" + new URLSearchParams(location.search).get("p"));
        fetch(target + "/fetch").catch(() => {});
        new Image().src = target + "/img";
        try { new WebSocket(target.replace("http", "ws") + "/ws"); } catch (e) {}
        navigator.sendBeacon && navigator.sendBeacon(target + "/beacon", "x");
      </script>`);
    dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "rampa-egress-"));
  });
  afterAll(async () => {
    await browser?.close();
    await internal.close();
    await site.close();
    await fs.rm(dataDir, { recursive: true, force: true });
  });

  it("aunque el primer filtro dejara pasar todo, ninguna petición llega al servicio interno", async () => {
    // Simula que el filtro de Playwright fue engañado: aprueba cualquier URL.
    class FooledGuard extends NetGuard {
      override async isAllowedUrl(): Promise<boolean> {
        return true;
      }
    }
    const guard = new FooledGuard({ allowLoopbackPort: site.port });
    const assets = new AssetStore(dataDir, "egresstest01");
    await assets.init();
    const session = new AuditSession("es", { emit: () => undefined }, assets, guard, new AbortController().signal);
    await session.open(browser, { targetUrl: `http://127.0.0.1:${site.port}/` });
    try {
      await session.page.goto(`http://127.0.0.1:${site.port}/?p=${internal.port}`, { waitUntil: "load" });
      await session.page.waitForTimeout(800);
      expect(site.hits.some((h) => h.startsWith("GET /?p="))).toBe(true);
      expect(internal.hits).toEqual([]);
      expect(session.network.blocked).toBeGreaterThan(0);
    } finally {
      await session.close();
    }
  });
});
