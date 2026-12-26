// Speech to text. Panels in VS Code cannot use the microphone, so a recorder already on this computer does it.
import * as vscode from "vscode";
import { spawn, execFile, type ChildProcess } from "node:child_process";
import * as fs from "node:fs/promises";
import { existsSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { HostMessage } from "@revim/editor";
import { onPath } from "../../../packages/cli/src/resources";

const MAX_SECONDS = 120;
type VoiceMessage = Extract<HostMessage, { type: "voice" }>;
/** Only the user's own setting counts, so a project cannot choose which file is read. */
const modelFile = () => vscode.workspace.getConfiguration("revim.voice").inspect<string>("whisperModel")?.globalValue?.trim() ?? "";
const microphone = (): string[] | undefined => ({ darwin: ["-f", "avfoundation", "-i", ":default"], linux: ["-f", "pulse", "-i", "default"] } as Record<string, string[]>)[process.platform];

/** Recording is offered only when both halves are here: ffmpeg to record, and whisper.cpp with a model to write it down. */
export function voiceReady(): boolean {
  const has = onPath(), model = modelFile();
  return Boolean(microphone() && has("ffmpeg") && has("whisper-cli") && path.isAbsolute(model) && existsSync(model));
}

/** True when someone has spoken and then paused. Silence from the very start does not count. */
export const pausedAfterSpeech = (log: string): boolean => [...log.matchAll(/silence_start: (-?[\d.]+)/g)].some(match => Number(match[1]) > 0.5);

export class Voice implements vscode.Disposable {
  private recorder: ChildProcess | undefined;
  private cancelled = false;
  constructor(private readonly post: (message: VoiceMessage) => void) {}

  /** Records until `stop`, a pause when `handsFree`, or two minutes, then sends the text. The sound is deleted straight away. */
  async start(handsFree: boolean): Promise<void> {
    if (this.recorder) return;
    if (!voiceReady()) { await explainSetup(); this.post({ type: "voice", state: "idle" }); return; }
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), "revim-voice-")), sound = path.join(folder, "speech.wav");
    this.cancelled = false;
    try {
      this.post({ type: "voice", state: "recording" });
      await new Promise<void>((resolve, reject) => {
        const child = this.recorder = spawn("ffmpeg", ["-hide_banner", "-nostats", ...microphone()!, "-t", String(MAX_SECONDS), ...(handsFree ? ["-af", "silencedetect=noise=-35dB:d=1.5"] : []), "-ac", "1", "-ar", "16000", sound], { stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
        let log = "";
        child.stdin!.on("error", () => undefined);
        child.stderr!.on("data", chunk => { log = (log + chunk).slice(-20_000); if (handsFree && pausedAfterSpeech(log)) this.stop(); });
        child.on("error", reject);
        child.on("close", () => existsSync(sound) ? resolve() : reject(new Error(/not authorized|permission|denied/i.test(log) ? "VS Code may not use the microphone. Allow it in your system's privacy settings" : "the microphone could not be opened")));
      }).finally(() => { this.recorder = undefined; });
      if (this.cancelled) { this.post({ type: "voice", state: "idle" }); return; }
      this.post({ type: "voice", state: "writing" });
      const text = await new Promise<string>((resolve, reject) => execFile("whisper-cli", ["-m", modelFile(), "-f", sound, "-nt", "-np", "-l", "auto"], { timeout: 120_000, maxBuffer: 1024 * 1024, windowsHide: true }, (error, stdout) => error ? reject(new Error("whisper-cli could not read the recording")) : resolve(stdout)));
      // Whisper names sounds that are not speech in brackets.
      this.post({ type: "voice", state: "idle", text: text.replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000) });
    } catch (error) { this.post({ type: "voice", state: "error", message: `Not recorded: ${error instanceof Error ? error.message : String(error)}` }); }
    finally { await fs.rm(folder, { recursive: true, force: true }); }
  }
  /** Lets ffmpeg finish the file. */
  stop(): void { this.recorder?.stdin?.write("q"); }
  dispose(): void { this.cancelled = true; this.recorder?.kill(); }
}

async function explainSetup(): Promise<void> {
  const typing = process.platform === "darwin" ? "The quickest way is macOS Dictation: click into the question box, then press the microphone key or the shortcut set under Keyboard, Dictation." : process.platform === "win32" ? "The quickest way is Windows voice typing: click into the question box and press Windows key and H." : "";
  const picked = await vscode.window.showInformationMessage("Talk to Revim", { modal: true, detail: `${typing}\n\nTo record from Revim itself, install ffmpeg and whisper.cpp, download one of its models, and enter the model's file in Settings. Your voice then stays on this computer.${microphone() ? "" : " Recording from Revim works on macOS and Linux only."}`.trim() }, "Open Settings");
  if (picked) await vscode.commands.executeCommand("workbench.action.openSettings", "revim.voice.whisperModel");
}
