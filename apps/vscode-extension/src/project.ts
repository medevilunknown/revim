// Asks the bundled command line about Git, local records and tools. It runs as its own process, so a large project never blocks VS Code.
import * as vscode from "vscode";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import type { EditorMessage, HostMessage, RunSummary, TaskRecord } from "@revim/editor";
import { isRanges, type AgentReport, type CodeByPath } from "@revim/core";
import { stableCommand } from "./agent";
import { finishedWork } from "./conversation";

type Action = "records" | "baseline" | "tools" | "tools-map" | "harness" | "select" | "import" | "inspect" | "work-start" | "work-drop" | "work-finish" | "changes";
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === "string");
const isList = (value: unknown): value is Array<Record<string, unknown>> => Array.isArray(value) && value.every(item => typeof item === "object" && item !== null);

/** Only trusted folders on this computer have these abilities. */
export const projectFolder = (uri: vscode.Uri): vscode.Uri | undefined => {
  const folder = vscode.workspace.getWorkspaceFolder(uri)?.uri;
  return vscode.workspace.isTrusted && folder?.scheme === "file" ? folder : undefined;
};

export class Project {
  private toolPages = new Map<string, string>();
  constructor(private readonly context: vscode.ExtensionContext, private readonly folder: vscode.Uri, private readonly mapName: string) {}

  private call<T>(action: Action, input: Record<string, unknown> = {}): Promise<T> {
    const script = vscode.Uri.joinPath(this.context.extensionUri, "out", "revim.cjs").fsPath;
    return new Promise((resolve, reject) => {
      const child = execFile(process.execPath, [script, "bridge", this.folder.fsPath, action], { cwd: this.folder.fsPath, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, maxBuffer: 512 * 1024 * 1024, timeout: 180_000, windowsHide: true }, (error, stdout, stderr) => {
        if (error) reject(new Error(stderr.trim().replace(/^Revim failed: /, "") || error.message));
        else try { resolve(JSON.parse(stdout) as T); } catch { reject(new Error("Revim could not read its own answer")); }
      });
      child.stdin?.on("error", () => undefined);
      child.stdin?.end(JSON.stringify({ map: this.mapName, ...input }));
    });
  }

  /** Records can come with a project from elsewhere, so anything of an unexpected shape is left out. */
  async records(): Promise<HostMessage> {
    const { tasks, missingTasks, findings, runs } = await this.call<Record<string, unknown>>("records");
    const text = (item: Record<string, unknown>, ...keys: string[]) => keys.every(key => typeof item[key] === "string");
    const ran = (value: unknown) => value === undefined || typeof value === "object" && value !== null && typeof (value as Record<string, unknown>).importedAt === "string" && isTexts((value as Record<string, unknown>).outdated) && isList((value as Record<string, unknown>).files) && ((value as Record<string, unknown>).files as Array<Record<string, unknown>>).every(file => text(file, "nodeId") && typeof file.lines === "number" && isRanges(file.missed));
    const asked = (value: unknown) => value === undefined || typeof value === "object" && value !== null && text(value as Record<string, unknown>, "by", "state") && isTexts((value as Record<string, unknown>).about);
    const changeset = (value: unknown) => value === undefined || typeof value === "object" && value !== null && (["areas", "affected", "tests", "requirements", "limits"] as const).every(key => Array.isArray((value as Record<string, unknown>)[key])) && ((value as Record<string, unknown>).untested === undefined || isTexts((value as Record<string, unknown>).untested)) && ran((value as Record<string, unknown>).ran) && asked((value as Record<string, unknown>).asked) && typeof (value as Record<string, unknown>).headline === "string" && typeof (value as Record<string, unknown>).counts === "object";
    const reported = (value: unknown) => value === undefined || typeof value === "object" && value !== null && ["agent", "startedAt", "state"].every(key => typeof (value as Record<string, unknown>)[key] === "string") && typeof (value as Record<string, unknown>).seconds === "number" && ["models", "commands"].every(key => Array.isArray((value as Record<string, unknown>)[key])) && ["tools", "permissions"].every(key => { const item = (value as Record<string, unknown>)[key]; return typeof item === "object" && item !== null; });
    return {
      type: "records",
      ...(typeof missingTasks === "number" ? { missingTasks } : {}),
      tasks: (isList(tasks) ? tasks : []).filter(item => text(item, "id", "title", "author", "startedAt") && changeset(item.changeset) && reported(item.report)) as unknown as TaskRecord[],
      findings: (isList(findings) ? findings : []).filter(item => text(item, "id", "tool", "kind", "importedAt") && isList(item.findings) && item.findings.every(finding => text(finding, "id", "name", "level", "text"))) as never,
      runs: (isList(runs) ? runs : []).filter(item => text(item, "id", "flowId", "startedAt", "objective", "state") && isList(item.steps) && item.steps.every(step => text(step, "nodeId", "title", "state"))) as unknown as RunSummary[]
    };
  }

