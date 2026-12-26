// Keeps an installed Revim current from its public GitHub releases. The request carries nothing about the person or the project.
import * as vscode from "vscode";
import { createHash } from "node:crypto";
import { access, mkdir, rm, writeFile } from "node:fs/promises";
import * as path from "node:path";

const LATEST = "https://api.github.com/repos/medevilunknown/revim/releases/latest";
const DOWNLOADS = "https://github.com/medevilunknown/revim/releases/download/";
const FILE = "revim-vscode.vsix";
const CHECKED = "revim.update.checked";
const HOUR = 60 * 60_000, EVERY = 6 * HOUR, MAX_BYTES = 60 * 1024 * 1024;

export interface Release { version: string; url: string; sha256: string }

/** Versions of three plain numbers. Anything else is never newer. */
export function isNewer(candidate: string, current: string): boolean {
  const parse = (text: string) => /^\d+\.\d+\.\d+$/.test(text) ? text.split(".").map(Number) : undefined;
  const a = parse(candidate), b = parse(current);
  if (!a || !b) return false;
  const at = a.findIndex((part, index) => part !== b[index]);
  return at >= 0 && a[at] > b[at];
}

/** Accepts only a finished release of this project with a checksum. */
export function readRelease(value: unknown): Release | undefined {
  const release = value as { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown } | null;
  if (typeof release?.tag_name !== "string" || release.draft || release.prerelease || !Array.isArray(release.assets)) return undefined;
  const version = release.tag_name.replace(/^v/, "");
  const asset = release.assets.find(item => item?.name === FILE) as { browser_download_url?: unknown; digest?: unknown } | undefined;
  const sha256 = typeof asset?.digest === "string" ? /^sha256:([0-9a-f]{64})$/.exec(asset.digest)?.[1] : undefined;
  const url = `${DOWNLOADS}${release.tag_name}/${FILE}`;
  return /^\d+\.\d+\.\d+$/.test(version) && sha256 && asset?.browser_download_url === url ? { version, url, sha256 } : undefined;
}

export class Updater implements vscode.Disposable {
  private readonly timers: NodeJS.Timeout[] = [];
  private announced = "";
  private running?: Promise<string>;
  constructor(private readonly context: vscode.ExtensionContext, private readonly get: typeof fetch = fetch) {}

  /** Checks shortly after start and then every few hours, unless updates are turned off here or in VS Code. */
  start(): void {
    if (this.context.extensionMode !== vscode.ExtensionMode.Production) return;
    const check = () => { if (this.wanted()) void this.check().then(text => { if (!text.includes("is installed") || text === this.announced) return; this.announced = text; void vscode.window.showInformationMessage(text); }, () => undefined); }; // Offline is normal; the next check tries again.
    this.timers.push(setTimeout(check, 30_000), setInterval(check, HOUR));
    for (const timer of this.timers) timer.unref?.();
  }
  dispose(): void { for (const timer of this.timers) clearTimeout(timer); }

  wanted(): boolean {
    const vs = vscode.workspace.getConfiguration("extensions").get<unknown>("autoUpdate", true);
    return vscode.workspace.getConfiguration("revim").get("autoUpdate", true) && vs !== false && vs !== "off"
      && Date.now() - (this.context.globalState.get<number>(CHECKED) ?? 0) >= EVERY;
  }

  /** Installs a newer release if there is one, and says what happened. */
  check(): Promise<string> { return this.running ??= this.update().finally(() => { this.running = undefined; }); }

  private async update(): Promise<string> {
    // Written first, so that several open windows do not all ask.
    await this.context.globalState.update(CHECKED, Date.now());
    const answer = await this.get(LATEST, { headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(30_000) });
    if (answer.status === 404) return "There is no published version of Revim yet.";
    if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
    const release = readRelease(await answer.json()), current = String(this.context.extension.packageJSON.version);
    if (!release) throw new Error("The latest release has no file that Revim can check");
    if (!isNewer(release.version, current)) return `Revim ${current} is up to date.`;
    const ready = `Revim ${release.version} is installed. It starts the next time you open VS Code.`;
    // VS Code keeps each version in a folder of its own, next to the running one.
    if (await exists(path.join(path.dirname(this.context.extensionUri.fsPath), `revim.revim-vscode-${release.version}`))) return ready;

    const download = await this.get(release.url, { signal: AbortSignal.timeout(5 * 60_000) });
    if (!download.ok || !download.body) throw new Error(`The download answered ${download.status}`);
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of download.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > MAX_BYTES) throw new Error("The download is larger than expected");
      parts.push(part);
    }
    const content = Buffer.concat(parts);
    if (createHash("sha256").update(content).digest("hex") !== release.sha256) throw new Error("The download does not match its checksum");
    const folder = this.context.globalStorageUri.fsPath, file = path.join(folder, `revim-${release.version}-${process.pid}.vsix`);
    await mkdir(folder, { recursive: true });
    try {
      await writeFile(file, content);
      await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(file));
    } finally { await rm(file, { force: true }); }
    return ready;
  }
}
const exists = (file: string) => access(file).then(() => true, () => false);
