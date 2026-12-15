import { chromium, type Browser } from "playwright";
import { config } from "../config.js";

let browserPromise: Promise<Browser> | null = null;

/** Un solo Chromium compartido; cada auditoría usa su propio contexto aislado. Se relanza si se cae. */
export async function getBrowser(): Promise<Browser> {
  if (browserPromise) {
    const b = await browserPromise.catch(() => null);
    if (b?.isConnected()) return b;
  }
  browserPromise = chromium.launch({
    headless: true,
    executablePath: config.chromiumPath,
    args: ["--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio"],
  });
  const browser = await browserPromise;
  browser.on("disconnected", () => {
    browserPromise = null;
  });
  return browser;
}

export async function closeBrowser(): Promise<void> {
  if (!browserPromise) return;
  const b = await browserPromise.catch(() => null);
  browserPromise = null;
  await b?.close().catch(() => undefined);
}