  /** Facts that go along with a question, in words. */
  async notes(kinds: string[]): Promise<string[]> {
    return (await Promise.all([...new Set(kinds)].map(async kind => {
      if (kind === "changes") return (await this.call<{ text: string }>("changes")).text;
      const { findings } = await this.records() as Extract<HostMessage, { type: "records" }>;
      return `Known problems from imported reports:\n${findings.flatMap(run => run.findings.map(item => `- ${run.tool}: ${item.path ?? "no file"}${item.line ? `:${item.line}` : ""}: ${item.name}. ${item.text}`)).slice(-60).join("\n") || "none recorded"}`;
    })));
  }
  /** What coding agents finished here, so that a later question can build on it. */
  async finished(): Promise<string> { try { return finishedWork((await this.records() as Extract<HostMessage, { type: "records" }>).tasks); } catch { return ""; } }
  /** Leaves a request where a connected agent reads it. */
  async share(references: string[], objective: string): Promise<void> { await this.call("select", { references, objective }); }

  /** One at a time: a request that starts while the last one is still being compared must not lose its record. */
  private recording: Promise<unknown> = Promise.resolve();
  private record<T>(action: Action, input: Record<string, unknown>): Promise<T> { const next = this.recording.then(() => this.call<T>(action, input)); this.recording = next.catch(() => undefined); return next; }
  /** Notes how the code is before Claude Code starts. Without a record the work still goes on. */
  async startWork(request: string, nodeId?: string): Promise<string | undefined> { try { return (await this.record<{ id: string }>("work-start", { request, nodeId })).id; } catch { return undefined; } }
  async dropWork(id: string): Promise<void> { await this.record("work-drop", { id }).catch(() => undefined); }
  /** Records what the work changed, and says it in lines. */
  async finishWork(id: string, report: AgentReport, nodeId?: string): Promise<string[]> { return (await this.record<{ lines: string[] }>("work-finish", { id, report, nodeId })).lines; }

