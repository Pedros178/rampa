import dns from "node:dns/promises";
import net from "node:net";

/**
 * Protección contra SSRF: Rampa abre en un navegador real la dirección que escribe un desconocido.
 * Sin esto, alguien podría pedir "http://169.254.169.254/" (metadatos de la nube) o servicios internos.
 * Se valida la URL inicial y además cada petición que hace la página (redirecciones, imágenes, fetch...).
 */

const blockList = new net.BlockList();
// IPv4
blockList.addSubnet("0.0.0.0", 8, "ipv4");
blockList.addSubnet("10.0.0.0", 8, "ipv4");
blockList.addSubnet("100.64.0.0", 10, "ipv4");
blockList.addSubnet("127.0.0.0", 8, "ipv4");
blockList.addSubnet("169.254.0.0", 16, "ipv4");
blockList.addSubnet("172.16.0.0", 12, "ipv4");
blockList.addSubnet("192.0.0.0", 24, "ipv4");
blockList.addSubnet("192.168.0.0", 16, "ipv4");
blockList.addSubnet("198.18.0.0", 15, "ipv4");
blockList.addSubnet("224.0.0.0", 4, "ipv4");
blockList.addSubnet("240.0.0.0", 4, "ipv4");
// IPv6
blockList.addAddress("::", "ipv6");
blockList.addAddress("::1", "ipv6");
blockList.addSubnet("fc00::", 7, "ipv6");
blockList.addSubnet("fe80::", 10, "ipv6");
blockList.addSubnet("ff00::", 8, "ipv6");
blockList.addSubnet("64:ff9b::", 96, "ipv6");

export function isPrivateAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 0) return true;
  if (family === 6) {
    const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return blockList.check(mapped[1], "ipv4");
    return blockList.check(ip, "ipv6");
  }
  return blockList.check(ip, "ipv4");
}

export class UrlRejectedError extends Error {
  constructor(public readonly code: "invalid" | "protocol" | "credentials" | "private" | "unresolvable") {
    super(code);
  }
}

/** Normaliza lo que escribe la persona: agrega https:// si falta. */
export function normalizeUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 2048) throw new UrlRejectedError("invalid");
  const withProto = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withProto);
  } catch {
    throw new UrlRejectedError("invalid");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new UrlRejectedError("protocol");
  if (url.username || url.password) throw new UrlRejectedError("credentials");
  if (!url.hostname || (!url.hostname.includes(".") && net.isIP(url.hostname) === 0)) throw new UrlRejectedError("invalid");
  url.hash = "";
  return url;
}

export type Resolver = (hostname: string) => Promise<string[]>;

const defaultResolver: Resolver = async (hostname) => {
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  return records.map((r) => r.address);
};

/**
 * Decide si se permite contactar un host. Se guarda en caché por auditoría.
 * `allowLoopbackPort` permite únicamente el sitio de demostración que sirve el propio Rampa.
 */
export class NetGuard {
  private cache = new Map<string, Promise<boolean>>();
  private pins = new Map<string, Promise<string | null>>();

  constructor(
    /** allowPrivate: solo para la CLI (tu propia máquina o CI), nunca para el servidor público. */
    private readonly options: { allowLoopbackPort?: number; resolver?: Resolver; allowPrivate?: boolean } = {},
  ) {}

  async isAllowedUrl(raw: string): Promise<boolean> {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return false;
    }
    if (url.protocol === "data:" || url.protocol === "blob:" || url.protocol === "about:") return true;
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (this.options.allowPrivate) return true;
    if (this.options.allowLoopbackPort && isLoopbackHost(url.hostname)) {
      return Number(url.port || (url.protocol === "https:" ? 443 : 80)) === this.options.allowLoopbackPort;
    }
    const key = url.hostname.toLowerCase();
    let verdict = this.cache.get(key);
    if (!verdict) {
      verdict = this.check(key);
      this.cache.set(key, verdict);
    }
    return verdict;
  }

  /** El único puerto de loopback permitido (el sitio de demostración o la carpeta servida por la CLI). */
  get loopbackPort(): number | undefined {
    return this.options.allowLoopbackPort;
  }

  /** ¿Se permite cualquier dirección? (solo CLI y Action, en tu máquina o tu runner). */
  get allowsPrivate(): boolean {
    return Boolean(this.options.allowPrivate);
  }

  /**
   * La IP exacta a la que el proxy de salida se conecta para este host, o null si no se permite.
   * Se resuelve una sola vez por auditoría y se reutiliza: aunque el DNS cambie de respuesta
   * (DNS rebinding), el navegador nunca llega a otra IP que la que se validó.
   */
  pin(hostname: string, port: number): Promise<string | null> {
    const bare = hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (this.options.allowLoopbackPort && isLoopbackHost(net.isIP(bare) === 6 ? `[${bare}]` : bare)) {
      return Promise.resolve(port === this.options.allowLoopbackPort ? (net.isIP(bare) ? bare : "127.0.0.1") : null);
    }
    let pinned = this.pins.get(bare);
    if (!pinned) {
      pinned = this.resolvePin(bare);
      this.pins.set(bare, pinned);
    }
    return pinned;
  }

  private async resolvePin(bare: string): Promise<string | null> {
    if (net.isIP(bare)) return this.options.allowPrivate || !isPrivateAddress(bare) ? bare : null;
    if (!this.options.allowPrivate && (bare === "localhost" || bare.endsWith(".localhost") || bare.endsWith(".internal") || bare.endsWith(".local"))) return null;
    try {
      const addresses = await (this.options.resolver ?? defaultResolver)(bare);
      if (!addresses.length) return null;
      if (!this.options.allowPrivate && addresses.some((a) => isPrivateAddress(a))) return null;
      return addresses[0];
    } catch {
      return null;
    }
  }

  private async check(hostname: string): Promise<boolean> {
    const bare = hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(bare)) return !isPrivateAddress(bare);
    if (bare === "localhost" || bare.endsWith(".localhost") || bare.endsWith(".internal") || bare.endsWith(".local")) return false;
    try {
      const addresses = await (this.options.resolver ?? defaultResolver)(bare);
      return addresses.length > 0 && addresses.every((a) => !isPrivateAddress(a));
    } catch {
      return false;
    }
  }
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
}
