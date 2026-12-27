// Connects a model the reader chooses. Nothing is sent until they pick one and agree to what leaves the editor.
import * as vscode from "vscode";
import Anthropic from "@anthropic-ai/sdk";
import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { onPath } from "../../../packages/cli/src/resources";
import { isModelName } from "./agent";
import { ANSWER_ONLY, EFFORTS, LIVE, USUAL_MODELS, claudeEnvironment, claudeModels, pieceOf, type KnownModel } from "./claude";
import { GraphIndex, assistantPrompt, readAssistantReply, type AssistantPrompt, type AssistantReply, type RevimDocument } from "@revim/core";
import type { AiChoice } from "@revim/editor";
import { languageOf } from "@revim/analyzer";
import { forgetConversations } from "./conversation";
import { isInside } from "./sources";

type Provider = "claude-code" | "vscode" | "anthropic" | "openai-compatible";
interface Settings { provider: Provider; model: string; baseUrl: string; effort?: string }
/** What a reader adds to one question. Files they pick by hand are sent even when they otherwise share only the map. */
export interface Extras { answerOnly?: boolean; files?: string[]; notes?: string[];
  /** Told what happens while the answer is on its way. */
  progress?: Progress;
  /** The conversation so far, as far as it may be sent. */
  earlier?: (source: boolean) => string;
  /** Earlier answers, which a new one should not contradict. */
  answers?: (source: boolean) => string[] }
export interface Progress { step(text: string, id?: string): void; thinking(text: string): void }
interface Turn { role: "user" | "assistant"; text: string }
interface Consent { destination: string; source: boolean }

const MODELS = "revim.ai.models";
const CLAUDE_MODELS = "revim.ai.claudeModels";
const DEFAULT_CLAUDE = "claude-opus-5-6";
const TIMEOUT = 5 * 60_000;
const MAX_REPLY = 4 * 1024 * 1024;
const CONSENT = "revim.ai.consent";
/** Models whose policy refusals can be retried by the API on another Claude model. */
const HAS_FALLBACK = /^claude-(?:fable-5-[12]|opus-5(?:-[56])?|sonnet-5-[56])$/;

export function settings(): Settings | undefined {
  // Only the user's own settings count: an opened project must not be able to redirect requests or keys.
  const read = (key: string) => vscode.workspace.getConfiguration("revim.ai").inspect<string>(key)?.globalValue?.trim() ?? "";
  const provider = read("provider");
  return provider === "claude-code" || provider === "vscode" || provider === "anthropic" || provider === "openai-compatible" ? { provider, model: read("model"), baseUrl: read("baseUrl").replace(/\/+$/, ""), effort: read("effort") } : undefined;
}
/** Until something is chosen, the Claude Code on this computer is offered. Revim still asks before it sends anything. */
const chosen = (): Settings | undefined => settings() ?? (onPath()("claude") ? { provider: "claude-code", model: "", baseUrl: "" } : undefined);
/** Tells models with similar names apart. */
const contextSize = (tokens: unknown) => typeof tokens === "number" && tokens > 0 ? `Reads up to ${tokens >= 1e6 ? `${Math.round(tokens / 1e5) / 10} million` : `${Math.round(tokens / 1000)} thousand`} tokens` : "";
const describe = (...parts: Array<string | undefined>) => { const detail = parts.filter(Boolean).join(". "); return detail ? { detail } : {}; };
const isLocal = (url: URL) => /^(?:localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(url.hostname);
export function checkedUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Enter a full address, for example http://localhost:11434/v1"); }
  if (url.username || url.password || url.search || url.hash) throw new Error("The address must not contain a password, query or fragment");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal(url))) throw new Error("Use https, or http for a model running on this computer");
  return url;
}
/** Keys are stored per address, so changing the address never sends a key to a different service. */
const secretName = (current: Settings) => current.provider === "anthropic" ? "revim.ai.key:anthropic" : `revim.ai.key:${checkedUrl(current.baseUrl).origin}`;
function destinationOf(current: Settings): { id: string; label: string } {
  if (current.provider === "claude-code") return { id: "claude-code", label: "the service your Claude Code uses, normally Anthropic" };
  if (current.provider === "vscode") return { id: `vscode:${current.model}`, label: `${current.model || "the model chosen in VS Code"}, through VS Code` };
  if (current.provider === "anthropic") return { id: "anthropic", label: "Anthropic (api.anthropic.com)" };
  const url = checkedUrl(current.baseUrl);
  return { id: url.origin, label: isLocal(url) ? `${current.model} on this computer (${url.host})` : url.host };
}

