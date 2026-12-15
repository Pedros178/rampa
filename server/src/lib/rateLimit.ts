import net from "node:net";

/**
 * Clave de visitante para los límites. En IPv6 cada persona suele tener un bloque /64 entero
 * (2^64 direcciones): contar por dirección permitiría saltarse los límites cambiando de una a otra.
 * Por eso IPv6 se agrupa por su /64; las IPv4 (también las mapeadas en IPv6) se cuentan por dirección.
 */
export function clientKey(ip: string | undefined): string {
  if (!ip) return "unknown";
  const bare = ip.replace(/^\[|\]$/g, "").replace(/%.*$/, "").toLowerCase();
  const mapped = bare.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return mapped[1];
  if (net.isIPv4(bare)) return bare;
  if (!net.isIPv6(bare)) return "unknown";
  return `${expandIPv6(bare).slice(0, 4).join(":")}::/64`;
}

function expandIPv6(ip: string): string[] {
  // Una IPv4 al final (p. ej. 64:ff9b::1.2.3.4) ocupa los dos últimos grupos.
  const v4 = ip.match(/(\d+\.\d+\.\d+\.\d+)$/);
  let text = ip;
  if (v4) {
    const [a, b, c, d] = v4[1].split(".").map(Number);
    text = ip.slice(0, -v4[1].length) + `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail !== undefined && tail !== "" ? tail.split(":") : [];
  const fill = tail === undefined ? [] : Array(8 - left.length - right.length).fill("0");
  return [...left, ...fill, ...right].map((g) => Number.parseInt(g || "0", 16).toString(16));
}

/**
 * Límite simple por visitante en una ventana de 24 h, en memoria.
 * Protege el bolsillo: cada auditoría con IA cuesta dinero.
 */
export class DailyLimiter {
  private hits = new Map<string, number[]>();

  constructor(private readonly windowMs = 24 * 60 * 60 * 1000) {
    setInterval(() => this.sweep(), 10 * 60 * 1000).unref();
  }

  /** Devuelve true y registra el uso si queda cupo. */
  take(key: string, limit: number, now = Date.now()): boolean {
    if (limit <= 0) return false;
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }

  remaining(key: string, limit: number, now = Date.now()): number {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    return Math.max(0, limit - recent.length);
  }

  private sweep(): void {
    const now = Date.now();
    for (const [key, list] of this.hits) {
      if (list.every((t) => now - t >= this.windowMs)) this.hits.delete(key);
    }
  }
}

/**
 * Límite de peticiones por minuto (ventana deslizante aproximada con dos ventanas fijas).
 * Memoria acotada: una entrada por visitante activo, y se limpian solas.
 */
export class RequestLimiter {
  private windows = new Map<string, { start: number; current: number; previous: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
    private readonly maxKeys = 50_000,
  ) {
    setInterval(() => this.sweep(), windowMs).unref();
  }

  /** Devuelve los segundos que hay que esperar, o 0 si la petición entra. */
  hit(key: string, now = Date.now()): number {
    if (this.limit <= 0) return 0;
    let w = this.windows.get(key);
    if (!w) {
      // Si un ataque llena la tabla, se vacía en vez de crecer sin fin.
      if (this.windows.size >= this.maxKeys) this.windows.clear();
      w = { start: now, current: 0, previous: 0 };
      this.windows.set(key, w);
    }
    const elapsed = now - w.start;
    if (elapsed >= this.windowMs) {
      w.previous = elapsed >= 2 * this.windowMs ? 0 : w.current;
      w.current = 0;
      w.start += Math.floor(elapsed / this.windowMs) * this.windowMs;
    }
    const weight = 1 - (now - w.start) / this.windowMs;
    const estimate = w.previous * weight + w.current;
    if (estimate >= this.limit) return Math.max(1, Math.ceil((this.windowMs - (now - w.start)) / 1000));
    w.current++;
    return 0;
  }

  private sweep(now = Date.now()): void {
    for (const [key, w] of this.windows) if (now - w.start >= 2 * this.windowMs) this.windows.delete(key);
  }
}

/** Tope de conexiones abiertas a la vez (en vivo/SSE), por visitante y en total. */
export class ConnectionCap {
  private open = new Map<string, number>();
  private total = 0;

  constructor(
    private readonly perClient: number,
    private readonly global: number,
  ) {}

  /** Devuelve una función para liberar el cupo, o null si no hay lugar. */
  acquire(key: string): (() => void) | null {
    const mine = this.open.get(key) ?? 0;
    if (mine >= this.perClient || this.total >= this.global) return null;
    this.open.set(key, mine + 1);
    this.total++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.total--;
      const left = (this.open.get(key) ?? 1) - 1;
      if (left <= 0) this.open.delete(key);
      else this.open.set(key, left);
    };
  }

  get size(): number {
    return this.total;
  }
}
