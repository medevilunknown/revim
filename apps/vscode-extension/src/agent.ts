// Connects coding agents through the bundled local MCP server. Their configuration is never changed without the user.
import * as vscode from "vscode";
import * as fs from "node:fs/promises";
import { existsSync } from "node:fs";
import * as path from "node:path";
import type { AgentMode } from "@revim/editor";
import { onPath } from "../../../packages/cli/src/resources";
import type { KnownModel } from "./claude";

/** VS Code can run plain Node scripts itself, which helps people who have no Node.js installation. */
function runtime(): { command: string; env: Record<string, string> } {
  const names = process.platform === "win32" ? ["node.exe"] : ["node"];
  const found = (process.env.PATH ?? "").split(path.delimiter).some(folder => folder && names.some(name => existsSync(path.join(folder, name))));
  return found ? { command: "node", env: {} } : { command: process.execPath, env: { ELECTRON_RUN_AS_NODE: "1" } };
}
const quote = (value: string) => /^[\w@%+=:,./-]+$/.test(value) ? value : process.platform === "win32" ? `"${value}"` : `'${value.replace(/'/g, `'\\''`)}'`;

/** Extension folders change with every update, so agents outside VS Code get a copy at a path that stays. */
async function stableServer(context: vscode.ExtensionContext): Promise<string> {
  const target = vscode.Uri.joinPath(context.globalStorageUri, "agent", "revim.cjs").fsPath;
  await fs.mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.tmp`;
  await fs.copyFile(vscode.Uri.joinPath(context.extensionUri, "out", "revim.cjs").fsPath, temporary);
  await fs.rename(temporary, target);
  return target;
}

const KNOWN: Record<string, string> = { "claude-code": "Claude Code", "codex-mcp-client": "Codex", "gemini-cli-mcp-client": "Gemini CLI", "cursor-vscode": "Cursor", "Visual Studio Code": "GitHub Copilot in VS Code" };
/** The name people know, for the one an agent reports. */
export const agentName = (reported: string): string => KNOWN[reported] ?? reported;
const WAITING = "revim.agentWaiting";
/** The agent being set up in this workspace. Pass null once it has arrived. */
export function waitingFor(context: vscode.ExtensionContext, change?: string | null): string | undefined {
  if (change !== undefined) void context.workspaceState.update(WAITING, change ?? undefined);
  return change === undefined ? context.workspaceState.get<string>(WAITING) : change ?? undefined;
}

/** Compares the files themselves: two builds can carry the same version number. */
async function updateServer(context: vscode.ExtensionContext): Promise<void> {
  const [ours, theirs] = await Promise.all(["extension", "copy"].map(which => fs.readFile(which === "copy" ? vscode.Uri.joinPath(context.globalStorageUri, "agent", "revim.cjs").fsPath : vscode.Uri.joinPath(context.extensionUri, "out", "revim.cjs").fsPath).catch(() => undefined)));
  if (ours && !(theirs && ours.equals(theirs))) await stableServer(context);
}

/** The command line as a person can run it in a terminal, ready to be typed there. */
export async function stableCommand(context: vscode.ExtensionContext, args: string[]): Promise<string> {
  const node = runtime(), server = await stableServer(context);
  const env = Object.entries(node.env).map(([key, value]) => process.platform === "win32" ? `$env:${key}="${value}";` : `${key}=${value}`);
  return [...env, ...(process.platform === "win32" && /\s/.test(node.command) ? ["&"] : []), ...[node.command, server, ...args].map(quote)].join(" ");
}