function parsed(line: string): Record<string, unknown> | undefined {
  try { const value: unknown = JSON.parse(line); return typeof value === "object" && value !== null ? value as Record<string, unknown> : undefined; } catch { return undefined; }
}

/**
 * Asks the Claude Code that is already on this computer, with its own sign-in and plan. It gets no tools, no project
 * folder and no extensions, so it can only answer.
 */
function askClaudeCode(model: string, effort: string, system: string, prompt: string, cwd: string, signal: AbortSignal, progress?: Progress): Promise<string> {
  const env = claudeEnvironment();
  const args = ["-p", ...LIVE, ...ANSWER_ONLY, "--system-prompt", system, ...(model ? ["--model", model] : []), ...(effort ? ["--effort", effort] : [])];
  return new Promise((resolve, reject) => {
    const child = execFile("claude", args, { cwd, env, signal, timeout: TIMEOUT, maxBuffer: 8 * MAX_REPLY, windowsHide: true }, (error, stdout, stderr) => {
      const reply = stdout.split("\n").map(parsed).filter(message => message?.type === "result").at(-1);
      const text = typeof reply?.result === "string" ? reply.result : "";
      if (!error && text && !reply?.is_error) { resolve(text); return; }
      if ((error as NodeJS.ErrnoException | null)?.code === "ENOENT") reject(new Error("Claude Code was not found on this computer. Install it, or choose another AI"));
      else if (/unknown option/i.test(stderr)) reject(new Error("this Claude Code is too old for Revim. Update it with: claude update"));
      else reject(new Error(`Claude Code said: ${(text || stderr.trim() || error?.message || "nothing").slice(0, 400)}`));
    });
    let rest = "", writing = false;
    child.stdout?.on("data", (part: string) => {
      const lines = (rest + part).split("\n"); rest = lines.pop()!;
      for (const line of lines) {
        const message = parsed(line), piece = message && pieceOf(message);
        if (piece?.kind === "thinking") progress?.thinking(piece.text);
        // The answer arrives in the form Revim reads, so it is shown when it is complete.
        else if (piece && !writing) { writing = true; progress?.step("Write the answer", "answer"); }
      }
    });
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(prompt);
  });
}

async function openAiRequest(current: Settings, key: string | undefined, route: string, body: unknown, signal: AbortSignal): Promise<unknown> {
  // Redirects are refused so that a key cannot be forwarded to another host.
  const response = await fetch(`${checkedUrl(current.baseUrl).href.replace(/\/+$/, "")}${route}`, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]),
    headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {})
  });
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  for (let size = 0; reader;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_REPLY) { await reader.cancel(); throw new Error("The reply was larger than 4 MB"); }
    chunks.push(value);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  let value: { error?: { message?: string } | string } | undefined;
  try { value = JSON.parse(text); } catch { /* Reported below. */ }
  if (!response.ok) throw new Error(`The service answered ${response.status}: ${(typeof value?.error === "string" ? value.error : value?.error?.message) ?? response.statusText}`.slice(0, 400));
  if (!value) throw new Error("The service did not answer with JSON. Check that the address ends in /v1");
  return value;
}

/** Files that may be sent when the reader shares them. */
export const isReadable = (file: string): boolean => Boolean(languageOf(file)) || /\.(?:md|txt)$/i.test(file);

export class Assistant {
  constructor(private readonly context: vscode.ExtensionContext) {}

