import express from "express";
import dns from "node:dns/promises";
import fs from "node:fs";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { config } from "../config.js";
import { NetGuard, normalizeUrl, UrlRejectedError } from "../lib/netguard.js";

/** Lo que se va a auditar fuera del servidor web: una URL, una carpeta local o el sitio de demostración. */
export interface Target {
  /** Lo que aparece en el informe. */
  label: string;
  navigateUrl: string;
  guard: NetGuard;
  close(): Promise<void>;
}

const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?(\/|$)/i;

/**
 * - `demo` o `demo:/mejorada/`: la tienda de demostración incluida.
 * - una carpeta o un archivo .html: se sirve en 127.0.0.1 (útil en CI después de `npm run build`).
 * - una URL. Con allowPrivate se permiten direcciones internas (localhost, la red de la empresa).
 */
export async function openTarget(input: string, opts: { allowPrivate?: boolean } = {}): Promise<Target> {
  const demo = input.match(/^demo(?::(\/[^\s]*))?$/i);
  if (demo) {
    const pathname = demo[1] ?? "/";
    return serveDir(config.demoDir, pathname, pathname === "/" ? "demo" : `demo:${pathname}`);
  }
  if (fs.existsSync(input)) {
    const full = path.resolve(input);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) return serveDir(full, "/", path.basename(full));
    if (stat.isFile() && /\.html?$/i.test(full)) return serveDir(path.dirname(full), `/${encodeURIComponent(path.basename(full))}`, path.basename(full));
  }
  const raw = opts.allowPrivate && LOCAL_HOST.test(input) ? `http://${input}` : input;
  let url: URL;
  if (opts.allowPrivate) {
    try {
      url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    } catch {
      throw new UrlRejectedError("invalid");
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new UrlRejectedError("protocol");
  } else url = normalizeUrl(raw);
  const guard = new NetGuard({ allowPrivate: opts.allowPrivate });
  if (!(await guard.isAllowedUrl(url.href))) {
    const resolves = await dns.lookup(url.hostname.replace(/^\[|\]$/g, "")).then(
      () => true,
      () => false,
    );
    throw new UrlRejectedError(resolves ? "private" : "unresolvable");
  }
  return { label: url.href, navigateUrl: url.href, guard, close: async () => undefined };
}

async function serveDir(dir: string, pathname: string, label: string): Promise<Target> {
  const app = express();
  app.use(express.static(dir, { extensions: ["html"] }));
  const server = await new Promise<http.Server>((resolve, reject) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
    s.on("error", reject);
  });
  const port = (server.address() as AddressInfo).port;
  return {
    label,
    navigateUrl: `http://127.0.0.1:${port}${pathname}`,
    guard: new NetGuard({ allowLoopbackPort: port }),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
