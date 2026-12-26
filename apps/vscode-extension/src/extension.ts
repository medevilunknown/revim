import * as vscode from "vscode";
import * as path from "path";
import * as fs from "node:fs/promises";
import {
  analyzeSources,
  isCompatibleDocument,
  mergeGeneratedDocument,
  type GeneratedDocument,
  type SourceInput
} from "./analyzer";

interface RevimNode {
  id: string;
  kind: string;
  title: string;
  summary?: string;
  position: { x: number; y: number };
  sources?: Array<{ path: string; line?: number; symbol?: string }>;
  verified?: string;
}

interface RevimDocument {
  schema: string;
  formatVersion: string;
  project: { name: string; description?: string };
  nodes: RevimNode[];
  relationships: Array<{
    id: string;
    source: string;
    target: string;
    kind: string;
    sourcePort?: string;
    targetPort?: string;
    label?: string;
  }>;
  views?: unknown[];
  annotations?: unknown[];
}

const MAX_SOURCE_FILES = 5000;
const MAX_PREVIEW_FILE_BYTES = 2 * 1024 * 1024;
const SOURCE_FILE_PATTERN = "**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}";
const CONFIG_FILE_PATTERN = "**/{tsconfig,jsconfig}.json";
const SOURCE_EXCLUDE_PATTERN = "**/{node_modules,.git,dist,build,coverage,out,vendor}/**";

class RevimEditorProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = "revim.visualDocument";

  constructor(private readonly context: vscode.ExtensionContext) {}

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel
  ): Promise<void> {
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, "media")
      ]
    };

    const updateWebview = () => {
      const parsed = this.parseDocument(document);
      webviewPanel.webview.postMessage({
        type: "document",
        document: parsed.document,
        error: parsed.error
      });
    };

    const changeSubscription = vscode.workspace.onDidChangeTextDocument(event => {
      if (event.document.uri.toString() === document.uri.toString()) updateWebview();
    });
    webviewPanel.onDidDispose(() => changeSubscription.dispose());

    webviewPanel.webview.onDidReceiveMessage(async message => {
      if (message?.type === "ready") {
        updateWebview();
        return;
      }
      if (message?.type === "edit" && typeof message.document === "object") {
        const nextText = `${JSON.stringify(message.document, null, 2)}\n`;
        const edit = new vscode.WorkspaceEdit();
        edit.replace(
          document.uri,
          new vscode.Range(0, 0, document.lineCount, 0),
          nextText
        );
        await vscode.workspace.applyEdit(edit);
      }
      if (message?.type === "openSource") {
        const source = message.source as { path: string; line?: number };
        const uri = sourceUriFor(document, source?.path);
        if (!uri || !(await isInsideWorkspace(document, uri))) {
          void vscode.window.showWarningMessage("Source reference is missing or outside the workspace.");
          return;
        }
        try {
          const target = await vscode.workspace.openTextDocument(uri);
          const line = Math.max(0, (source.line ?? 1) - 1);
          await vscode.window.showTextDocument(target, {
            selection: new vscode.Range(line, 0, line, 0),
            preview: true
          });
        } catch {
          void vscode.window.showWarningMessage(`Source not found: ${source.path}`);
        }
      }
      if (message?.type === "previewSource") {
        const source = message.source as { path: string; line?: number };
        const nodeId = message.nodeId;
        const uri = sourceUriFor(document, source?.path);
        if (!uri || typeof nodeId !== "string" || !(await isInsideWorkspace(document, uri))) {
          webviewPanel.webview.postMessage({
            type: "sourcePreview",
            nodeId,
            error: "Source reference is missing or outside the workspace."
          });
          return;
        }
        const line = source.line === undefined ? 1 : source.line;
        if (!Number.isInteger(line) || line < 1) {
          webviewPanel.webview.postMessage({
            type: "sourcePreview",
            nodeId,
            error: "Invalid source line reference."
          });
          return;
        }
        try {
          const stat = await vscode.workspace.fs.stat(uri);
          if (stat.size > MAX_PREVIEW_FILE_BYTES) {
            webviewPanel.webview.postMessage({
              type: "sourcePreview",
              nodeId,
              error: "Source file is too large to preview."
            });
            return;
          }
          const content = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
          const allLines = content.split(/\r\n|\r|\n/);
          if (line > allLines.length) {
            webviewPanel.webview.postMessage({
              type: "sourcePreview",
              nodeId,
              error: `Line ${line} does not exist in this file.`
            });
            return;
          }
          const first = Math.max(1, line - 2);
          const last = Math.min(allLines.length, line + 2);
          const lines = allLines.slice(first - 1, last).map((text, index) => ({
            number: first + index,
            text: text.length > 400 ? `${text.slice(0, 400)}…` : text
          }));
          webviewPanel.webview.postMessage({
            type: "sourcePreview",
            nodeId,
            path: source.path,
            line,
            lines
          });
        } catch (error) {
          webviewPanel.webview.postMessage({
            type: "sourcePreview",
            nodeId,
            error: `Could not read ${source.path}: ${errorMessage(error)}`
          });
        }
      }
    });
    webviewPanel.webview.html = this.getHtml(webviewPanel.webview);
  }

  private parseDocument(document: vscode.TextDocument): { document: RevimDocument | null; error: string | null } {
    try {
      const value = JSON.parse(document.getText());
      if (!value || value.formatVersion !== "1.0" || !Array.isArray(value.nodes)) {
        return { document: null, error: "This is not a valid Revim 1.0 document." };
      }
      return { document: value as RevimDocument, error: null };
    } catch (error) {
      return { document: null, error: `Invalid JSON: ${(error as Error).message}` };
    }
  }

  private getHtml(webview: vscode.Webview): string {
    const nonce = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, "media", "editor.js")
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, "media", "editor.css")
    );
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'; img-src ${webview.cspSource} data:;">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link href="${styleUri}" rel="stylesheet">
  <title>Revim</title>
