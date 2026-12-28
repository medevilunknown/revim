// Keeps what Claude Code reports while it works. Only what it says itself is recorded; a missing number stays missing.
import * as path from "node:path";
import { redact, type AgentReport } from "@revim/core";

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): Fields[] => Array.isArray(value) ? value.filter(isFields) : [];
const word = (value: unknown): string | undefined => typeof value === "string" && value ? value.slice(0, 120) : undefined;
const count = (value: unknown): number | undefined => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
const MAX_LISTED = 50;

export class Trace {
  private readonly started = Date.now();
  private readonly report: AgentReport;
  constructor(private readonly folder: string, mode: string) {
    this.report = { agent: "Claude Code", models: [], mode, state: "finished", startedAt: new Date(this.started).toISOString(), seconds: 0, tools: {}, read: [], edited: [], commands: [], failed: 0, helperSteps: 0, permissions: { asked: 0, allowed: 0, refused: 0 } };
  }
  private note(to: string[], value: string): void { if (value && !to.includes(value) && to.length < MAX_LISTED) to.push(value); }
  private model(value: unknown): void { this.note(this.report.models, word(value) ?? ""); }

  receive(message: Fields): void {
    const { report } = this;
    if (message.type === "system" && message.subtype === "init") { this.model(message.model); const version = word(message.claude_code_version); if (version) report.version = version; }
    else if (message.type === "assistant" && isFields(message.message)) for (const part of list(message.message.content)) {
      if (part.type !== "tool_use") continue;
      if (message.parent_tool_use_id) { report.helperSteps += 1; continue; }
      const name = word(part.name) ?? "Unnamed tool", input = isFields(part.input) ? part.input : {}, file = word(input.file_path) ?? word(input.notebook_path);
      report.tools = { ...report.tools, [name]: (Object.hasOwn(report.tools, name) ? report.tools[name] : 0) + 1 };
      if (file) { const inside = path.relative(this.folder, file); this.note(name === "Read" ? report.read : report.edited, inside && !inside.startsWith("..") && !path.isAbsolute(inside) ? inside.split(path.sep).join("/") : file); }
      if (typeof input.command === "string") this.note(report.commands, redact(input.command.replace(/\s+/g, " ").trim()).text.slice(0, 200));
    }
    else if (message.type === "user" && !message.parent_tool_use_id && isFields(message.message)) report.failed += list(message.message.content).filter(part => part.type === "tool_result" && part.is_error === true).length;
    else if (message.type === "result") this.result(message);
  }
  private result(message: Fields): void {
    const { report } = this, byModel = isFields(message.modelUsage) ? Object.entries(message.modelUsage).filter((entry): entry is [string, Fields] => isFields(entry[1])) : [];
    byModel.forEach(([name]) => this.model(name));
    // The numbers for each model include helpers; the plain ones may not.
    const usage = isFields(message.usage) ? message.usage : {};
    const all = byModel.length ? byModel.map(([, item]) => [item.inputTokens, item.outputTokens, item.cacheReadInputTokens, item.cacheCreationInputTokens]) : [[usage.input_tokens, usage.output_tokens, usage.cache_read_input_tokens, usage.cache_creation_input_tokens]];
    if (all.every(([input, output]) => count(input) !== undefined && count(output) !== undefined)) {
      const [input, output, cacheRead, cacheWritten] = [0, 1, 2, 3].map(at => all.reduce((sum, item) => sum + (count(item[at]) ?? 0), 0));
      report.tokens = { input, output, cacheRead, cacheWritten };
    }
    const usd = count(message.total_cost_usd), turns = count(message.num_turns);
    if (usd !== undefined) report.cost = { usd };
    if (turns !== undefined) report.turns = turns;
  }
  asked(): void { this.report.permissions.asked += 1; }
  answered(allowed: boolean): void { this.report.permissions[allowed ? "allowed" : "refused"] += 1; }
  end(state: AgentReport["state"], error?: string): void { this.report.state = state; if (error) this.report.error = redact(error).text.slice(0, 400); this.report.seconds = Math.round((Date.now() - this.started) / 100) / 10; }
  get(): AgentReport { return structuredClone(this.report); }
}
