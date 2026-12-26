// Connects coding agents through the bundled local MCP server. Their configuration is never changed without the user.
import * as vscode from "vscode";
import * as fs from "node:fs/promises";
import { existsSync } from "node:fs";
import * as path from "node:path";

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

export function registerAgentSupport(context: vscode.ExtensionContext): void {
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
  if (context.globalState.get("revim.agentVersion") && context.globalState.get("revim.agentVersion") !== version) {
    void stableServer(context).then(() => context.globalState.update("revim.agentVersion", version), () => undefined);
  }
  context.subscriptions.push(vscode.commands.registerCommand("revim.connectAgent", () => connect(context, version)));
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
      void vscode.window.showInformationMessage(`Press Enter in the terminal to connect ${picked.label}. Then ask it something like "Show me the architecture" or "Group the payment files in Revim".`);
    } else {
      await vscode.env.clipboard.writeText(config!);
      void vscode.window.showInformationMessage(file ? `Settings copied. Paste them into ${file} in your project. If the file already lists servers, add only the revim entry.` : "MCP settings copied. Paste them into your agent's MCP configuration.");
    }
  } catch (error) { void vscode.window.showErrorMessage(`Revim could not prepare the connection: ${error instanceof Error ? error.message : String(error)}`); }
}