/** `arrived` is called after a setup was prepared, so that the side bar can say what it waits for. */
export function registerAgentSupport(context: vscode.ExtensionContext, arrived: () => void, claudeModels: () => Promise<KnownModel[]>): void {
  const version = String(context.extension.packageJSON.version);
  // Older editors lack this call; agents can still be connected with the command below.
  if (typeof vscode.lm?.registerMcpServerDefinitionProvider === "function") {
    context.subscriptions.push(vscode.lm.registerMcpServerDefinitionProvider("revim.map", {
      provideMcpServerDefinitions: () => vscode.workspace.isTrusted ? (vscode.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === "file").map((folder, _index, all) => {
        const definition = new vscode.McpStdioServerDefinition(all.length > 1 ? `Revim map (${folder.name})` : "Revim map", process.execPath, [vscode.Uri.joinPath(context.extensionUri, "out", "revim.cjs").fsPath, "mcp", folder.uri.fsPath], { ELECTRON_RUN_AS_NODE: "1" }, version);
        definition.cwd = folder.uri;
        return definition;
      }) : []
    }));
  }
  // Someone connected an agent earlier: keep its copy in step with this version.
  if (context.globalState.get("revim.agentVersion")) void updateServer(context).then(() => context.globalState.update("revim.agentVersion", version), () => undefined);
  context.subscriptions.push(vscode.commands.registerCommand("revim.connectAgent", async () => { await connect(context, version); arrived(); }), vscode.commands.registerCommand("revim.startAgent", () => startAgent(claudeModels)));
}

export function setupFor(agent: string, server: string, node = runtime()): { terminal?: string; config?: string; file?: string } {
  const env = Object.entries(node.env).map(([key, value]) => `${key}=${value}`);
  const launch = [node.command, server, "mcp"].map(quote).join(" ");
  if (agent === "claude") return { terminal: ["claude mcp add revim", ...env.map(item => `-e ${item}`), "--", launch].join(" ") };
  if (agent === "codex") return { terminal: ["codex mcp add revim", ...env.map(item => `--env ${item}`), "--", launch].join(" ") };
  if (agent === "gemini") return { terminal: ["gemini mcp add", ...env.map(item => `-e ${item}`), "--scope project revim", launch].join(" ") };
  const entry = { command: node.command, args: [server, "mcp"], ...(env.length ? { env: node.env } : {}) };
  return { config: JSON.stringify({ mcpServers: { revim: entry } }, null, 2), ...(agent === "cursor" ? { file: ".cursor/mcp.json" } : {}) };
}

async function connect(context: vscode.ExtensionContext, version: string): Promise<void> {
  const items = [
    { id: "vscode", label: "GitHub Copilot in VS Code", detail: "Already available. In Chat, choose Agent and turn on Revim map under Tools." },
    { id: "claude", label: "Claude Code", detail: "Prepares a command in the terminal for you to run." },
    { id: "codex", label: "Codex", detail: "Prepares a command in the terminal for you to run." },
    { id: "gemini", label: "Gemini CLI", detail: "Prepares a command in the terminal for you to run." },
    { id: "cursor", label: "Cursor", detail: "Copies the settings to paste into .cursor/mcp.json." },
    { id: "other", label: "Another agent", detail: "Copies standard MCP settings." }
  ];
  const picked = await vscode.window.showQuickPick(items, { title: "Which coding agent do you use?", placeHolder: "It will be able to read this map and change it. It gets no new access to your code." });
  if (!picked) return;
  if (picked.id === "vscode") {
    void vscode.window.showInformationMessage(typeof vscode.lm?.registerMcpServerDefinitionProvider === "function" ? "Revim is ready in VS Code. Open Chat, choose Agent, then turn on Revim map under Tools." : "Update VS Code to 1.101 or later to use Revim from Copilot.");
    return;
  }
  try {
    const { terminal, config, file } = setupFor(picked.id, await stableServer(context));
    await context.globalState.update("revim.agentVersion", version);
    if (terminal) {
      const window = vscode.window.createTerminal({ name: `Connect ${picked.label}`, cwd: vscode.workspace.workspaceFolders?.[0]?.uri });
      window.show();
      window.sendText(terminal, false);
      waitingFor(context, picked.label);
      void vscode.window.showInformationMessage(`Press Enter in the terminal to connect ${picked.label}, then start a new session in this folder. If it says revim already exists, it is set up and only the new session is missing. The Revim side bar shows when it is connected.`);
    } else {
      await vscode.env.clipboard.writeText(config!);
      void vscode.window.showInformationMessage(file ? `Settings copied. Paste them into ${file} in your project. If the file already lists servers, add only the revim entry.` : "MCP settings copied. Paste them into your agent's MCP configuration.");
    }
  } catch (error) { void vscode.window.showErrorMessage(`Revim could not prepare the connection: ${error instanceof Error ? error.message : String(error)}`); }
}

