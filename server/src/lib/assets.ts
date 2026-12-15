import fs from "node:fs/promises";
import path from "node:path";

export const ASSET_NAME = /^[a-z0-9-]{1,64}\.(jpg|png|json)$/;
export const REPORT_ID = /^[A-Za-z0-9_-]{8,32}$/;

/** Guarda las imágenes y el JSON de un informe en data/reports/<id>/. */
export class AssetStore {
  readonly dir: string;

  constructor(dataDir: string, readonly reportId: string) {
    if (!REPORT_ID.test(reportId)) throw new Error("invalid report id");
    this.dir = path.join(dataDir, "reports", reportId);
  }

  async init(): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true });
  }

  url(name: string): string {
    return `/api/reports/${this.reportId}/assets/${name}`;
  }

  async save(name: string, data: Buffer | string): Promise<string> {
    if (!ASSET_NAME.test(name)) throw new Error(`invalid asset name: ${name}`);
    await fs.writeFile(path.join(this.dir, name), data);
    return this.url(name);
  }
}
