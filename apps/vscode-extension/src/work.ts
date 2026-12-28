// Runs Claude Code for work on the project and shows it in the question box. Every permission it needs is asked there.
import * as vscode from "vscode";
import { spawn } from "node:child_process";
import { realpath } from "node:fs/promises";
import * as path from "node:path";
import type { AgentMode, WorkAnswer, WorkQuestion } from "@revim/editor";
import { isAgentMode, isModelName, mapServer } from "./agent";
import type { AgentReport } from "@revim/core";
import { Trace } from "./trace";
import { LIVE, claudeEnvironment, pieceOf } from "./claude";

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): Fields[] => Array.isArray(value) ? value.filter(isFields) : [];
const text = (value: unknown): string => typeof value === "string" ? value : "";
const cut = (value: string, limit: number) => value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
const oneLine = (value: string, limit = 160) => cut(value.replace(/\s+/g, " ").trim(), limit);

/** Reading the map changes nothing, so it needs no permission. */
const READS_MAP = ["overview", "outline", "find", "node", "explain", "selection", "vision", "costs", "memory"].map(name => `mcp__revim__revim_${name}`);
const STYLE = "Your replies appear as plain text in a narrow chat panel inside Revim. Write short paragraphs without tables or headings. Revim itself records this request and what it changes, so do not call revim_task.";
const MAX_DETAIL = 6000, MAX_LINE = 32 * 1024 * 1024;

const place = (folder: string, file: string) => { const inside = path.relative(folder, file); return inside && !inside.startsWith("..") && !path.isAbsolute(inside) ? inside.split(path.sep).join("/") : file; };
const target = (folder: string, input: Fields) => { const file = text(input.file_path) || text(input.notebook_path); return file ? place(folder, file) : ""; };

/** One line for a step, or nothing for the agent's own bookkeeping. */
export function describeStep(folder: string, tool: string, input: Fields): string | undefined {
  if (/^(?:ToolSearch|TodoWrite|Task(?:Create|Update|List|Get|Output)|ExitPlanMode|EnterPlanMode|AskUserQuestion)$/.test(tool)) return undefined;
  const file = target(folder, input);
  if (tool === "Read") return `Read ${file}`;
  if (tool === "Write") return `Write ${file}`;
  if (/^(?:Multi|Notebook)?Edit$/.test(tool)) return `Edit ${file}`;
  if (tool === "Bash" || tool === "PowerShell") return `Run ${oneLine(text(input.command))}`;
  if (tool === "Grep" || tool === "Glob") return `Search for ${oneLine(text(input.pattern))}`;
  if (tool === "WebFetch" || tool === "WebSearch") return `Look up ${oneLine(text(input.url) || text(input.query))}`;
  if (tool === "Task" || tool === "Agent") return `Start a helper: ${oneLine(text(input.description))}`;
  if (tool.startsWith("mcp__revim__")) return `Revim: ${tool.slice("mcp__revim__revim_".length).replace(/_/g, " ")}`;
  return `Use ${oneLine(tool.replace(/^mcp__/, "").replace(/__/g, ": "))}`;
}

/** What a person needs to see before saying yes. A cut is always marked, because a hidden part could matter. */
function detailOf(tool: string, input: Fields): string {
  const lines = (sign: string, value: unknown) => text(value).split("\n").map(line => `${sign} ${line}`).join("\n");
  const edits = tool === "MultiEdit" ? list(input.edits) : tool === "Edit" ? [input] : [];
  const whole = edits.length ? edits.map(edit => `${lines("-", edit.old_string)}\n${lines("+", edit.new_string)}${edit.replace_all === true ? "\n(everywhere in this file)" : ""}`).join("\n\n")
    : tool === "Write" ? text(input.content) : tool === "Bash" || tool === "PowerShell" ? text(input.command) : JSON.stringify(input, null, 2);
  return whole.length > MAX_DETAIL ? `${whole.slice(0, MAX_DETAIL)}\n… ${(whole.length - MAX_DETAIL).toLocaleString()} more characters are not shown` : whole;
}

/** Rules that would allow the same thing again. Kept to this task, whatever place was suggested; unknown kinds are not offered. */
function rulesFrom(suggestions: unknown): { label: string; updates: Fields[] } | undefined {
  const all = list(suggestions), names: string[] = [];
  for (const item of all) {
    if (item.type === "setMode" && item.mode === "acceptEdits") names.push("file edits");
    else if (item.type === "addRules" && item.behavior === "allow" && list(item.rules).length) names.push(...list(item.rules).map(rule => rule.ruleContent ? `${text(rule.toolName)}(${text(rule.ruleContent)})` : `every use of ${text(rule.toolName)}`));
    else return undefined;
  }
  return names.length ? { label: `Allow ${cut(names.join(", "), 200)} for this task`, updates: all.map(item => ({ ...item, destination: "session" })) } : undefined;
}

