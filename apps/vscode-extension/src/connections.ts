// Which coding agent uses the map right now, and which model answers questions asked in Revim.
import * as vscode from "vscode";
import type { AgentPresence, AskMode, HostMessage } from "@revim/editor";
import { agentName, waitingFor } from "./agent";
import type { Assistant } from "./ai";
import { onPath } from "../../../packages/cli/src/resources";
import { voiceReady } from "./voice";

const MODE = "revim.askMode";
const CHECK_EVERY = 15_000;
const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; } };

/** Reads the notes that running Revim servers leave in `.revim`. A project may contain anything there, so fields are checked. */
async function agentsIn(folder: vscode.Uri): Promise<AgentPresence[]> {
  const place = vscode.Uri.joinPath(folder, ".revim");
  let names: string[];
  try { names = (await vscode.workspace.fs.readDirectory(place)).filter(([name, type]) => type === vscode.FileType.File && /^agent-\d{1,10}\.json$/.test(name)).map(([name]) => name).slice(0, 50); } catch { return []; }
  const found = await Promise.all(names.map(async (name): Promise<AgentPresence[]> => {
    try {
      const file = vscode.Uri.joinPath(place, name);
      if ((await vscode.workspace.fs.stat(file)).size > 4096) return [];
      const value = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(file))) as Record<string, unknown>;
      const time = (key: string) => typeof value[key] === "string" && !Number.isNaN(Date.parse(value[key] as string)) ? value[key] as string : undefined;
      const connectedAt = time("connectedAt"), lastUsedAt = time("lastUsedAt");
      if (typeof value.name !== "string" || !connectedAt || !isAlive(Number(/\d+/.exec(name)![0]))) return [];
      return [{ name: agentName(value.name.slice(0, 80)), connectedAt, ...(lastUsedAt ? { lastUsedAt } : {}) }];
    } catch { return []; }
  }));
  // One agent can start several servers. The one used last speaks for them.
  const latest = new Map<string, AgentPresence>();
  for (const agent of found.flat().sort((a, b) => (a.lastUsedAt ?? a.connectedAt).localeCompare(b.lastUsedAt ?? b.connectedAt))) latest.set(agent.name, agent);
  return [...latest.values()].reverse();
}

export type ConnectionState = Extract<HostMessage, { type: "connections" }>;
export class Connections implements vscode.Disposable {
  private state: ConnectionState = { type: "connections", agents: [] };
  private asked = false;
  private readonly changed = new vscode.EventEmitter<ConnectionState>();
  readonly onDidChange = this.changed.event;
  private readonly parts: vscode.Disposable[] = [this.changed];

  constructor(private readonly context: vscode.ExtensionContext, private readonly assistant: Assistant) {
    const watcher = vscode.workspace.createFileSystemWatcher("**/.revim/agent-*.json"), check = () => void this.check();
    const timer = setInterval(check, CHECK_EVERY); // A program that is stopped by force leaves its note behind.
    this.parts.push(watcher, watcher.onDidChange(check), watcher.onDidCreate(check), watcher.onDidDelete(check), { dispose: () => clearInterval(timer) },
      vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration("revim.ai") || event.affectsConfiguration("revim.voice")) check(); }), vscode.workspace.onDidChangeWorkspaceFolders(check));
    check();
  }
  /** Kept per project, so that a mode that may change code is never carried into another one. */
  async setMode(mode: AskMode): Promise<void> { await this.context.workspaceState.update(MODE, mode); await this.check(); }
  get current(): ConnectionState { return this.state; }
  async check(): Promise<void> {
    const folders = vscode.workspace.isTrusted ? (vscode.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === "file") : [];
    const agents = (await Promise.all(folders.map(folder => agentsIn(folder.uri)))).flat();
    if (!this.asked && vscode.workspace.isTrusted && this.assistant.usesClaudeCode()) { this.asked = true; void this.assistant.claudeModels().then(() => this.check()); }
    const mode = this.context.workspaceState.get<AskMode>(MODE);
    const waiting = waitingFor(this.context), ai = this.assistant.choice(), canStartAgent = vscode.workspace.isTrusted && onPath()("claude");
    const next: ConnectionState = { type: "connections", agents, ...(waiting && !agents.some(agent => agent.name === waiting) ? { waiting } : {}), ...(ai ? { ai } : {}), ...(canStartAgent ? { canStartAgent } : {}), ...(mode ? { mode } : {}), voice: voiceReady() ? "ready" : "setup" };
    if (JSON.stringify(next) === JSON.stringify(this.state)) return;
    const known = new Set(this.state.agents.map(agent => agent.name));
    this.state = next;
    this.changed.fire(next);
    // Said once, when the agent the person has just set up arrives.
    if (waiting && agents.some(agent => agent.name === waiting) && !known.has(waiting)) {
      await waitingFor(this.context, null);
      void vscode.window.showInformationMessage(`${waiting} is connected to Revim. Try asking it: "Show me the architecture in Revim".`);
    }
  }
  dispose(): void { this.parts.forEach(part => part.dispose()); }
}

