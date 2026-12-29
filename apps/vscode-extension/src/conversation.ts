// What was asked, answered, suggested and applied for one map. Kept in VS Code's storage on this computer, not in the project.
import type { Memento } from "vscode";
import type { TaskRecord } from "@revim/editor";

export interface Exchange {
  id: string;
  question: string;
  answer: string;
  /** Changes to the map that the answer suggested, in words. */
  changes?: string[];
  outcome: "answered" | "suggested" | "applied" | "handed-over";
  /** The AI had read source code, so the answer may repeat some of it. */
  source?: boolean;
}

const PREFIX = "revim.conversation:";
const MAX_EXCHANGES = 12, MAX_CHANGES = 20;
const cut = (text: string, length: number) => text.length > length ? `${text.slice(0, length - 1)}…` : text;
const OUTCOME: Record<Exchange["outcome"], string> = {
  answered: "",
  suggested: "The reader has not applied this.",
  applied: "The reader applied this to the map.",
  "handed-over": "The reader handed this to a coding agent."
};

/** The newest entries that fit, oldest first. */
function newest(entries: string[], limit: number): string {
  const kept: string[] = [];
  for (const entry of [...entries].reverse()) { if (limit < entry.length) break; limit -= entry.length + 2; kept.unshift(entry); }
  return kept.join("\n\n");
}

export class Conversation {
  constructor(private readonly storage: Memento, private readonly map: string) {}

  private get all(): Exchange[] { const stored = this.storage.get<Exchange[]>(PREFIX + this.map); return Array.isArray(stored) ? stored : []; }
  private async keep(exchanges: Exchange[]): Promise<void> { await this.storage.update(PREFIX + this.map, exchanges.length ? exchanges.slice(-MAX_EXCHANGES) : undefined); }

  async add(exchange: Exchange): Promise<void> {
    await this.keep([...this.all, { ...exchange, question: cut(exchange.question, 1000), answer: cut(exchange.answer, 2000),
      ...(exchange.changes ? { changes: exchange.changes.slice(0, MAX_CHANGES).map(change => cut(change, 200)) } : {}) }]);
  }
  async applied(id: string): Promise<void> { await this.keep(this.all.map(item => item.id === id ? { ...item, outcome: "applied" } : item)); }
  async clear(): Promise<void> { await this.keep([]); }

  /** Earlier answers by themselves, to compare a new one with. What may not be sent to an AI stays out here too, because a correction request quotes them. */
  answers(source: boolean): string[] { return this.all.filter(item => source || !item.source).map(item => item.answer).filter(Boolean); }

  /** In words for an AI. Without permission to share source, answers that may quote it stay out. */
  describe(source: boolean, limit = 12_000): string {
    return newest(this.all.filter(item => source || !item.source).map(item => [
      `Reader: ${item.question}`,
      item.answer && `${item.outcome === "handed-over" ? "Coding agent" : "You"}: ${item.answer}`,
      item.changes?.length && `You suggested these map changes:\n${item.changes.map(change => `- ${change}`).join("\n")}`,
      OUTCOME[item.outcome]
    ].filter(Boolean).join("\n")), limit);
  }
}

/** Work that coding agents reported as finished, in words. */
export function finishedWork(tasks: TaskRecord[], limit = 3000): string {
  return newest(tasks.filter(task => task.finishedAt).slice(-8).map(task => `- ${cut(task.title, 200)} (${cut(task.author, 60)}, ${task.finishedAt!.slice(0, 10)}).${task.changeset ? ` ${cut(task.changeset.headline, 300)}` : ""}${task.record === "changed" || task.record === "added" ? " This record was changed outside Revim, so do not rely on it." : ""}`), limit);
}

/** Forgets every conversation of this project. */
export async function forgetConversations(storage: Memento): Promise<void> {
  for (const key of storage.keys()) if (key.startsWith(PREFIX)) await storage.update(key, undefined);
}