interface Pending { question: WorkQuestion; reply(answer: WorkAnswer): Fields }
/** Turns a permission request into a question, and the person's answer into what Claude Code expects. */
export function questionFrom(folder: string, id: string, request: Fields): Pending {
  const tool = text(request.tool_name), input = isFields(request.input) ? request.input : {};
  const allow = (more: Fields = {}) => ({ behavior: "allow", updatedInput: input, ...more });
  const deny = (message: string) => ({ behavior: "deny", message });
  if (tool === "ExitPlanMode") return {
    question: { id, kind: "plan", title: "Go ahead with this plan?", detail: cut(text(input.plan), 40_000), allow: "Go ahead", deny: "Not yet" },
    // The plan is agreed, not each edit in it, so the work goes on in the mode that asks.
    reply: answer => answer.allow ? allow({ updatedPermissions: [{ type: "setMode", mode: "default", destination: "session" }] }) : deny("The person did not approve this plan. Stop here and wait for what they say next.")
  };
  const choices = tool === "AskUserQuestion" ? list(input.questions).filter(item => text(item.question)).slice(0, 4) : [];
  if (choices.length) return {
    question: { id, kind: "choice", title: "Claude Code asks", allow: "Send", deny: "Skip", choices: choices.map(item => ({ question: text(item.question), many: item.multiSelect === true, options: list(item.options).filter(option => text(option.label)).slice(0, 8).map(option => ({ label: text(option.label), ...(text(option.description) ? { detail: text(option.description) } : {}) })) })) },
    reply: answer => answer.allow ? allow({ updatedInput: { ...input, answers: Object.fromEntries(choices.map((item, at) => [text(item.question), cut(answer.answers?.[at] ?? "", 2000)]).filter(([, value]) => value)) } }) : deny("The person did not answer. Use your judgement, or say what you need.")
  };
  const rules = rulesFrom(request.permission_suggestions), reason = oneLine(text(request.decision_reason), 300), purpose = tool === "Bash" ? oneLine(text(input.description), 200) : "";
  return {
    question: { id, kind: "permission", title: `${describeStep(folder, tool, input) ?? `Use ${tool}`}?`, detail: detailOf(tool, input), ...(purpose || reason ? { note: [purpose, reason].filter(Boolean).join(". ") } : {}), allow: "Allow", deny: "Don't allow", ...(rules ? { always: rules.label } : {}) },
    reply: answer => answer.allow ? allow(answer.always && rules ? { updatedPermissions: rules.updates } : {}) : deny("The person did not allow this. Do not try it another way. Ask what they would like instead.")
  };
}

export interface WorkOptions { model: string; effort: string; mode: AgentMode; resume?: string }
export interface WorkEvents {
  /** Known from the first message, so that work which is stopped can go on later. */
  started(session: string): void;
  /** The next piece of what it thinks or writes. `said` follows with the whole text. */
  piece(kind: "thinking" | "writing", text: string): void;
  step(text: string, id?: string): void;
  stepDone(id: string, failed: boolean): void;
  said(text: string): void;
  ask(question: WorkQuestion): void;
  /** The question no longer needs an answer. */
  withdrawn(id: string): void;
}
export interface Work { done: Promise<{ text: string }>; answer(id: string, answer: WorkAnswer): boolean; stop(): void;
  /** What it reported about its work so far. */
  report(): AgentReport }