interface Row { label: string; description: string; tooltip: string; icon: string; color?: string; command: string }
const CLAUDE = "Claude Code";
/** Claude Code works in the question box, so its row leads there. Other agents still run in a terminal. */
export function connectionRows({ agents, waiting, ai, canStartAgent }: ConnectionState): Row[] {
  const clock = (value: string) => new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const inChat = (name: string) => Boolean(canStartAgent) && name === CLAUDE;
  const chat = "Opens the chat beside the map, where Claude Code works and asks you. Nothing opens in a terminal.";
  const known = agents.some(agent => agent.name === CLAUDE);
  return [
    ...(canStartAgent && !known ? [{ label: CLAUDE, description: "Works in the chat", tooltip: chat, icon: "comment", command: "revim.openChat" }] : []),
    ...agents.map(agent => ({ label: agent.name, description: agent.lastUsedAt ? `Connected, last used ${clock(agent.lastUsedAt)}` : "Connected", tooltip: inChat(agent.name) ? chat : "This agent can read and change the map. Select to start it in a terminal with another model.", icon: "pass-filled", color: "testing.iconPassed", command: inChat(agent.name) ? "revim.openChat" : "revim.startAgent" })),
    ...(waiting && !inChat(waiting) ? [{ label: waiting, description: "Waiting for a new session", tooltip: `Run the command in the terminal, then start a new ${waiting} session in this folder. Sessions that are already open do not see Revim. Select to start one.`, icon: "watch", command: "revim.startAgent" }] : []),
    ...(!agents.length && !waiting ? [{ label: canStartAgent ? "Another agent" : "Coding agent", description: "Not connected", tooltip: "Let the agent you already use read and change the map", icon: "circle-outline", command: "revim.connectAgent" }] : []),
    { label: "Model for questions", description: ai?.name ?? "Not chosen", tooltip: "Answers what you type in the Ask box in Revim. Select to change it.", icon: "comment-discussion", command: "revim.chooseAi" }
  ];
}
/** The same facts in the side bar, where every row leads to what can be changed. */
export class ConnectionsView implements vscode.TreeDataProvider<Row> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  constructor(private readonly connections: Connections) { connections.onDidChange(() => this.changed.fire()); }
  getTreeItem(row: Row): vscode.TreeItem {
    const item = new vscode.TreeItem(row.label);
    item.description = row.description; item.tooltip = row.tooltip;
    item.iconPath = new vscode.ThemeIcon(row.icon, row.color ? new vscode.ThemeColor(row.color) : undefined);
    item.command = { command: row.command, title: row.label };
    item.accessibilityInformation = { label: `${row.label}, ${row.description}` };
    return item;
  }
  getChildren(parent?: Row): Row[] {
    if (parent) return [];
    return connectionRows(this.connections.current);
  }
}
