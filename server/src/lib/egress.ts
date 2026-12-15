import http from "node:http";
import net from "node:net";
import type { Duplex } from "node:stream";
import type { NetGuard } from "./netguard.js";

/**
 * Proxy de salida del navegador: TODO el tráfico de cada auditoría pasa por aquí.
 *
 * Por qué no basta con filtrar las peticiones en Playwright: el filtro ve el nombre del host,
 * pero la conexión la abre Chromium resolviendo el DNS otra vez. Un DNS malicioso puede responder
 * primero con una IP pública y después con 169.254.169.254 (DNS rebinding). Aquí el DNS se
 * resuelve una vez, se valida la IP y la conexión va a esa IP exacta; Chromium nunca resuelve nada.
 *
 * Además: solo puertos web, métodos de solo lectura en HTTP plano, un tope de bytes por auditoría
 * y un tope de conexiones simultáneas.
 */

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const HOP_BY_HOP = ["connection", "proxy-connection", "proxy-authorization", "proxy-authenticate", "keep-alive", "te", "trailer", "transfer-encoding", "upgrade"];
const WEB_PORTS = new Set([80, 443, 8080, 8443]);

export interface EgressOptions {
  guard: NetGuard;
  /** Puertos extra permitidos (por ejemplo, el de la dirección auditada). */
  extraPorts?: number[];
  /** Bytes máximos que puede descargar una auditoría. */
  maxBytes?: number;
  /** Conexiones simultáneas máximas. */
  maxSockets?: number;
  /** Cierra conexiones sin actividad. */
  idleMs?: number;
}

export interface EgressStats {
  bytes: number;
  blocked: number;
  connections: number;
}

export class EgressProxy {
  readonly stats: EgressStats = { bytes: 0, blocked: 0, connections: 0 };
  private readonly sockets = new Set<Duplex>();
  private readonly ports: Set<number>;
  private readonly maxBytes: number;
  private readonly maxSockets: number;
  private readonly idleMs: number;

  private constructor(
    private readonly server: http.Server,
    private readonly guard: NetGuard,
    opts: EgressOptions,
  ) {
    this.ports = new Set([...WEB_PORTS, ...(opts.extraPorts ?? [])]);
    this.maxBytes = opts.maxBytes ?? 300 * 1024 * 1024;
    this.maxSockets = opts.maxSockets ?? 96;
    this.idleMs = opts.idleMs ?? 30_000;
  }

  static async start(opts: EgressOptions): Promise<EgressProxy> {
    const server = http.createServer();
    const proxy = new EgressProxy(server, opts.guard, opts);
    server.on("connect", (req, socket, head) => void proxy.onConnect(req, socket, head));
    server.on("request", (req, res) => void proxy.onRequest(req, res));
    // WebSocket sin TLS pedido como petición normal: no se reenvía.
    server.on("upgrade", (_req, socket) => socket.destroy());
    server.on("clientError", (_err, socket) => socket.destroy());
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve());
    });
    return proxy;
  }

  get port(): number {
    return (this.server.address() as net.AddressInfo).port;
  }

  get url(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  async close(): Promise<void> {
    for (const s of this.sockets) s.destroy();
    this.sockets.clear();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private portAllowed(port: number): boolean {
    return this.guard.allowsPrivate || this.ports.has(port) || port === this.guard.loopbackPort;
  }

  private overBudget(): boolean {
    return this.stats.bytes >= this.maxBytes || this.sockets.size >= this.maxSockets;
  }

  private track(socket: Duplex): void {
    this.sockets.add(socket);
    this.stats.connections++;
    socket.once("close", () => this.sockets.delete(socket));
  }

  /** Cuenta lo descargado y corta todo si se pasa del tope. */
  private count(n: number): void {
    this.stats.bytes += n;
    if (this.stats.bytes >= this.maxBytes) for (const s of this.sockets) s.destroy();
  }

  /** HTTPS y WebSocket seguro: un túnel CONNECT hacia la IP validada. */
  private async onConnect(req: http.IncomingMessage, client: Duplex, head: Buffer): Promise<void> {
    client.on("error", () => client.destroy());
    const target = parseAuthority(req.url ?? "");
    const ip = target && this.portAllowed(target.port) && !this.overBudget() ? await this.guard.pin(target.host, target.port) : null;
    if (!target || !ip) {
      this.stats.blocked++;
      client.end("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    const upstream = net.connect({ host: ip, port: target.port });
    this.track(client);
    this.track(upstream);
    const fail = () => {
      upstream.destroy();
      client.destroy();
    };
    upstream.setTimeout(this.idleMs, fail);
    if (client instanceof net.Socket) client.setTimeout(this.idleMs, fail);
    upstream.once("error", () => {
      if (!client.destroyed && client.writable) client.end("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n");
      fail();
    });
    client.once("close", fail);
    upstream.once("close", fail);
    upstream.once("connect", () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) upstream.write(head);
      upstream.on("data", (chunk: Buffer) => this.count(chunk.length));
      upstream.pipe(client);
      client.pipe(upstream);
    });
  }

  /** HTTP sin cifrar: la petición se reenvía a la IP validada, solo con métodos de lectura. */
  private async onRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    let url: URL | null = null;
    try {
      url = new URL(req.url ?? "");
    } catch {
      url = null;
    }
    const port = url ? Number(url.port || 80) : 0;
    const ok = url && url.protocol === "http:" && SAFE_METHODS.has(req.method ?? "") && this.portAllowed(port) && !this.overBudget();
    const ip = ok && url ? await this.guard.pin(url.hostname, port) : null;
    if (!url || !ip) {
      this.stats.blocked++;
      res.writeHead(403, { "Content-Length": "0" }).end();
      return;
    }
    const headers: http.OutgoingHttpHeaders = { ...req.headers };
    for (const h of HOP_BY_HOP) delete headers[h];
    headers.host = url.host;
    const upstream = http.request({ host: ip, port, method: req.method, path: `${url.pathname}${url.search}`, headers, timeout: this.idleMs });
    if (req.socket) this.track(req.socket);
    upstream.on("response", (up) => {
      const out: http.OutgoingHttpHeaders = { ...up.headers };
      for (const h of HOP_BY_HOP) delete out[h];
      res.writeHead(up.statusCode ?? 502, out);
      up.on("data", (chunk: Buffer) => this.count(chunk.length));
      up.pipe(res);
    });
    upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502, { "Content-Length": "0" });
      res.end();
    });
    req.pipe(upstream);
  }
}

/** "host:443" o "[::1]:443" → { host, port }. */
export function parseAuthority(authority: string): { host: string; port: number } | null {
  const m = authority.match(/^(\[[0-9a-fA-F:.]+\]|[^\s:/[\]]+):(\d{1,5})$/);
  if (!m) return null;
  const port = Number(m[2]);
  if (port < 1 || port > 65535) return null;
  return { host: m[1].replace(/^\[|\]$/g, ""), port };
}
