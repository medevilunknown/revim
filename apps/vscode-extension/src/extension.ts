import * as vscode from "vscode";
import * as path from "path";
import { parseRevim, serializeRevim, validateRevim } from "@revim/format";
import { changeMap, fileChanged, hasUserEdits } from "./save";
import { ENGINEERING, applyPatch, createPatch, mergeDocuments, type DocumentPatch, findContradictions, applyEdits, coverageWarning, proposedChanges, formatReference, validateExplanation, type RevimDocument, type RevimExplanation, type RevimSignature } from "@revim/core";
import { CONFIG_GLOB, LANGUAGE_FOLDER, LANGUAGE_NAMES, MAX_FORMAT_FILES, MAX_SOURCE_FILES, SOURCE_GLOB, isCompatibleDocument, isIgnoredPath } from "@revim/analyzer";
import type { AgentMode, Snapshot, WorkAnswer, WorkEvent } from "@revim/editor";
import { randomBytes, randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { describeInventory, inventory } from "../../../packages/cli/src/resources";
import { isAgentMode, registerAgentSupport } from "./agent";
import { Approvals } from "./approvals";
import { Assistant, isReadable } from "./ai";
import { Conversation } from "./conversation";
import { Voice } from "./voice";
import { Project, isProjectMessage, projectFolder } from "./project";
import { projectLanguages, FolderAnalyzer, isInside } from "./sources";
import { Connections, ConnectionsView } from "./connections";
import { ArchitectureOutline } from "./tree";
import { Updater } from "./update";
import { startWork, type Work } from "./work";

const MAX_PREVIEW_FILE_BYTES = 2 * 1024 * 1024;
const MAX_HISTORY_BYTES = 3 * 1024 * 1024;

class RevimEditorProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = "revim.visualDocument";

  private readonly panels = new Map<string, Set<vscode.WebviewPanel>>();
  /** Nodes to show once a newly opened editor reports that it is ready. */
  private readonly pendingReveals = new Map<string, string>();

  private readonly pendingChats = new Set<string>();
  /** Opens the map with the cursor in its question box. */
  async chat(uri: vscode.Uri): Promise<void> {
    const open = [...(this.panels.get(uri.toString()) ?? [])][0];
    if (open) { open.reveal(); void open.webview.postMessage({ type: "openChat" }); return; }
    this.pendingChats.add(uri.toString());
    await vscode.commands.executeCommand("vscode.openWith", uri, RevimEditorProvider.viewType);
  }
  private readonly pendingExplanations = new Map<string, RevimExplanation>();

  constructor(private readonly context: vscode.ExtensionContext, private readonly assistant: Assistant, private readonly connections: Connections, private readonly approvals: Approvals) {}

  /** Plays an explanation in the editor showing this map, opening it first when needed. */
  async explain(uri: vscode.Uri, explanation: RevimExplanation): Promise<void> {
    const open = [...(this.panels.get(uri.toString()) ?? [])][0];
    if (open) { open.reveal(undefined, true); void open.webview.postMessage({ type: "explanation", explanation }); return; }
    this.pendingExplanations.set(uri.toString(), explanation);
    await vscode.commands.executeCommand("vscode.openWith", uri, RevimEditorProvider.viewType);
  }
  isOpen(uri: vscode.Uri): boolean { return Boolean(this.panels.get(uri.toString())?.size); }

  async reveal(uri: vscode.Uri, nodeId?: string): Promise<void> {
    const key = uri.toString();
    const open = [...(this.panels.get(key) ?? [])][0];
    if (open) {
      open.reveal();
      if (nodeId) void open.webview.postMessage({ type: "reveal", nodeId });
      return;
    }
    if (nodeId) this.pendingReveals.set(key, nodeId);
    await vscode.commands.executeCommand("vscode.openWith", uri, RevimEditorProvider.viewType);
  }

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel
  ): Promise<void> {
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, "media"),
        vscode.Uri.joinPath(this.context.extensionUri, "out")
      ]
    };

    await this.approvals.ready;
    const key = document.uri.toString();
    const historyKey = `revim.history:${key}`;
    const panels = this.panels.get(key) ?? new Set();
    this.panels.set(key, panels.add(webviewPanel));
    let undoable = false;
    const updateWebview = () => {
      const parsed = this.parseDocument(document);
      webviewPanel.webview.postMessage({
        type: "document",
        undoable,
        document: parsed.document,
        error: parsed.error,
        seals: parsed.document ? this.approvals.seals(parsed.document) : [],
        revision: gitRevision(document.uri)
      });
    };

    let asking: AbortController | undefined;
    const root = vscode.workspace.getWorkspaceFolder(document.uri)?.uri ?? vscode.Uri.joinPath(document.uri, "..");
    const voice = new Voice(message => void webviewPanel.webview.postMessage(message));
    /** Files from the picker or a message, as paths inside this project. */
    const inProject = async (files: string[]) => (await Promise.all(files.slice(0, 10).map(async file => !isIgnoredPath(file) && isReadable(file) && sourceUriFor(document, file) && await isInside(root, sourceUriFor(document, file)!) ? [file] : []))).flat();
    const conversation = new Conversation(this.context.workspaceState, key);
    let proposed: { id: string; edits: unknown[]; author: string; question: string; nodeId?: string; text: string } | undefined;
    let work: Work | undefined, session: string | undefined, closed = false, talk = 0, turn = 0;
    const showWork = (event: WorkEvent) => { if (!closed) void webviewPanel.webview.postMessage({ type: "work", event }); };
    /** Claude Code works on the request, and everything it does or asks appears in the question box. */
    const handOver = async (question: string, nodeId: string | undefined, mode: AgentMode, files: string[], kinds: string[], signal: AbortSignal, show: (event: WorkEvent) => void) => {
      const resume = session, mine = talk; // After "new conversation" nothing more is shown or kept of this one.
      let said = "", mineWork: Work | undefined;
      try {
        if (!project || !folder) throw new Error("Open and trust a folder on this computer first");
        const node = parseRevim(document.getText()).nodes.find(item => item.id === nodeId), ai = this.assistant.choice();
        const earlier = resume ? "" : conversation.describe(true);
        if (node) await project.share([formatReference({ type: "part", id: node.id })], question);
        const request = [question, node && "This is about the part selected on the Revim map. Read it with the tool revim_selection.", files.length && `Look at: ${files.join(", ")}`, ...await project.notes(kinds),
          earlier && `Earlier in Revim, for background ("You" is the AI that answered there):\n${earlier}`].filter(Boolean).join("\n\n");
        if (signal.aborted) { show({ kind: "end", text: "Stopped." }); return; }
        const record = await project.startWork(question, node?.id);
        if (signal.aborted) { if (record) await project.dropWork(record); show({ kind: "end", text: "Stopped." }); return; }
        /** Compares the code itself, so that the reader does not have to take the agent's word for it. */
        const compare = async (tell: boolean) => {
          if (!record) return;
          const report = current.report(), active = report.edited.length || report.commands.length || Object.keys(report.tools).some(name => !/^(?:Read|Grep|Glob|LS|ToolSearch|WebFetch|WebSearch|TodoWrite|AskUserQuestion|ExitPlanMode|mcp__revim__.*)$/.test(name));
          if (tell && active) show({ kind: "step", text: "Compare the code with how it was", id: "revim-compare" });
          try { const lines = await project.finishWork(record, report, node?.id); if (tell && active) { show({ kind: "stepDone", id: "revim-compare" }); show({ kind: "checked", text: lines.join("\n") }); } }
          catch { if (tell && active) show({ kind: "stepDone", id: "revim-compare", failed: true }); }
        };
        const current = await startWork(this.context, folder, request, { model: ai?.agent ? ai.model : "", effort: ai?.agent ? ai.effort : "", mode, resume }, {
          started: id => { session = id; },
          piece: (kind, text) => show({ kind, text }),
          step: (text, id) => show({ kind: "step", text, id }),
          stepDone: (id, failed) => show({ kind: "stepDone", id, failed }),
          said: text => { said = text; show({ kind: "said", text }); },
          ask: item => {
            show({ kind: "question", question: item });
            // Nothing goes on until this is answered, so it must not wait unseen behind another tab.
            if (!closed && !webviewPanel.visible) void vscode.window.showInformationMessage("Claude Code needs your answer in Revim.", "Show").then(choice => { if (choice && !closed) webviewPanel.reveal(); });
          },
          withdrawn: id => show({ kind: "withdrawn", id })
        }).catch(async error => { if (record) await project.dropWork(record); throw error; });
        work = mineWork = current;
        const stop = () => current.stop();
        if (signal.aborted) stop(); else signal.addEventListener("abort", stop, { once: true });
        const { text } = await current.done.catch(async error => { await compare(mine === talk); throw error; });
        if (mine === talk && text && text !== said) show({ kind: "said", text });
        await compare(mine === talk);
        if (mine !== talk) return;
        // The code may just have changed, so the reply is only compared with itself.
        for (const item of findContradictions(parseRevim(document.getText()), [{ text }], { againstMap: false })) show({ kind: "warning", text: `Contradiction: ${item.text}` });
        await conversation.add({ id: randomUUID(), question, answer: signal.aborted ? `${text}\n(Stopped before it was finished.)`.trim() : text, outcome: "handed-over", source: true });
        show({ kind: "end", text: signal.aborted ? "Stopped. Changes made so far are still in your files." : "Done." });
      } catch (error) {
        if (resume) session = undefined; // It may be this session that cannot go on.
        throw error;
      } finally { if (work === mineWork) work = undefined; }
    };
    const ask = async (question: string, nodeId: string | undefined, mode: unknown, attached: Array<{ kind: string; label: string }>, notes: string[] = [], shown = question) => {
      asking?.abort();
      const current = asking = new AbortController();
      const report = (state: "busy" | "idle" | "error", message = "") => { if (asking === current && !closed) void webviewPanel.webview.postMessage({ type: "assistant", state, message }); };
      // Once the next request is shown, or a new conversation, nothing more appears of this one.
      const mine = ++turn, show = (event: WorkEvent) => { if (turn === mine) showWork(event); };
      show({ kind: "request", text: shown });
      report("busy");
      try {
        const files = await inProject(attached.filter(item => item.kind === "files").map(item => item.label)), kinds = attached.filter(item => item.kind !== "files").map(item => item.kind);
        if (isAgentMode(mode)) {
          await handOver(question, nodeId, mode, files, kinds, current.signal, show);
          report("idle");
          return;
        }
        const finished = await project?.finished();
        const reply = await this.assistant.ask(parseRevim(document.getText()), root, question, nodeId, current.signal, { progress: { step: (text, id) => { if (!current.signal.aborted) show({ kind: "step", text, id }); }, thinking: text => { if (!current.signal.aborted) show({ kind: "thinking", text }); } }, answerOnly: mode === "ask", files, earlier: source => conversation.describe(source), answers: source => conversation.answers(source), notes: [...notes, ...(finished ? [`Work that coding agents finished in this project:\n${finished}`] : []), ...(project ? await project.notes(kinds) : [])] });
        if (current.signal.aborted) { show({ kind: "end", text: "Stopped." }); return; }
        if (reply) {
          session = undefined; // The coding agent has not seen this answer, so its next task starts fresh with the whole conversation.
          const changes = proposedChanges(reply);
          const explanation: RevimExplanation | undefined = reply.explanation ?? (changes && { protocolVersion: "1.0", title: "Suggested changes", steps: [{ id: "step-1", text: "Your AI suggests these changes to the map.", certainty: "proposed", evidenceRefs: [], actions: [] }] });
          const id = randomUUID(), text = explanation?.steps.map(step => step.text).join("\n") ?? "";
          proposed = changes && { id, edits: changes.length ? reply.edits : [], author: reply.author, question, nodeId, text };
          await conversation.add({ id, question, answer: text, ...(changes?.length ? { changes } : {}), outcome: changes ? "suggested" : "answered", source: reply.source });
          if (explanation) void webviewPanel.webview.postMessage({ type: "explanation", explanation, contradictions: reply.contradictions, ...(proposed ? { proposal: { id: proposed.id, changes } } : {}) });
          if (text) show({ kind: "said", text });
          for (const item of reply.contradictions) show({ kind: "warning", text: `Contradiction: ${item}` });
        }
        show({ kind: "end", text: reply ? "" : "Not sent." });
        report("idle");
      } catch (error) { show({ kind: "end", text: "" }); report("error", `No answer: ${errorMessage(error)}`); }
      finally { if (asking === current) asking = undefined; }
    };
    /** The reader pressed the button of a proposal. Its edits stay on this side, so the canvas can only name them. */
    const approve = async (id: string) => {
      const current = proposed;
      const settle = (state: "ready" | "applied", error?: string) => void webviewPanel.webview.postMessage({ type: "proposal", id, state, ...(error ? { error } : {}) });
      if (current?.id !== id) { settle("ready", "This suggestion is no longer available. Ask again."); return; }
      if (!current.edits.length) {
        if (work) { settle("ready", "Claude Code is still working. Try again when it is done."); return; }
        await ask(`Draft the map edits for the suggestion in NOTES. It answered this question: ${current.question}`.slice(0, 4000), current.nodeId, "map", [], [`Suggestion:\n${current.text}`], "Draft map changes");
        settle("ready");
        return;
      }
      try {
        // The map may have moved on while the reader was deciding, so the edits are checked again.
        const result = applyEdits(parseRevim(document.getText()), current.edits, { author: current.author, reason: current.question.slice(0, 300) });
        if (!result.document) throw new Error(`The map changed in the meantime (${result.errors[0]}). Ask again.`);
        proposed = undefined;
        undoable = true;
        try { if (!await changeMap(document, map => { const now = applyEdits(map, current.edits, { author: current.author, reason: current.question.slice(0, 300) }); if (!now.document) throw new Error(`The map changed in the meantime (${now.errors[0]}). Ask again.`); return now.document; })) throw new Error("VS Code could not change the map."); } catch (error) { proposed = current; throw error; } finally { undoable = false; }
        await conversation.applied(id);
        settle("applied");
      } catch (error) { settle("ready", errorMessage(error)); }
    };
    const changeSubscription = vscode.workspace.onDidChangeTextDocument(event => {
      if (event.document.uri.toString() === document.uri.toString()) updateWebview();
    });
    const trustChanges = this.approvals.onDidChange(updateWebview);
    const remembered = new Map<string, RevimSignature>();
    /** Edits are saved in the order they were made, also when the first one has to wait for the key. */
    let saving: Promise<unknown> = Promise.resolve();
    const liveSync = watchArchitecture(document, webviewPanel);
    const folder = projectFolder(document.uri);
    const project = folder && new Project(this.context, folder, path.posix.relative(folder.path, document.uri.path));
    const sendRecords = async () => { try { if (project) void webviewPanel.webview.postMessage(await project.records()); } catch { /* Without records the map still works. */ } };
    const recordWatcher = folder && vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, ".revim/{tasks,findings,runs}.json"));
    const connectionChanges = this.connections.onDidChange(state => void webviewPanel.webview.postMessage(state));
    recordWatcher?.onDidChange(sendRecords); recordWatcher?.onDidCreate(sendRecords);
    webviewPanel.onDidDispose(() => {
      changeSubscription.dispose();
      trustChanges.dispose();
      if (work) void vscode.window.showInformationMessage("Claude Code stopped because its map was closed. Changes made so far are still in your files.");
      closed = true;
      asking?.abort();
      voice.dispose();
      liveSync.dispose();
      recordWatcher?.dispose();
      connectionChanges.dispose();
      panels.delete(webviewPanel);
      if (!panels.size) this.panels.delete(key);
    });

    webviewPanel.webview.onDidReceiveMessage(async message => {
      if (isProjectMessage(message)) {
        if (!project) return;
        try { const answer = await project.handle(message); if (answer) void webviewPanel.webview.postMessage(answer); }
        catch (error) { void vscode.window.showWarningMessage(`Revim: ${errorMessage(error)}`); }
        return;
      }
      if (message?.type === "importExplanation") {
        const choices = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { "Revim explanation": ["json"] } });
        if (!choices?.[0]) return;
        try {
          const stat = await vscode.workspace.fs.stat(choices[0]);
          if (stat.size > 1024 * 1024) throw new Error("Explanation exceeds 1 MiB.");
          const explanation: unknown = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(choices[0])));
          const validation = validateExplanation(explanation, parseRevim(document.getText()));
          if (!validation.valid) throw new Error(validation.errors.join("; "));
          void webviewPanel.webview.postMessage({ type: "explanation", explanation });
        } catch (error) { void vscode.window.showWarningMessage(`Explanation rejected: ${errorMessage(error)}`); }
        return;
      }
      if (message?.type === "ready") {
        void webviewPanel.webview.postMessage({ type: "history", snapshots: this.context.workspaceState.get<Snapshot[]>(historyKey, []) });
        updateWebview();
        const nodeId = this.pendingReveals.get(key);
        this.pendingReveals.delete(key);
        if (nodeId) void webviewPanel.webview.postMessage({ type: "reveal", nodeId });
        const explanation = this.pendingExplanations.get(key);
        this.pendingExplanations.delete(key);
        if (explanation) void webviewPanel.webview.postMessage({ type: "explanation", explanation });
        void sendRecords();
        void webviewPanel.webview.postMessage(this.connections.current);
        if (this.pendingChats.delete(key)) void webviewPanel.webview.postMessage({ type: "openChat" });
        return;
      }
      if (message?.type === "ask" && typeof message.question === "string" && message.question.trim()) {
        await ask(message.question.trim().slice(0, 4000), typeof message.nodeId === "string" ? message.nodeId : undefined, message.mode,
          (Array.isArray(message.attached) ? message.attached as unknown[] : []).slice(0, 10).filter((item): item is { kind: string; label: string } => typeof item === "object" && item !== null && ["files", "changes", "problems"].includes((item as { kind: string }).kind) && typeof (item as { label: unknown }).label === "string"));
        return;
      }
      if (message?.type === "applyProposal" && typeof message.id === "string") { await approve(message.id); return; }
      if (message?.type === "newConversation") { asking?.abort(); asking = undefined; session = undefined; talk += 1; turn += 1; await conversation.clear(); showWork({ kind: "clear" }); void webviewPanel.webview.postMessage({ type: "assistant", state: "idle", message: "New conversation. Your AI no longer sees the earlier questions." }); return; }
      if (message?.type === "answerWork") { const answer = workAnswer(message.answer); if (typeof message.id === "string" && answer) work?.answer(message.id, answer); return; }
      if (message?.type === "stopAsking") { asking?.abort(); asking = undefined; void webviewPanel.webview.postMessage({ type: "assistant", state: "idle", message: "" }); return; }
      if (message?.type === "connectAgent") { await vscode.commands.executeCommand("revim.connectAgent"); return; }
      if (message?.type === "record") { if (message.on === true) { if (vscode.workspace.isTrusted) void voice.start(message.handsFree === true); } else voice.stop(); return; }
      if ((message?.type === "setModel" || message?.type === "setEffort") && typeof (message.model ?? message.effort) === "string") { await this.assistant.set(message.type === "setModel" ? "model" : "effort", message.model ?? message.effort); return; }
      if (message?.type === "setMode") { if (message.mode === "ask" || message.mode === "map" || isAgentMode(message.mode)) await this.connections.setMode(message.mode); return; }
      if (message?.type === "attachFiles") {
        const picked = await vscode.window.showOpenDialog({ canSelectMany: true, defaultUri: root, title: "Files to send with your question", openLabel: "Add" }) ?? [];
        const paths = picked.map(item => path.posix.relative(root.path, item.path)), usable = await inProject(paths);
        if (usable.length < paths.length) void vscode.window.showInformationMessage("Only source code, .md and .txt files inside this project can be added.");
        void webviewPanel.webview.postMessage({ type: "attached", items: usable.map(label => ({ kind: "files", label })) });
        return;
      }
      if (message?.type === "startAgent") { await vscode.commands.executeCommand("revim.startAgent"); return; }
      if (message?.type === "chooseAi") { await vscode.commands.executeCommand("revim.chooseAi"); return; }
      if (message?.type === "saveHistory" && Array.isArray(message.snapshots)) {
        // Kept in VS Code workspace storage: private to this machine and absent from the repository.
        if (JSON.stringify(message.snapshots).length <= MAX_HISTORY_BYTES) await this.context.workspaceState.update(historyKey, message.snapshots);
        return;
      }
      if (message?.type === "copyText" && typeof message.text === "string" && typeof message.label === "string") {
        await vscode.env.clipboard.writeText(message.text);
        void vscode.window.showInformationMessage(message.label);
        return;
      }
      if (message?.type === "analyze") { await vscode.commands.executeCommand("revim.analyzeWorkspace"); return; }
      if (message?.type === "openAsText") { await vscode.commands.executeCommand("vscode.openWith", document.uri, "default"); return; }
      if (message?.type === "setLiveSync" && typeof message.enabled === "boolean") {
        liveSync.setEnabled(message.enabled);
        return;
      }
      if (message?.type === "edit" && typeof message.document === "object") {
        const validation = validateRevim(message.document);
        if (!validation.valid) {
          void vscode.window.showWarningMessage(`Revim rejected an invalid edit: ${validation.errors[0]}`);
          return;
        }
        const edited = message.document as RevimDocument, named = Array.isArray(message.approvals) ? (message.approvals as unknown[]).filter((item): item is string => typeof item === "string") : [];
        const patch = message.patch as DocumentPatch, signable = (map: RevimDocument) => ({ ...map, nodes: [], relationships: [], evidence: [], annotations: [], views: [] });
        const save = saving.then(async () => {
          // Signing adds to what the person changed, so the change is taken again around it.
          const before = structuredClone(signable(applyPatch(edited, patch, "backward"))), rest = { ...patch.items };
          await this.approvals.sign(edited, named, remembered);
          const signed = createPatch(before, signable(edited));
          for (const key of ["requirements", "costs", "scenarios", "memory", "setAside"] as const) delete rest[key];
          if (!await changeMap(document, map => applyPatch(map, { ...patch, items: { ...rest, ...signed.items }, ...(signed.vision ? { vision: signed.vision } : {}) }))) throw new Error("VS Code could not change the map.");
        });
        saving = save.catch(error => { void vscode.window.showWarningMessage(`Revim could not save your change: ${errorMessage(error)}`); });
        await saving;
        return;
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
          if (source.line !== undefined && (!Number.isInteger(source.line) || source.line < 1)) return;
          const line = Math.min(target.lineCount - 1, Math.max(0, (source.line ?? 1) - 1));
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
    webviewPanel.webview.html = this.getHtml(webviewPanel.webview, liveSync.eligible(), Boolean(project));
  }

  private parseDocument(document: vscode.TextDocument): { document: RevimDocument | null; error: string | null } {
    try {
      const value = parseRevim(document.getText());
      return { document: value, error: null };
    } catch (error) {
      return { document: null, error: (error as Error).message };
    }
  }

  private getHtml(webview: vscode.Webview, live: boolean, project: boolean): string {
    const nonce = randomBytes(16).toString("base64url");
    const resource = (...parts: string[]) => webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, ...parts));
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'; img-src ${webview.cspSource};">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link href="${resource("out", "editor.css")}" rel="stylesheet">
  <title>Revim</title>