  /** Answers a message that concerns the project. Returns undefined when there is nothing to show. */
  async handle(message: EditorMessage): Promise<HostMessage | undefined> {
    switch (message.type) {
      case "compareWithRevision": {
        let since = "HEAD";
        if (message.choose) {
          const picked = await this.chooseCommit();
          if (!picked) return undefined;
          since = picked;
        }
        try { return { type: "baseline", ...await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: "Revim is reading the earlier version" }, () => this.call<{ label: string; nodes: []; relationships: []; code: CodeByPath }>("baseline", { since })) }; }
        catch (error) { return { type: "baseline", error: (error as Error).message }; }
      }
      case "loadTools":
        try {
          const found = await this.call<Extract<HostMessage, { type: "tools"; error?: undefined }>>("tools");
          this.toolPages = new Map(found.statuses.map(item => [item.tool.id, item.tool.homepage]));
          return { ...found, type: "tools" };
        } catch (error) { return { type: "tools", error: (error as Error).message }; }
      case "openToolsMap": await this.openTools(); return undefined;
      case "addHarness": {
        const { missing } = await this.call<{ missing: string[] }>("harness", { preset: message.preset });
        await this.openTools(false);
        void vscode.window.showInformationMessage(`The harness is on the Engineering Map. Nothing ran.${missing.length ? ` Not included: ${missing.join(" ")}` : ""}`);
        return undefined;
      }
      case "shareSelection":
        await this.call("select", { references: message.references, objective: message.objective });
        void vscode.window.showInformationMessage("Your agent can see this selection now. Say \"this\" to it, or \"look at my Revim selection\".");
        return undefined;
      case "prepareRun": {
        const terminal = vscode.window.createTerminal({ name: message.sandbox ? "Revim sandbox" : "Revim harness", cwd: this.folder });
        terminal.show();
        // The person types the request and presses Enter. The command then shows every step and asks before it runs one.
        const isolated = message.sandbox ? ["--sandbox", ...(existsSync(vscode.Uri.joinPath(this.folder, "package-lock.json").fsPath) ? ["--install"] : [])] : [];
        terminal.sendText(`${await stableCommand(this.context, ["run", message.flowId.replace(/^flow:/, ""), ...isolated])} --do ""`, false);
        return undefined;
      }
      case "inspectCode": {
        const { found } = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: "Revim is reading the code" }, () => this.call<{ found: number }>("inspect"));
        void vscode.window.showInformationMessage(found ? `${found === 1 ? "1 thing" : `${found} things`} to look at. Select a part on the map to see its known problems.` : "Nothing stood out. This looks for unused code, circular imports and repeated functions in TypeScript and JavaScript, not for security problems.");
        return this.records();
      }
      case "importReport": {
        const [file] = await vscode.window.showOpenDialog({ canSelectMany: false, title: "Choose a test, coverage, scan or crash report" }) ?? [];
        if (!file) return undefined;
        const { runs, coverage } = await this.call<{ runs: Array<{ tool: string; findings: number; placed: number; passed?: number }>; coverage?: { format: string; files: number; outdated: number } }>("import", { file: file.fsPath });
        if (coverage) { void vscode.window.showInformationMessage(`${coverage.format} coverage: ${coverage.files} files placed.${coverage.outdated ? ` ${coverage.outdated} changed after the report was written, so run the tests again for them.` : ""} Compare with an earlier version to see which changed lines ran.`); return undefined; }
        void vscode.window.showInformationMessage(runs.map(run => `${run.tool}: ${run.findings} results, ${run.placed} placed on the map${run.passed === undefined ? "" : `, ${run.passed} tests passed`}.`).join(" "));
        return this.records();
      }
      case "openLink": {
        const page = this.toolPages.get(message.toolId);
        if (page?.startsWith("https://")) await vscode.env.openExternal(vscode.Uri.parse(page, true));
        return undefined;
      }
      default: return undefined;
    }
  }

  async openTools(refresh = true): Promise<void> {
    if (refresh) await this.call("tools-map");
    await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.joinPath(this.folder, "engineering.revim"), "revim.visualDocument");
  }

  private async chooseCommit(): Promise<string | undefined> {
    const extension = vscode.extensions.getExtension("vscode.git");
    const repository = extension?.isActive ? extension.exports.getAPI(1).getRepository(this.folder) : undefined;
    const log = await repository?.log({ maxEntries: 50 }).catch(() => []) as Array<{ hash: string; message: string; authorDate?: Date }> | undefined;
    const typed = { label: "Type a branch, tag or commit", hash: "" };
    const picked = log?.length ? await vscode.window.showQuickPick([typed, ...log.map(item => ({ label: item.message.split("\n")[0], description: item.hash.slice(0, 9), detail: item.authorDate?.toLocaleString(), hash: item.hash }))], { title: "Compare the files as they are now with", matchOnDescription: true }) : typed;
    return picked && (picked.hash || await vscode.window.showInputBox({ title: "Branch, tag or commit to compare with", placeHolder: "main" }) || undefined);
  }
}

export const PROJECT_MESSAGES: ReadonlySet<string> = new Set<EditorMessage["type"]>(["compareWithRevision", "loadTools", "openToolsMap", "addHarness", "shareSelection", "prepareRun", "importReport", "inspectCode", "openLink"]);
/** Messages come from a web view, so their fields are checked before use. */
export function isProjectMessage(message: unknown): message is EditorMessage {
  const value = message as Record<string, unknown> | null;
  if (!value || !PROJECT_MESSAGES.has(String(value.type))) return false;
  const needed: Record<string, string[]> = { addHarness: ["preset"], shareSelection: ["objective"], prepareRun: ["flowId"], openLink: ["toolId"] };
  return (needed[String(value.type)] ?? []).every(key => typeof value[key] === "string") && (value.type !== "shareSelection" || Array.isArray(value.references)) && (value.type !== "prepareRun" || /^flow:[a-z0-9-]{1,80}$/.test(String(value.flowId)) && (value.sandbox === undefined || typeof value.sandbox === "boolean"));
}
