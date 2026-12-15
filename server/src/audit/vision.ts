import { VISION_MODES, type VisionShot } from "../../../shared/types.js";
import type { AuditSession } from "./session.js";

/** Capturas de cómo se ve la página con baja visión y distintos tipos de daltonismo (emulación nativa de Chromium). */
export async function runVision(session: AuditSession): Promise<VisionShot[]> {
  const shots: VisionShot[] = [];
  await session.page.evaluate("window.scrollTo(0, 0)");
  for (const mode of VISION_MODES) {
    if (session.signal.aborted) break;
    await session.cdp.send("Emulation.setEmulatedVisionDeficiency", { type: mode === "normal" ? "none" : mode });
    await session.page.waitForTimeout(120);
    const image = await session.screenshotViewport(`vision-${mode.toLowerCase()}.jpg`);
    shots.push({ mode, image });
  }
  await session.cdp.send("Emulation.setEmulatedVisionDeficiency", { type: "none" });
  return shots;
}