</head>
<body>
  <div id="revim" data-live="${live}" data-project="${project}" data-mascot="${resource("media", "mascot")}"><p class="opening">Opening the map…</p></div>
  <script nonce="${nonce}" src="${resource("out", "editor.js")}"></script>
</body>
</html>`;
  }
}

/** An answer comes from a web view, so only an explicit yes counts as one. */
function workAnswer(value: unknown): WorkAnswer | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { allow, always, answers } = value as Record<string, unknown>;
  return { allow: allow === true, always: always === true, ...(Array.isArray(answers) ? { answers: answers.slice(0, 4).map(item => typeof item === "string" ? item : "") } : {}) };
}

/** Current commit, read from the built-in Git extension when it is active. Never starts Git itself. */
function gitRevision(uri: vscode.Uri): string | undefined {
  try {
    const extension = vscode.extensions.getExtension("vscode.git");
    return extension?.isActive ? extension.exports.getAPI(1).getRepository(uri)?.state?.HEAD?.commit : undefined;
  } catch {
    return undefined;
  }
}

/** Watches only generated documents; updates the text buffer so native save/undo remain available. */
function watchArchitecture(document: vscode.TextDocument, panel: vscode.WebviewPanel) {
  let enabled = true;
  let disposed = false;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const folder = vscode.workspace.getWorkspaceFolder(document.uri);
  const status = (state: string, message: string) => {
    if (!disposed) void panel.webview.postMessage({ type: "analysisStatus", status: state, message });
  };
  const eligible = () => {
    if (!enabled || disposed || !folder || !vscode.workspace.isTrusted) return false;
    try {
      const value = parseRevim(document.getText());
      return value.project.map !== ENGINEERING && value.nodes.some(node => node.tags?.includes("auto-generated"));
    } catch { return false; }
  };
  const refresh = async (ticket: number) => {
    if (!eligible() || !folder) return;
    const version = document.version;
    try {
      const text = document.getText(), before = parseRevim(text);
      const analysis = await FolderAnalyzer.for(folder).run(before, () => ticket !== generation || disposed);
      if (!analysis || ticket !== generation || !eligible()) return;
      if (document.version !== version) { schedule(); return; }
      if (analysis.truncated) throw new Error(`Live refresh paused: more than ${MAX_SOURCE_FILES.toLocaleString()} source files.`);
      const validation = validateRevim(analysis.document);
      if (!validation.valid) throw new Error(validation.errors[0]);
      if (!(await changeMap(document, (map, now) => now === text ? analysis.document : mergeDocuments(before, analysis.document, map)))) throw new Error("Document changed during refresh; retry on the next source save.");
      const { problems } = analysis;
      if (problems[0]?.path.startsWith(`${LANGUAGE_FOLDER}/`)) status("error", `${problems[0].path}: ${problems[0].message}`);
      else if (problems.length) status("error", `${problems[0].path}:${problems[0].line} has a syntax error${problems.length > 1 ? `, and ${problems.length - 1} more` : ""}. ${problems.every(item => item.usedEarlierVersion) ? "Showing the last complete version." : "Showing what could be read."}`);
      else status("current", `Up to date with ${analysis.files} files, ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
    } catch (error) {
      if (ticket === generation) status("error", `Showing the last valid graph. ${errorMessage(error)}`);
    }
  };
  const schedule = () => {
    if (!eligible()) return;
    generation += 1;
    const ticket = generation;
    if (timer) clearTimeout(timer);
    status("pending", "Reading your changes…");
    timer = setTimeout(() => { void refresh(ticket); }, 650);
  };
  const watch = (folder: vscode.WorkspaceFolder, pattern: string) => {
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, pattern));
    const changed = (uri: vscode.Uri) => {
      if (!isIgnoredPath(path.posix.relative(folder.uri.path, uri.path))) schedule();
    };
    watcher.onDidChange(changed);
    watcher.onDidCreate(changed);
    watcher.onDidDelete(changed);
    return watcher;
  };
  const watchers = folder ? [SOURCE_GLOB, CONFIG_GLOB, `${LANGUAGE_FOLDER}/*.json`].map(pattern => watch(folder, pattern)) : [];
  if (folder) void projectLanguages(folder.uri).then(set => { if (set.version && !disposed) watchers.push(watch(folder, set.sourceGlob)); });
  // A deleted or renamed folder is one event for the folder, and none for the files in it.
  if (folder) {
    const removed = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, "**"), true, true, false);
    removed.onDidDelete(uri => {
      const relative = path.posix.relative(folder.uri.path, uri.path);
      if (!isIgnoredPath(relative) && document.getText().includes(JSON.stringify(`file:${relative}/`).slice(0, -1))) schedule();
    });
    watchers.push(removed);
  }
  // VS Code keeps unsaved text when the file changes underneath it, so say so instead of silently ignoring an agent.
  if (folder) {
    const own = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.joinPath(document.uri, ".."), path.posix.basename(document.uri.path)));
    own.onDidChange(async () => {
      try { await fileChanged(document); } catch (error) { status("error", errorMessage(error)); }
      if (!hasUserEdits(document)) return;
      const disk = new TextDecoder().decode(await vscode.workspace.fs.readFile(document.uri));
      if (hasUserEdits(document) && disk !== document.getText()) status("error", "The map was changed on disk while you have unsaved changes. Save or revert yours to continue.");
    });
    watchers.push(own);
  }
  return {
    eligible,
    setEnabled(value: boolean) {
      enabled = value;
      generation += 1;
      if (timer) clearTimeout(timer);
      if (enabled) schedule(); else status("paused", "Live analysis paused");
    },
    dispose() {
      disposed = true;
      generation += 1;
      if (timer) clearTimeout(timer);
      watchers.forEach(watcher => watcher.dispose());
    }
  };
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

