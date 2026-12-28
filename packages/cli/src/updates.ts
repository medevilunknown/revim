// Asks GitHub, only when someone runs the command, whether the tools found here have moved on since Revim's descriptions were checked.
import type { ToolManifest } from "@revim/core";

export interface ToolUpdate { id: string; name: string; page: string; described?: string; describedAt: string; latest?: string; releasedAt?: string; newer: boolean; archived: boolean; advisories: Array<{ id: string; severity: string; summary: string; publishedAt: string; page: string }>; error?: string }
/** Reads one JSON address. Undefined means that GitHub has nothing there. */
export type ReadJson = (address: string) => Promise<unknown>;

const API = "https://api.github.com/repos/", MAX_ANSWER = 4 * 1024 * 1024;
const record = (value: unknown): Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
/** Text from strangers, on one line, without control characters or characters that turn the reading direction. */
const plain = (value: unknown, limit = 160): string => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, " ").trim().slice(0, limit) : "";
const day = (value: unknown): string => /^\d{4}-\d{2}-\d{2}/.exec(typeof value === "string" ? value : "")?.[0] ?? "";
const repositoryOf = (tool: ToolManifest): string | undefined => /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(tool.repository ?? "")?.[1];
const version = (text: string) => /\d+(?:\.\d+)+/.exec(text)?.[0].split(".").map(Number);
/** True only when both can be read as versions and the second is higher. */
export function isNewer(described: string, latest: string): boolean {
  const [old, now] = [version(described), version(latest)];
  if (!old || !now) return false;
  for (let index = 0; index < Math.max(old.length, now.length); index += 1) if ((now[index] ?? 0) !== (old[index] ?? 0)) return (now[index] ?? 0) > (old[index] ?? 0);
  return false;
}

export const readGitHub: ReadJson = async address => {
  if (!address.startsWith(API)) throw new Error("Only GitHub is asked");
  const answer = await fetch(address, { headers: { accept: "application/vnd.github+json", "user-agent": "revim" }, redirect: "follow", signal: AbortSignal.timeout(10_000) });
  if (answer.status === 404) return undefined;
  if (answer.status === 403 || answer.status === 429) throw new Error("GitHub answers no more questions for now. Try again in an hour");
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
  const text = await answer.text();
  if (text.length > MAX_ANSWER) throw new Error("GitHub's answer is too large");
  return JSON.parse(text) as unknown;
};

export async function checkUpdates(tools: ToolManifest[], read: ReadJson = readGitHub): Promise<ToolUpdate[]> {
  const waiting = tools.filter(repositoryOf), found: ToolUpdate[] = [];
  const one = async (tool: ToolManifest): Promise<ToolUpdate> => {
    const at = API + repositoryOf(tool)!, checked = tool.checked, result: ToolUpdate = { id: tool.id, name: tool.name, page: tool.repository!, ...(checked.version ? { described: checked.version } : {}), describedAt: checked.date, newer: false, archived: false, advisories: [] };
    try {
      const [about, release, advisories] = [record(await read(at)), record(await read(`${at}/releases/latest`)), await read(`${at}/security-advisories?state=published&per_page=30`)];
      result.archived = about.archived === true;
      const latest = plain(release.tag_name, 60), releasedAt = day(release.published_at);
      if (latest) { result.latest = latest; if (releasedAt) result.releasedAt = releasedAt; result.newer = checked.version ? isNewer(checked.version, latest) : releasedAt > checked.date; }
      for (const item of Array.isArray(advisories) ? advisories.map(record) : []) {
        const publishedAt = day(item.published_at), id = plain(item.ghsa_id, 40);
        if (publishedAt > checked.date && /^GHSA(-[\w]{4}){3}$/.test(id)) result.advisories.push({ id, severity: plain(item.severity, 20) || "unknown", summary: plain(item.summary), publishedAt, page: `${tool.repository!.replace(/\/$/, "")}/security/advisories/${id}` });
      }
    } catch (error) { result.error = plain((error as Error).message); }
    return result;
  };
  // A few at a time, so that a short list is quick and a long one is polite.
  await Promise.all(Array.from({ length: 4 }, async () => { for (let tool = waiting.shift(); tool; tool = waiting.shift()) found.push(await one(tool)); }));
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

export function describeUpdates(updates: ToolUpdate[]): string {
  const lines: string[] = [], quiet: string[] = [];
  for (const item of updates) {
    const news = [
      item.archived ? "The project is archived, so nobody maintains it." : "",
      item.newer ? `${item.latest}${item.releasedAt ? ` came out on ${item.releasedAt}` : " is out"}. Revim's description was written for ${item.described ?? `the state of ${item.describedAt}`}.` : "",
      ...item.advisories.map(entry => `Security notice of ${entry.publishedAt}, ${entry.severity}: ${entry.summary}\n    ${entry.page}`)
    ].filter(Boolean);
    if (item.error) lines.push(`${item.name}: not checked. ${item.error}.`);
    else if (news.length) lines.push(`${item.name}\n  ${news.join("\n  ")}`);
    else quiet.push(item.name);
  }
  if (quiet.length) lines.push(`Nothing new: ${quiet.join(", ")}.`);
  return `${lines.join("\n")}\n\nRevim does not know which version you have installed, and changes nothing. A project without a published notice can still have a problem.`;
}