  /** Models found when this service was chosen. Kept, so that opening a map never contacts a service. */
  private known(current: Settings): KnownModel[] {
    if (current.provider === "claude-code") return this.claude();
    const stored = this.context.globalState.get<{ from: string; models: KnownModel[] }>(MODELS);
    return stored?.from === `${current.provider}:${current.baseUrl}` ? stored.models : [];
  }
  private claude(): KnownModel[] { return this.context.globalState.get<KnownModel[]>(CLAUDE_MODELS) ?? USUAL_MODELS; }
  private listing?: Promise<KnownModel[]>;
  /** Reads the names and details from Claude Code itself, once per window. */
  async claudeModels(): Promise<KnownModel[]> {
    if (!vscode.workspace.isTrusted || !onPath()("claude")) return this.claude();
    await (this.listing ??= (async () => {
      const place = this.context.globalStorageUri.fsPath;
      await mkdir(place, { recursive: true });
      const models = await claudeModels(place);
      if (models.length) await this.context.globalState.update(CLAUDE_MODELS, models);
      return models;
    })().catch(() => []));
    return this.claude();
  }
  /** Whether the question box shows the models of Claude Code. */
  usesClaudeCode(): boolean { return chosen()?.provider === "claude-code"; }
  private efforts(current: Settings): string[] { return this.known(current).find(item => item.id === current.model)?.efforts ?? []; }
  private effort(current: Settings): string { return current.effort && this.efforts(current).includes(current.effort) ? current.effort : ""; }
  /** What the question box offers for the AI that is connected now. */
  choice(): AiChoice | undefined {
    const current = chosen();
    if (!current) return undefined;
    const own = current.provider === "claude-code", known = this.known(current), label = known.find(item => item.id === current.model)?.label || current.model || current.provider;
    return { name: own ? `${label}, through Claude Code` : label, model: current.model, models: known.slice(0, 60).map(({ efforts: _efforts, ...model }) => model), effort: this.effort(current), efforts: this.efforts(current), ...(own ? { agent: true } : {}) };
  }
  /** Accepts only what the current service offered. */
  async set(key: "model" | "effort", value: string): Promise<void> {
    const current = chosen();
    if (!current || !(key === "model" ? this.known(current).some(item => item.id === value) : value === "" || this.efforts(current).includes(value))) return;
    const configuration = vscode.workspace.getConfiguration("revim.ai");
    if (!settings()) await configuration.update("provider", current.provider, vscode.ConfigurationTarget.Global);
    await configuration.update(key, value || undefined, vscode.ConfigurationTarget.Global);
  }

  private anthropic(key: string | undefined): Anthropic {
    // Without a stored key the SDK uses the sign-in or environment already set up on this computer.
    return new Anthropic({ ...(key ? { apiKey: key } : {}), timeout: TIMEOUT, maxRetries: 1 });
  }