function isInsideWorkspace(document: vscode.TextDocument, uri: vscode.Uri): Promise<boolean> {
  return isInside(vscode.workspace.getWorkspaceFolder(document.uri)?.uri ?? vscode.Uri.joinPath(document.uri, ".."), uri);
}

/** Shows explanations that a connected agent leaves in `.revim`. They are checked like any other untrusted input. */
function watchExplanations(provider: RevimEditorProvider): vscode.Disposable {
  const watcher = vscode.workspace.createFileSystemWatcher("**/.revim/explanation.json");
  const show = async (uri: vscode.Uri) => {
    const root = vscode.Uri.joinPath(uri, "..", "..");
    const map = vscode.Uri.joinPath(root, "architecture.revim");
    try {
      if (!vscode.workspace.isTrusted || !(await isInside(root, uri)) || (await vscode.workspace.fs.stat(uri)).size > 1024 * 1024) return;
      const explanation: unknown = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)));
      const document = parseRevim(new TextDecoder().decode(await vscode.workspace.fs.readFile(map)));
      const { valid, errors } = validateExplanation(explanation, document);
      if (!valid) throw new Error(errors.join("; "));
      const { title } = explanation as RevimExplanation;
      if (provider.isOpen(map) || await vscode.window.showInformationMessage(`Your agent prepared an explanation: ${title}`, "Show") === "Show") await provider.explain(map, explanation as RevimExplanation);
    } catch (error) { void vscode.window.showWarningMessage(`Explanation rejected: ${errorMessage(error)}`); }
  };
  return vscode.Disposable.from(watcher, watcher.onDidCreate(show), watcher.onDidChange(show));
}