</head>
<body>
  <div id="toolbar">
    <div class="brand">REVIM</div>
    <input id="search" type="search" placeholder="Search nodes" aria-label="Search nodes">
    <button id="undo" title="Undo" aria-label="Undo" disabled>Undo</button>
    <button id="redo" title="Redo" aria-label="Redo" disabled>Redo</button>
    <div id="zoom-controls" aria-label="Canvas zoom">
      <button id="zoom-out" title="Zoom out" aria-label="Zoom out">-</button>
      <span id="zoom-level">100%</span>
      <button id="zoom-in" title="Zoom in" aria-label="Zoom in">+</button>
      <button id="fit-canvas" title="Fit all nodes" aria-label="Fit all nodes">Fit</button>
    </div>
  </div>
  <main>
    <section id="canvas-shell" aria-label="Architecture canvas">
      <svg id="edge-layer" aria-hidden="true"></svg>
      <div id="canvas"></div>
      <div id="minimap"><div id="minimap-content"></div></div>
    </section>
    <aside id="inspector" aria-label="Node inspector">
      <div class="inspector-empty">Select a node to inspect it.</div>
    </aside>
  </main>
  <div id="error" role="alert"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}

function sourceUriFor(document: vscode.TextDocument, sourcePath: unknown): vscode.Uri | undefined {
  if (
    typeof sourcePath !== "string" ||
    sourcePath.length === 0 ||
    sourcePath.includes("\0") ||
    path.posix.isAbsolute(sourcePath.replace(/\\/g, "/")) ||
    path.win32.isAbsolute(sourcePath)
  ) {
    return undefined;
  }
  const relativePath = path.posix.normalize(sourcePath.replace(/\\/g, "/"));
  if (relativePath === "." || relativePath === ".." || relativePath.startsWith("../")) {
    return undefined;
  }
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
  const rootUri = workspaceFolder
    ? workspaceFolder.uri
    : vscode.Uri.joinPath(document.uri, "..");
  return vscode.Uri.joinPath(rootUri, ...relativePath.split("/"));
}

async function isInsideWorkspace(document: vscode.TextDocument, sourceUri: vscode.Uri): Promise<boolean> {
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
  const rootUri = workspaceFolder
    ? workspaceFolder.uri
    : vscode.Uri.joinPath(document.uri, "..");
  if (sourceUri.scheme !== rootUri.scheme) return false;
  if (sourceUri.scheme !== "file") return true;
  try {
    const [rootPath, sourcePath] = await Promise.all([
      fs.realpath(rootUri.fsPath),
      fs.realpath(sourceUri.fsPath)
    ]);
    return sourcePath === rootPath || sourcePath.startsWith(`${rootPath}${path.sep}`);
  } catch {
    return false;
  }
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      RevimEditorProvider.viewType,
      new RevimEditorProvider(context),
      { webviewOptions: { retainContextWhenHidden: true } }
    ),
    vscode.commands.registerCommand("revim.analyzeWorkspace", analyzeWorkspace)
  );
}