const STARTS = [
  { command: "claude", label: "Claude Code", within: "/model" },
  { command: "codex", label: "Codex", within: "/model" },
  { command: "gemini", label: "Gemini CLI", within: "/model" }
];
/** Model names go into a shell command, so only plain ones are accepted. */
export const isModelName = (value: string): boolean => /^[A-Za-z0-9][\w.:/@-]{0,119}(?:\[1m\])?$/.test(value);

/** Opens the chosen agent in a terminal with the chosen model. An agent's model belongs to the agent, so open sessions are left alone. */
async function startAgent(claudeModels: () => Promise<KnownModel[]>): Promise<void> {
  const has = onPath(), found = STARTS.filter(item => has(item.command));
  if (!found.length) { void vscode.window.showInformationMessage("Revim did not find Claude Code, Codex or Gemini CLI on this computer. In other agents, change the model in their own settings."); return; }
  const agent = found.length === 1 ? found[0] : (await vscode.window.showQuickPick(found.map(item => ({ label: item.label, item })), { title: "Start which agent?" }))?.item;
  if (!agent) return;
  const own = "Its usual model", typed = "Type a model name";
  const models = agent.command === "claude" ? await claudeModels() : [{ id: "", label: own, detail: undefined }];
  const choice = await vscode.window.showQuickPick([...models.map(({ id, label, detail }) => ({ id, label, description: detail })), { id: undefined, label: typed }], { title: `Start ${agent.label} with`, placeHolder: `This starts a new session. In one that is open, type ${agent.within}.` });
  if (!choice) return;
  const model = choice.id ?? await vscode.window.showInputBox({ title: `Model for ${agent.label}`, validateInput: value => isModelName(value) ? undefined : "Enter a model name without spaces" });
  if (model === undefined || model && !isModelName(model)) return;
  const terminal = vscode.window.createTerminal({ name: agent.label, cwd: vscode.workspace.workspaceFolders?.[0]?.uri });
  terminal.show();
  terminal.sendText([agent.command, ...(model ? ["--model", quote(model)] : [])].join(" "));
}

/** The permission modes of Claude Code that Revim offers. The one that skips every check is left to its own settings. */
const AGENT_MODES: readonly string[] = ["manual", "acceptEdits", "plan", "auto"] satisfies AgentMode[];
export const isAgentMode = (value: unknown): value is AgentMode => typeof value === "string" && AGENT_MODES.includes(value);

/**
 * Starts Claude Code in a terminal to work on what was just shared. The typed command holds no text from the request,
 * so nothing in it can be read by the shell; the agent fetches the request through Revim. The mode decides what it does without asking.
 */
export async function startWork(context: vscode.ExtensionContext, folder: vscode.Uri, model: string, effort: string, mode: AgentMode): Promise<void> {
  const node = runtime(), place = vscode.Uri.joinPath(context.globalStorageUri, "agent", "claude-mcp.json").fsPath;
  const server = await stableServer(context);
  await fs.writeFile(place, JSON.stringify({ mcpServers: { revim: { command: node.command, args: [server, "mcp"], env: node.env } } }), { mode: 0o600 });
  const terminal = vscode.window.createTerminal({ name: "Claude Code", cwd: folder });
  terminal.show();
  terminal.sendText(["claude", quote("Call the Revim tool revim_selection and do what the person asks there."), "--mcp-config", quote(place), "--permission-mode", isAgentMode(mode) ? mode : "manual", ...(isModelName(model) ? ["--model", quote(model)] : []), ...(/^[a-z]+$/.test(effort) ? ["--effort", effort] : [])].join(" "));
}