/**
 * VS Code learns about custom editors only after an extension has loaded once, so a map opened in the very first
 * window appears as text. That is corrected a single time; later, text means the reader asked for it.
 */
async function showFirstMaps(context: vscode.ExtensionContext): Promise<void> {
  if (context.globalState.get("revim.started")) return;
  await context.globalState.update("revim.started", true);
  for (const group of vscode.window.tabGroups.all) for (const tab of group.tabs) {
    if (!(tab.input instanceof vscode.TabInputText) || tab.isDirty || !tab.input.uri.path.endsWith(".revim")) continue;
    const { uri } = tab.input;
    await vscode.window.tabGroups.close(tab, true);
    await vscode.commands.executeCommand("vscode.openWith", uri, RevimEditorProvider.viewType, { viewColumn: group.viewColumn, preserveFocus: !tab.isActive });
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const assistant = new Assistant(context);
  const connections = new Connections(context, assistant);
  const approvals = new Approvals(context);
  const provider = new RevimEditorProvider(context, assistant, connections, approvals);
  registerAgentSupport(context, () => void connections.check(), () => assistant.claudeModels());
  const outline = new ArchitectureOutline();
  const updater = new Updater(context);
  updater.start();
  const watcher = vscode.workspace.createFileSystemWatcher("**/*.revim");
  context.subscriptions.push(
    connections, updater, approvals,
    vscode.commands.registerCommand("revim.approvalKeys", async () => { try { await approvals.manage(); } catch (error) { void vscode.window.showWarningMessage(`Revim: ${errorMessage(error)}`); } }),
    vscode.commands.registerCommand("revim.checkForUpdates", async () => {
      try { void vscode.window.showInformationMessage(await updater.check()); } catch (error) { void vscode.window.showWarningMessage(`Revim could not update: ${errorMessage(error)}`); }
    }),
    vscode.window.registerTreeDataProvider("revim.connections", new ConnectionsView(connections)),
    vscode.window.registerTreeDataProvider("revim.architecture", outline),
    watcher, watcher.onDidChange(() => outline.refresh()), watcher.onDidCreate(() => outline.refresh()), watcher.onDidDelete(() => outline.refresh()),
    watchExplanations(provider),
    vscode.commands.registerCommand("revim.openChat", async () => {
      const folders = vscode.workspace.workspaceFolders ?? [];
      const folder = folders.length > 1 ? await vscode.window.showWorkspaceFolderPick({ placeHolder: "Work on which folder?" }) : folders[0];
      if (!folder) { if (!folders.length) void vscode.window.showInformationMessage("Open a project folder first."); return; }
      const map = vscode.Uri.joinPath(folder.uri, "architecture.revim"), exists = async () => { try { await vscode.workspace.fs.stat(map); return true; } catch { return false; } };
      if (!await exists()) { await analyzeWorkspace(folder); if (!await exists()) return; }
      await connections.check();
      await provider.chat(map);
    }),
    vscode.commands.registerCommand("revim.chooseAi", async () => { if (await assistant.choose()) void vscode.window.showInformationMessage("Revim is connected. Select a part of the map and ask about it."); }),
    vscode.commands.registerCommand("revim.forgetAi", () => assistant.forget()),
    vscode.commands.registerCommand("revim.refreshOutline", () => outline.refresh()),
    vscode.commands.registerCommand("revim.reveal", (uri: vscode.Uri, nodeId?: string) => provider.reveal(uri, nodeId)),
    vscode.window.registerCustomEditorProvider(
      RevimEditorProvider.viewType,
      provider,
      { webviewOptions: { retainContextWhenHidden: true } }
    ),
    vscode.commands.registerCommand("revim.analyzeWorkspace", () => analyzeWorkspace()),
    vscode.commands.registerCommand("revim.showResources", showResources),
    vscode.commands.registerCommand("revim.openTools", async () => {
      const folder = vscode.workspace.workspaceFolders?.map(item => projectFolder(item.uri)).find(Boolean);
      if (!folder) { void vscode.window.showInformationMessage("Open and trust a folder on this computer first."); return; }
      try { await new Project(context, folder, "architecture.revim").openTools(); } catch (error) { void vscode.window.showWarningMessage(`Revim: ${errorMessage(error)}`); }
    })
  );
  void showFirstMaps(context);
}

/** Shows what is already on this computer. The page is not saved and is sent nowhere. */
async function showResources(): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.find(item => item.uri.scheme === "file")?.uri.fsPath ?? homedir();
  const page = await vscode.workspace.openTextDocument({ language: "markdown", content: describeInventory(inventory(folder)) });
  await vscode.window.showTextDocument(page, { preview: true });
}

