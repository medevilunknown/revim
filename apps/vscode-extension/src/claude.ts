// Asks the Claude Code on this computer which models it offers. No question is sent, so nothing is used up.
import { spawn } from "node:child_process";
import { isModelName } from "./agent";

export interface KnownModel { id: string; label: string; detail?: string; efforts: string[]; more?: boolean; auto?: boolean }
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
/** It answers only: no tools, no project extensions, and no record of a session. */
export const ANSWER_ONLY = ["--tools", "", "--safe-mode", "--strict-mcp-config", "--no-session-persistence"];
/** Reports progress while it works. The setting asks for thoughts in readable form; a version that does not know it goes on without. */
export const LIVE = ["--output-format", "stream-json", "--verbose", "--include-partial-messages", "--settings", JSON.stringify({ showThinkingSummaries: true })];
/** The next piece of a thought or an answer, if this message carries one. A thought may stay without words. */
export function pieceOf(message: Record<string, unknown>): { kind: "thinking" | "writing"; text: string } | undefined {
  if (message.type !== "stream_event" || message.parent_tool_use_id) return undefined;
  const event = message.event as { type?: string; content_block?: { type?: string }; delta?: { type?: string; thinking?: unknown; text?: unknown } } | null | undefined;
  if (event?.type === "content_block_start" && event.content_block?.type === "thinking") return { kind: "thinking", text: "" };
  if (event?.type !== "content_block_delta") return undefined;
  if (event.delta?.type === "thinking_delta" && typeof event.delta.thinking === "string") return { kind: "thinking", text: event.delta.thinking };
  return event.delta?.type === "text_delta" && typeof event.delta.text === "string" && event.delta.text ? { kind: "writing", text: event.delta.text } : undefined;
}
export function claudeEnvironment(): NodeJS.ProcessEnv {
  const { ELECTRON_RUN_AS_NODE: _electron, CLAUDECODE: _nested, ...env } = process.env;
  return env;
}

/** Used until Claude Code has answered, and with versions that cannot list their models. These names mean the newest of a kind. */
export const USUAL_MODELS: KnownModel[] = [["", "Default"], ["opus", "Opus"], ["sonnet", "Sonnet"], ["haiku", "Haiku"], ["fable", "Fable"]].map(([id, label]) => ({ id, label, efforts: [...EFFORTS] }));

const words = (value: unknown, limit: number) => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "";
/** Keeps the few fields Revim shows. The same reply also describes the account, which is never read. */
export function readModels(value: unknown): KnownModel[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 60).flatMap((item: Record<string, unknown> | null): KnownModel[] => {
    const name = item?.value, label = words(item?.displayName, 80), detail = words(item?.description, 200);
    if (!item || typeof name !== "string" || !label || !isModelName(name)) return [];
    const levels = Array.isArray(item.supportedEffortLevels) ? item.supportedEffortLevels : [];
    return [{ id: name === "default" ? "" : name, label, ...(detail ? { detail } : {}), efforts: EFFORTS.filter(level => levels.includes(level)), ...(item.overflow === true ? { more: true } : {}), auto: item.supportsAutoMode === true }];
  });
}

/** Resolves to an empty list when Claude Code is missing, too old or silent. */
export function claudeModels(cwd: string): Promise<KnownModel[]> {
  return new Promise(resolve => {
    const child = spawn("claude", ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", ...ANSWER_ONLY], { cwd, env: claudeEnvironment(), stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    let text = "";
    const finish = (models: KnownModel[]) => { clearTimeout(timer); child.kill(); resolve(models); };
    const timer = setTimeout(() => finish([]), 20_000);
    child.on("error", () => finish([]));
    child.on("close", () => finish([]));
    child.stdin.on("error", () => undefined);
    child.stdout.setEncoding("utf8").on("data", (part: string) => {
      text += part;
      if (text.length > 4 * 1024 * 1024) { finish([]); return; }
      const lines = text.split("\n");
      text = lines.pop()!;
      for (const line of lines) try {
        const message = JSON.parse(line) as { type?: string; response?: { response?: { models?: unknown } } };
        if (message.type === "control_response") { finish(readModels(message.response?.response?.models)); return; }
      } catch { /* Not a message. */ }
    });
    child.stdin.write(`${JSON.stringify({ type: "control_request", request_id: "revim-models", request: { subtype: "initialize" } })}\n`);
  });
}
