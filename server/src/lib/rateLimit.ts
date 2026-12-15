/**
 * Límite simple por visitante (IP) en una ventana de 24 h, en memoria.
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