async function analyzeWorkspace(chosen?: vscode.WorkspaceFolder): Promise<void> {
  if (!vscode.workspace.isTrusted) {
    void vscode.window.showWarningMessage("Trust this workspace before analyzing its source files.");
    return;
  }
  const folders = vscode.workspace.workspaceFolders;
  if (!folders?.length) {
    void vscode.window.showInformationMessage("Open a workspace folder before running Revim analysis.");
    return;
  }

  const folder = chosen ?? (folders.length === 1
    ? folders[0]
    : await vscode.window.showWorkspaceFolderPick({ placeHolder: "Choose a workspace folder to analyze" }));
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
    let previous: unknown;
    if (outputExists) {
      previous = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(outputUri)));
      if (!isCompatibleDocument(previous)) {
        void vscode.window.showErrorMessage("architecture.revim is not a compatible Revim 1.0 document; it was left unchanged.");
        return;
      }
    }
    const analysis = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Analyzing ${folder.name} with Revim`, cancellable: true },
      (progress, token) => FolderAnalyzer.for(folder).run(previous, () => token.isCancellationRequested, (done, total) => progress.report({ message: `${done} / ${total} files` })));
    if (!analysis) return;
    if (!analysis.files) {
      void vscode.window.showInformationMessage(`Revim found no source files it can read here. It reads ${LANGUAGE_NAMES}.`);
      return;
    }
    await vscode.workspace.fs.writeFile(outputUri, new TextEncoder().encode(serializeRevim(analysis.document)));
    await vscode.commands.executeCommand("vscode.openWith", outputUri, RevimEditorProvider.viewType);
    const warning = coverageWarning(analysis.document.coverage);
    const notes = [
      warning,
      analysis.truncated && `Only the first ${MAX_SOURCE_FILES.toLocaleString()} files were read.`,
      analysis.skipped && `${analysis.skipped} files were skipped because they are larger than 2 MB or outside the folder.`,
      analysis.unlisted && `${analysis.unlisted} layout and settings files were left out, because a map holds at most ${MAX_FORMAT_FILES} of them.`,
      analysis.problems.length && `${analysis.problems.length} files with syntax errors were partly read.`
    ].filter(Boolean).join(" ");
    void vscode.window[warning ? "showWarningMessage" : "showInformationMessage"](`Revim read ${analysis.files} files and found ${analysis.imports} imports. ${notes}`.trim());
  } catch (error) {
    void vscode.window.showErrorMessage(`Revim analysis failed: ${errorMessage(error)}`);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
