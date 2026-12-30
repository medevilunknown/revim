// What a coding agent reported about one piece of work, and what the code says about the same work. Numbers that were not reported stay absent.
import type { ChangeArea, Changeset, PartChange } from "./changes.js";
import { describeCode } from "./code.js";
import type { GraphIndex } from "./graph.js";

export interface AgentReport {
  agent: string;
  version?: string;
  /** Every model that took part, helpers included. Empty when the agent named none. */
  models: string[];
  mode: string;
  state: "finished" | "stopped" | "failed";
  error?: string;
  startedAt: string;
  seconds: number;
  /** How often each tool was used. A use that was refused is counted too. */
  tools: Record<string, number>;
  /** Files it asked to read or edit. That it asked does not say that it succeeded. */
  read: string[];
  edited: string[];
  /** Commands it asked to run, shortened and without anything that looks like a credential. */
  commands: string[];
  failed: number;
  helperSteps: number;
  permissions: { asked: number; allowed: number; refused: number };
  turns?: number;
  tokens?: { input: number; output: number; cacheRead: number; cacheWritten: number };
  cost?: { usd: number };
}

const plural = (count: number, noun: string) => `${count.toLocaleString("en")} ${noun}${count === 1 ? "" : "s"}`;
const duration = (seconds: number) => seconds < 60 ? `${Math.round(seconds)}s` : `${Math.floor(Math.round(seconds) / 60)}m ${Math.round(seconds) % 60}s`;
/** The report in short lines, for a panel or a terminal. */
export function describeReport(report: AgentReport): string[] {
  const { tokens, cost, permissions, tools } = report, used = Object.entries(tools), steps = used.reduce((sum, [, count]) => sum + count, 0);
  return [
    `${report.agent}${report.version ? ` ${report.version}` : ""}, ${report.models.join(" and ") || "model not reported"}, ${duration(report.seconds)}`,
    steps ? `${plural(steps, "step")}: ${used.sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name} ${count}`).join(", ")}${report.failed ? `. ${report.failed} did not work` : ""}${report.helperSteps ? `. Helpers took ${report.helperSteps} more` : ""}` : "",
    permissions.asked ? `It asked for permission ${plural(permissions.asked, "time")}: ${permissions.allowed} allowed, ${permissions.refused} refused` : "",
    tokens ? `${plural(tokens.input, "token")} in, ${tokens.output.toLocaleString("en")} out, ${tokens.cacheRead.toLocaleString("en")} read from its cache, ${tokens.cacheWritten.toLocaleString("en")} written to it` : "",
    cost ? `USD ${Number(cost.usd.toFixed(4))} by ${report.agent}'s own reckoning at API prices. With a subscription this is not what you pay` : "",
    !tokens && !cost ? `${report.agent} did not report tokens or cost` : "",
    report.state === "failed" ? `It ended with an error${report.error ? `: ${report.error}` : ""}` : report.state === "stopped" ? "It was stopped before it was finished" : ""
  ].filter(Boolean);
}

const partsOf = (area: ChangeArea): PartChange[] => [...area.parts, ...area.areas.flatMap(partsOf)];
const SHOWN = 5;
/** What really is different after the work, and whether that is where the person pointed. It says nothing about whether the change is right. */
export function checkWork(changeset: Changeset, index: GraphIndex, nodeId?: string): string[] {
  const parts = changeset.areas.flatMap(partsOf);
  if (!parts.length) return ["The code is the same as before."];
  const nameOf = (part: PartChange) => part.path ?? part.title;
  const lines = parts.slice(0, SHOWN).map(part => `${nameOf(part)}: ${part.code?.length ? `${part.code.slice(0, 3).map(item => describeCode(item)).join(" ")}${part.code.length > 3 ? ` And ${part.code.length - 3} more.` : ""}` : part.facts.map(fact => fact.text).join("; ")}`);
  if (parts.length > SHOWN) lines.push(`And ${plural(parts.length - SHOWN, "more file")}.`);
  const target = nodeId === undefined ? undefined : index.nodes.get(nodeId);
  if (target) {
    const name = target.presentation?.title ?? target.title, inside = (part: PartChange) => index.lineage(part.nodeId).includes(target.id) || index.lineage(target.id).includes(part.nodeId), outside = parts.filter(part => !inside(part));
    if (outside.length === parts.length) lines.push(`Nothing changed in ${name}, which you selected.`);
    else if (outside.length) lines.push(`Also changed outside ${name}, which you selected: ${outside.slice(0, SHOWN).map(nameOf).join(", ")}${outside.length > SHOWN ? ` and ${outside.length - SHOWN} more` : ""}.`);
  }
  for (const item of changeset.review ?? []) if (item.rule === "outside-request") lines.push(`Was this asked for? ${item.path}: ${item.text}.`);
  return lines;
}