  private async complete(current: Settings, prompt: AssistantPrompt, turns: Turn[], signal: AbortSignal, progress?: Progress): Promise<string> {
    if (current.provider === "claude-code") {
      const place = this.context.globalStorageUri.fsPath;
      await mkdir(place, { recursive: true });
      return askClaudeCode(current.model, this.effort(current), prompt.system, turns.map(turn => turn.role === "assistant" ? `Your earlier reply:\n${turn.text}` : turn.text).join("\n\n"), place, signal, progress);
    }
    if (current.provider === "vscode") {
      const model = (await vscode.lm.selectChatModels(current.model ? { id: current.model } : {}))[0];
      if (!model) throw new Error("VS Code has no language model available. Sign in to GitHub Copilot or another model provider, or choose a different AI");
      const source = new vscode.CancellationTokenSource();
      signal.addEventListener("abort", () => source.cancel(), { once: true });
      // This API has no system role, so the rules open the first message.
      const messages = turns.map((turn, index) => turn.role === "assistant" ? vscode.LanguageModelChatMessage.Assistant(turn.text) : vscode.LanguageModelChatMessage.User(index ? turn.text : `${prompt.system}\n\n${turn.text}`));
      const response = await model.sendRequest(messages, { justification: "Revim answers your question about the architecture map." }, source.token);
      let text = "";
      for await (const part of response.text) { text += part; if (text.length > MAX_REPLY) throw new Error("The reply was larger than 4 MB"); }
      return text;
    }
    const key = await this.context.secrets.get(secretName(current));
    if (current.provider === "anthropic") {
      const model = current.model || DEFAULT_CLAUDE;
      const message = await this.anthropic(key).beta.messages.stream({
        model, max_tokens: 32000, system: prompt.system, messages: turns.map(turn => ({ role: turn.role, content: turn.text })),
        ...(this.effort(current) ? { output_config: { effort: this.effort(current) as "low" } } : {}),
        ...(HAS_FALLBACK.test(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {})
      }, { signal }).finalMessage();
      if (message.stop_reason === "refusal") throw new Error("Claude declined to answer this question");
      if (message.stop_reason === "max_tokens") throw new Error("The answer was cut off. Ask about a smaller part");
      return message.content.flatMap(block => block.type === "text" ? [block.text] : []).join("");
    }
    const value = await openAiRequest(current, key, "/chat/completions", {
      model: current.model, stream: false, messages: [{ role: "system", content: prompt.system }, ...turns.map(turn => ({ role: turn.role, content: turn.text }))]
    }, signal) as { choices?: Array<{ message?: { content?: unknown }; finish_reason?: string }> };
    const choice = value.choices?.[0];
    if (choice?.finish_reason === "length") throw new Error("The answer was cut off. Ask about a smaller part, or raise the model's context size");
    if (typeof choice?.message?.content !== "string") throw new Error("The service sent an empty answer");
    return choice.message.content;
  }

  /** Lets the reader choose a model. Returns false when they back out. */
  async choose(): Promise<boolean> {
    type Item = vscode.QuickPickItem & { provider: Provider; baseUrl?: string };
    const items: Item[] = [
      ...(onPath()("claude") ? [{ provider: "claude-code" as const, label: "Claude Code", detail: "The one already on this computer, with its own sign-in. Counts toward your plan or account. No key needed here." }] : []),
      { provider: "vscode", label: "Models in VS Code", detail: "GitHub Copilot or any model provider you added to VS Code. No key needed here." },
      { provider: "openai-compatible", baseUrl: "http://localhost:11434/v1", label: "Ollama on this computer", detail: "Runs locally. Nothing leaves your computer." },
      { provider: "anthropic", label: "Claude", detail: "Your own Anthropic account. Usage is billed to it." },
      { provider: "openai-compatible", label: "Another service", detail: "Any address that speaks the OpenAI chat format: OpenAI, OpenRouter, LM Studio, vLLM and others." }
    ];
    const picked = await vscode.window.showQuickPick(items, { title: "Choose the AI Revim should use", placeHolder: "Revim works without one. You can change or remove it at any time." });
    if (!picked) return false;
    const next: Settings = { provider: picked.provider, model: "", baseUrl: picked.baseUrl ?? "" };
    let found: KnownModel[] = [];
    try {
      if (next.provider === "claude-code") {
        const model = await vscode.window.showQuickPick(modelItems(await this.claudeModels()), { title: "Choose a model", matchOnDescription: true });
        if (!model) return false;
        const name = model.id ?? await vscode.window.showInputBox({ title: "Model for Claude Code", validateInput: value => isModelName(value) ? undefined : "Enter a model name without spaces" });
        if (name === undefined || name && !isModelName(name)) return false;
        next.model = name;
      } else if (next.provider === "vscode") {
        const models = await vscode.lm.selectChatModels();
        if (!models.length) throw new Error("VS Code has no language model available yet. Sign in to GitHub Copilot or add a model provider, then try again");
        found = models.map(item => ({ id: item.id, label: item.name, efforts: [], ...describe(`From ${item.vendor}`, contextSize(item.maxInputTokens)) }));
        const model = await vscode.window.showQuickPick(found.map(item => ({ label: item.label, description: item.detail, id: item.id })), { title: "Choose a model" });
        if (!model) return false;
        next.model = model.id;
      } else {
        if (!next.baseUrl && next.provider === "openai-compatible") {
          const address = await vscode.window.showInputBox({ title: "Address of the service", value: "https://api.openai.com/v1", ignoreFocusOut: true, validateInput: value => { try { checkedUrl(value); return undefined; } catch (error) { return messageOf(error); } } });
          if (!address) return false;
          next.baseUrl = address.replace(/\/+$/, "");
        }
        if (!picked.baseUrl) {
          const stored = await this.context.secrets.get(secretName(next));
          const key = await vscode.window.showInputBox({
            title: next.provider === "anthropic" ? "Anthropic API key" : `Key for ${checkedUrl(next.baseUrl).host}`, password: true, ignoreFocusOut: true,
            prompt: next.provider === "anthropic" ? "Leave empty if you are already signed in with `ant auth login` or have ANTHROPIC_API_KEY set. Kept in your system's secret storage." : "Leave empty if none is needed. Kept in your system's secret storage, never in settings or the project.", ...(stored ? { placeHolder: "Leave empty to keep the saved key" } : {})
          });
          if (key === undefined) return false;
          if (key.trim()) await this.context.secrets.store(secretName(next), key.trim());
        }
        const models = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Looking for models…" }, () => this.models(next));
        found = models;
        const model = await vscode.window.showQuickPick(models.map(({ id, label, detail }) => ({ id, label, description: [label === id ? "" : id, detail, id === DEFAULT_CLAUDE ? "Recommended" : ""].filter(Boolean).join(". ") })), { title: "Choose a model", matchOnDescription: true });
        if (!model) return false;
        next.model = model.id;
      }
      if (next.provider !== "claude-code") await this.context.globalState.update(MODELS, { from: `${next.provider}:${next.baseUrl}`, models: found });
      const configuration = vscode.workspace.getConfiguration("revim.ai");
      for (const key of ["provider", "model", "baseUrl"] as const) await configuration.update(key, next[key] || undefined, vscode.ConfigurationTarget.Global);
      return true;
    } catch (error) {
      void vscode.window.showErrorMessage(`Revim could not connect: ${this.explain(error, next)}`);
      return false;
    }
  }

  private async models(current: Settings): Promise<KnownModel[]> {
    const key = await this.context.secrets.get(secretName(current));
    if (current.provider === "anthropic") {
      const all: KnownModel[] = [];
      for await (const model of this.anthropic(key).models.list()) {
        const levels = model.capabilities?.effort;
        all.push({ id: model.id, label: model.display_name || model.id, ...describe(contextSize(model.max_input_tokens)), efforts: levels?.supported ? EFFORTS.filter(level => levels[level]?.supported) : [] });
        if (all.length >= 100) break;
      }
      return all.sort((a, b) => Number(b.id === DEFAULT_CLAUDE) - Number(a.id === DEFAULT_CLAUDE));
    }
    const value = await openAiRequest(current, key, "/models", undefined, AbortSignal.timeout(15_000)) as { data?: Array<{ id?: unknown; name?: unknown; context_length?: unknown }> };
    // Some services also send a readable name and a size.
    const models = (value.data ?? []).flatMap((item): KnownModel[] => typeof item.id === "string" ? [{ id: item.id, label: typeof item.name === "string" && item.name.trim() ? item.name.trim().slice(0, 120) : item.id, efforts: [], ...describe(contextSize(item.context_length)) }] : []).sort((a, b) => a.id.localeCompare(b.id));
    if (!models.length) throw new Error("the service lists no models. With Ollama, download one first, for example: ollama pull qwen3");
    return models;
  }

  async forget(): Promise<void> {
    const current = settings();
    if (current && current.provider !== "vscode" && current.provider !== "claude-code") try { await this.context.secrets.delete(secretName(current)); } catch { /* An invalid address has no key. */ }
    for (const key of ["provider", "model", "baseUrl", "effort"]) await vscode.workspace.getConfiguration("revim.ai").update(key, undefined, vscode.ConfigurationTarget.Global);
    await this.context.workspaceState.update(CONSENT, undefined);
    await forgetConversations(this.context.workspaceState);
    void vscode.window.showInformationMessage("Revim is no longer connected to an AI. The key and permission were removed.");
  }

  private async sourceFiles(document: RevimDocument, root: vscode.Uri, nodeId: string | undefined): Promise<Array<{ path: string; content: string }>> {
    if (!nodeId) return [];
    const index = new GraphIndex(document);
    return this.read(root, new Set([index.nodes.get(nodeId), ...index.children(nodeId)].flatMap(node => node?.sources?.map(source => source.path) ?? [])));
  }
  /** Reads project files within a size limit. Only source and written text; never configuration, environment or data files. */
  private async read(root: vscode.Uri, files: Iterable<string>): Promise<Array<{ path: string; content: string }>> {
    const result: Array<{ path: string; content: string }> = [];
    let budget = 60_000;
    for (const file of files) {
      if (result.length >= 6 || budget <= 0) break;
      const uri = vscode.Uri.joinPath(root, ...file.split("/"));
      if (!isReadable(file) || !(await isInside(root, uri))) continue;
      try {
        const content = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)).slice(0, Math.min(24_000, budget));
        budget -= content.length;
        result.push({ path: file, content });
      } catch { /* A missing file simply is not sent. */ }
    }
    return result;
  }

  /** Asks once per project and destination. Returns undefined when the reader declines. */
  private async consent(current: Settings, preview: (source: boolean) => Promise<string>): Promise<Consent | undefined> {
    const destination = destinationOf(current);
    const known = this.context.workspaceState.get<Consent>(CONSENT);
    if (known?.destination === destination.id) return known;
    const choice = await vscode.window.showWarningMessage(`Send this project's map to ${destination.label}?`, {
      modal: true,
      detail: "Your question and the earlier ones of this conversation go with the map: names, descriptions, file paths and connections. You can also include the source of the part you select, which gives better answers. Text that looks like a key or password is removed, but check before sending private code. Revim asks once per project."
    }, "Send Map Only", "Send Map and Source", "See What Is Sent");
    if (!choice) return undefined;
    if (choice === "See What Is Sent") {
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ content: await preview(true), language: "markdown" }), { preview: true });
      return undefined;
    }
    const consent = { destination: destination.id, source: choice === "Send Map and Source" };
    await this.context.workspaceState.update(CONSENT, consent);
    return consent;
  }

  async ask(document: RevimDocument, root: vscode.Uri, question: string, nodeId: string | undefined, signal: AbortSignal, extras: Extras = {}): Promise<(AssistantReply & { author: string; source: boolean }) | undefined> {
    if (!vscode.workspace.isTrusted) throw new Error("Trust this workspace before connecting an AI");
    if (!chosen() && !(await this.choose())) return undefined;
    const current = chosen();
    if (!current) return undefined;
    let sent: string[] = [];
    const build = async (source: boolean) => {
      const read = [...await this.read(root, extras.files ?? []), ...(source ? await this.sourceFiles(document, root, nodeId) : [])];
      const files = read.filter((file, at) => read.findIndex(other => other.path === file.path) === at);
      sent = files.map(file => file.path);
      return assistantPrompt(document, { question, nodeId, files, notes: extras.notes, earlier: extras.earlier?.(source) || undefined, answerOnly: extras.answerOnly });
    };
    const consent = await this.consent(current, async source => { const prompt = await build(source); return `# Everything Revim would send\n\n## Rules\n\n${prompt.system}\n\n## Question and context\n\n${prompt.user}`; });
    if (!consent || signal.aborted) return undefined;
    const prompt = await build(consent.source);
    const author = current.model || current.provider, { progress } = extras;
    for (const what of ["the map", ...sent]) progress?.step(`Read ${what}`);
    const turns: Turn[] = [{ role: "user", text: prompt.user }];
    try {
      const read = async () => readAssistantReply(await this.request(current, prompt, turns, signal, progress), document, author, question, extras.answers?.(consent.source));
      let reply = await read();
      const problems = [...reply.errors, ...reply.contradictions.map(text => `Contradiction: ${text} Check MAP, keep what is right, and say so if an earlier answer was wrong.`)];
      if (problems.length) {
        turns.push({ role: "user", text: `Problems with that reply:\n- ${problems.slice(0, 20).join("\n- ")}\nSend the complete corrected JSON object.` });
        progress?.step(reply.errors.length ? "Correct the answer" : "Check a contradiction in the answer");
        // A usable first answer is better than a broken second one. Its contradictions are shown with it.
        const second = await read();
        if (reply.errors.length || !second.errors.length) reply = second;
      }
      if (reply.errors.length) throw new Error(`the answer could not be used (${reply.errors[0]})`);
      return { ...reply, ...(extras.answerOnly ? { edits: [], preview: undefined } : {}), author, source: consent.source || Boolean(extras.files?.length) };
    } catch (error) {
      if (signal.aborted) return undefined;
      throw new Error(this.explain(error, current));
    }
  }
  private async request(current: Settings, prompt: AssistantPrompt, turns: Turn[], signal: AbortSignal, progress?: Progress): Promise<string> {
    const text = await this.complete(current, prompt, turns, signal, progress);
    turns.push({ role: "assistant", text });
    return text;
  }

  private explain(error: unknown, current: Settings): string {
    if (error instanceof Anthropic.AuthenticationError) return "Anthropic did not accept the sign-in or key. Choose Claude again to enter a new one";
    if (error instanceof Anthropic.NotFoundError) return `${current.model} is not available to this account`;
    if (error instanceof Anthropic.RateLimitError) return "Anthropic's rate limit was reached. Try again shortly";
    if (error instanceof Anthropic.APIConnectionError) return "Anthropic could not be reached";
    if (error instanceof vscode.LanguageModelError) return `${error.message} (${error.code})`;
    if (error instanceof TypeError && current.provider === "openai-compatible") return `nothing answered at ${current.baseUrl}. If the model runs on this computer, start it first`;
    return messageOf(error);
  }
}
/** Models as entries of a list, followed by one for a name that is not listed. */
export const modelItems = (models: KnownModel[]): Array<vscode.QuickPickItem & { id?: string }> => [...models.map(({ id, label, detail }) => ({ id, label, description: detail })), { label: "Type a model name" }];
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);