async function analyzeWorkspace(): Promise<void> {
  if (!vscode.workspace.isTrusted) {
    void vscode.window.showWarningMessage("Trust this workspace before analyzing its source files.");
    return;
  }
  const folders = vscode.workspace.workspaceFolders;
  if (!folders?.length) {
    void vscode.window.showInformationMessage("Open a workspace folder before running Revim analysis.");
    return;
  }

  const folder = folders.length === 1
    ? folders[0]
    : await vscode.window.showWorkspaceFolderPick({ placeHolder: "Choose a workspace folder to analyze" });
  if (!folder) return;

  const outputUri = vscode.Uri.joinPath(folder.uri, "architecture.revim");
  let outputExists = false;
  try {
    await vscode.workspace.fs.stat(outputUri);
    outputExists = true;
  } catch (error) {
    if (!(error instanceof vscode.FileSystemError) || error.code !== "FileNotFound") {
      void vscode.window.showErrorMessage(`Could not inspect architecture.revim: ${errorMessage(error)}`);
      return;
    }
  }
  if (outputExists) {
    const choice = await vscode.window.showWarningMessage(
      "architecture.revim already exists. Regenerate its code graph? Existing manual nodes, connections, annotations, and saved views will be preserved where possible.",
      { modal: true },
      "Regenerate"
    );
    if (choice !== "Regenerate") return;
  }

  try {
    const sources = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Analyzing ${folder.name} with Revim`,
        cancellable: false
      },
      async progress => {
        const files = await vscode.workspace.findFiles(
          new vscode.RelativePattern(folder, SOURCE_FILE_PATTERN),
          SOURCE_EXCLUDE_PATTERN,
          MAX_SOURCE_FILES + 1
        );
        if (files.length > MAX_SOURCE_FILES) {
          files.length = MAX_SOURCE_FILES;
        }
        const results: SourceInput[] = [];
        const configFiles: SourceInput[] = [];
        let reported = 0;
        for (let index = 0; index < files.length; index += 1) {
          const file = files[index];
          const content = await vscode.workspace.fs.readFile(file);
          const relativePath = path.relative(folder.uri.fsPath, file.fsPath).split(path.sep).join("/");
          results.push({ path: relativePath, content: new TextDecoder().decode(content) });
          const completed = index + 1;
          if (completed % 50 === 0 || completed === files.length) {
            progress.report({
              message: `${completed} / ${files.length} source files`,
              increment: (completed - reported) / files.length * 100
            });
            reported = completed;
          }
        }
        const configUris = await vscode.workspace.findFiles(
          new vscode.RelativePattern(folder, CONFIG_FILE_PATTERN),
          SOURCE_EXCLUDE_PATTERN,
          100
        );
        for (const configUri of configUris) {
          const content = await vscode.workspace.fs.readFile(configUri);
          const relativePath = path.relative(folder.uri.fsPath, configUri.fsPath).split(path.sep).join("/");
          configFiles.push({ path: relativePath, content: new TextDecoder().decode(content) });
        }
        return { sources: results, configFiles };
      }
    );

    if (sources.sources.length === 0) {
      void vscode.window.showInformationMessage(
        "Revim did not find TypeScript or JavaScript files in this workspace folder."
      );
      return;
    }

    const generated = analyzeSources(folder.name, sources.sources, sources.configFiles);
    let previous: Partial<GeneratedDocument> | undefined;
    if (outputExists) {
      const bytes = await vscode.workspace.fs.readFile(outputUri);
      const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
      if (!isCompatibleDocument(parsed)) {
        void vscode.window.showErrorMessage(
          "architecture.revim is not a compatible Revim 1.0 document; it was left unchanged."
        );
        return;
      }
      previous = parsed;
    }
    const document = mergeGeneratedDocument(generated, previous);
    const serialized = `${JSON.stringify(document, null, 2)}\n`;
    await vscode.workspace.fs.writeFile(outputUri, new TextEncoder().encode(serialized));
    const opened = await vscode.workspace.openTextDocument(outputUri);
    await vscode.window.showTextDocument(opened);
    const limitNotice = sources.sources.length === MAX_SOURCE_FILES
      ? ` Analysis was limited to the first ${MAX_SOURCE_FILES} files.`
      : "";
    void vscode.window.showInformationMessage(
      `Revim analyzed ${sources.sources.length} TypeScript/JavaScript files and found ${generated.relationships.length} import relationships.${limitNotice}`
    );
  } catch (error) {
    void vscode.window.showErrorMessage(`Revim analysis failed: ${errorMessage(error)}`);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