/** Starts one request. The person's words travel over the program's input, so no shell ever reads them. */
export async function startWork(context: vscode.ExtensionContext, folder: vscode.Uri, request: string, options: WorkOptions, events: WorkEvents): Promise<Work> {
  if (!vscode.workspace.isTrusted) throw new Error("Trust this workspace before Claude Code works in it");
  const { model, effort, mode, resume } = options, pending = new Map<string, Pending>();
  // Claude Code names files by their real place, also when the project was opened through a link.
  const home = await realpath(folder.fsPath);
  const child = spawn("claude", ["-p", "--input-format", "stream-json", ...LIVE, "--permission-prompt-tool", "stdio",
    "--permission-mode", isAgentMode(mode) ? mode : "manual", "--mcp-config", await mapServer(context), "--allowedTools", READS_MAP.join(","), "--append-system-prompt", STYLE,
    ...(isModelName(model) ? ["--model", model] : []), ...(/^[a-z]+$/.test(effort) ? ["--effort", effort] : []), ...(resume && /^[A-Za-z0-9][\w-]{0,79}$/.test(resume) ? ["--resume", resume] : [])
  ], { cwd: home, env: claudeEnvironment(), stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  const trace = new Trace(home, isAgentMode(mode) ? mode : "manual");
  const send = (value: unknown) => { if (child.stdin.writable) child.stdin.write(`${JSON.stringify(value)}\n`); };
  let stopped = false, force: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (stopped || child.exitCode !== null) return;
    stopped = true; pending.clear();
    child.kill();
    force = setTimeout(() => child.kill("SIGKILL"), 5000);
  };

  const done = new Promise<{ text: string }>((resolve, reject) => {
    let rest = "", errors = "", last = "", result: Fields | undefined, failure: Error | undefined;
    const receive = (message: Fields) => {
      trace.receive(message);
      const piece = pieceOf(message);
      if (piece) { events.piece(piece.kind, piece.text); return; }
      if (message.type === "system" && message.subtype === "init") events.started(text(message.session_id));
      // A helper reports to the agent, which then reports here.
      else if (message.type === "assistant" && !message.parent_tool_use_id && isFields(message.message)) for (const part of list(message.message.content)) {
        if (part.type === "text" && text(part.text).trim()) { last = text(part.text).trim(); events.said(last); }
        else if (part.type === "tool_use") { const step = describeStep(home, text(part.name), isFields(part.input) ? part.input : {}); if (step) events.step(step, text(part.id) || undefined); }
      }
      else if (message.type === "user" && !message.parent_tool_use_id && isFields(message.message)) {
        for (const part of list(message.message.content)) if (part.type === "tool_result") events.stepDone(text(part.tool_use_id), part.is_error === true);
      }
      else if (message.type === "control_request" && isFields(message.request)) {
        const id = text(message.request_id);
        if (message.request.subtype !== "can_use_tool") { send({ type: "control_response", response: { subtype: "error", request_id: id, error: "Revim does not support this request" } }); return; }
        const item = questionFrom(home, id, message.request);
        pending.set(id, item); trace.asked(); events.ask(item.question);
      }
      else if (message.type === "control_cancel_request") { const id = text(message.request_id); if (pending.delete(id)) events.withdrawn(id); }
      else if (message.type === "result") { result = message; child.stdin.end(); }
    };
    child.stdout.setEncoding("utf8").on("data", (part: string) => {
      if (stopped) return;
      rest += part;
      const lines = rest.split("\n"); rest = lines.pop()!;
      if (rest.length > MAX_LINE) { failure = new Error("Claude Code sent more than Revim can read"); stop(); return; }
      for (const line of lines) {
        let message: unknown;
        try { message = JSON.parse(line); } catch { continue; }
        if (isFields(message)) receive(message);
      }
    });
    child.stderr.setEncoding("utf8").on("data", (part: string) => { errors = (errors + part).slice(-4000); });
    child.stdin.on("error", () => undefined);
    child.on("error", error => { failure = (error as NodeJS.ErrnoException).code === "ENOENT" ? new Error("Claude Code was not found on this computer") : error; if (child.pid === undefined) reject(failure); });
    child.on("close", () => {
      clearTimeout(force);
      for (const id of pending.keys()) events.withdrawn(id);
      pending.clear();
      const settle = (error?: Error) => { trace.end(error ? "failed" : stopped ? "stopped" : "finished", error?.message.replace(/^Claude Code said: /, "")); if (error) reject(error); };
      if (failure) settle(failure);
      else if (stopped) { settle(); resolve({ text: last }); }
      else if (result && result.is_error !== true) { settle(); resolve({ text: text(result.result).trim() || last }); }
      else if (/unknown option|invalid.*permission-mode/i.test(errors)) settle(new Error("this Claude Code is too old for Revim. Update it with: claude update"));
      else settle(new Error(`Claude Code said: ${cut(text(result?.result) || list(result?.errors).map(item => text(item.message)).join(" ") || (Array.isArray(result?.errors) ? result.errors.filter(item => typeof item === "string").join(" ") : "") || errors.trim() || "nothing", 400)}`));
    });
  });
  send({ type: "user", message: { role: "user", content: request }, parent_tool_use_id: null });
  return {
    done, stop, report: () => trace.get(),
    answer(id, answer) {
      const item = pending.get(id);
      if (!item) return false;
      pending.delete(id); trace.answered(answer.allow);
      send({ type: "control_response", response: { subtype: "success", request_id: id, response: item.reply(answer) } });
      return true;
    }
  };
}
