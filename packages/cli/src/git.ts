// Reads an earlier version of the project out of Git. Nothing is checked out, and no hook or filter runs.
import { execFileSync } from "node:child_process";
import { MAX_CONFIG_FILES, MAX_FORMAT_FILES, MAX_LANGUAGE_FILES, MAX_SOURCE_BYTES, MAX_SOURCE_FILES, isConfigFile, isFormat, isIgnoredPath, isLanguageFile, languageSet, type LanguageSet, type SourceInput } from "@revim/analyzer";

/** Settings in a project's own Git configuration can name programs to run, so the ones that could apply are switched off. */
export const SAFE = ["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "protocol.allow=never", "--no-pager", "--no-optional-locks"];
function git(root: string, args: string[], input?: string): Buffer {
  try {
    return execFileSync("git", [...SAFE, ...args], { cwd: root, input, maxBuffer: 1024 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"], timeout: 120_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1" } });
  } catch (error) {
    const { code, stderr } = error as { code?: string; stderr?: Buffer };
    if (code === "ENOENT") throw new Error("Git is not installed, so earlier versions cannot be read");
    throw new Error(stderr?.toString().trim().split("\n")[0] || "Git could not read this project");
  }
}

export interface Revision { commit: string; subject: string; date: string }
export function resolveRevision(root: string, name: string): Revision {
  // Anything starting with a dash would be read as an option.
  if (!/^[\w][\w./@^~{}+-]*$/.test(name)) throw new Error(`Not a revision name: ${name}`);
  let commit: string;
  try { commit = git(root, ["rev-parse", "--verify", "--end-of-options", `${name}^{commit}`]).toString().trim(); }
  catch (error) { throw new Error(/not a git repository/i.test((error as Error).message) ? "This folder is not in a Git repository" : `Git does not know the revision ${name}`); }
  const [date, subject] = git(root, ["show", "-s", "--format=%cI%x00%s", commit]).toString().trimEnd().split("\0");
  return { commit, date, subject };
}
export const headCommit = (root: string): string | undefined => { try { return resolveRevision(root, "HEAD").commit; } catch { return undefined; } };

/** Source files as they were in a commit, with the same limits as a normal scan. */
export function sourcesAt(root: string, commit: string): { sources: SourceInput[]; configFiles: SourceInput[]; truncated: boolean; languages: LanguageSet } {
  const wanted: Array<{ path: string; id: string; config: boolean }> = [];
  let sourceCount = 0, formatCount = 0, configCount = 0, truncated = false;
  const entries = git(root, ["ls-tree", "-r", "-l", "-z", commit]).toString().split("\0");
  const described = entries.flatMap(entry => { const match = /^100\d+ blob ([\da-f]+)\s+(\d+)\t([\s\S]+)$/.exec(entry); return match && Number(match[2]) <= 64 * 1024 && isLanguageFile(match[3]) ? [{ path: match[3], id: match[1] }] : []; }).slice(0, MAX_LANGUAGE_FILES);
  const languages = languageSet(described.map(({ path, id }) => ({ path, content: git(root, ["cat-file", "blob", id]).toString("utf8") })));
  for (const entry of entries) {
    const match = /^(\d+) blob ([\da-f]+)\s+(\d+)\t([\s\S]+)$/.exec(entry);
    // 120000 is a symbolic link: its text is a path, not source.
    if (!match || match[1] === "120000" || Number(match[3]) > MAX_SOURCE_BYTES) continue;
    const path = match[4], config = isConfigFile(path.slice(path.lastIndexOf("/") + 1));
    if (isIgnoredPath(path)) continue;
    const language = config ? undefined : languages.of(path);
    if (!config && !language) continue;
    if (isFormat(language)) { if (++formatCount > MAX_FORMAT_FILES) continue; wanted.push({ path, id: match[2], config }); continue; }
    if (config ? ++configCount > MAX_CONFIG_FILES : ++sourceCount > MAX_SOURCE_FILES) { truncated ||= !config; continue; }
    wanted.push({ path, id: match[2], config });
  }
  const result = { sources: [] as SourceInput[], configFiles: [] as SourceInput[], truncated, languages };
  if (!wanted.length) return result;
  const output = git(root, ["cat-file", "--batch"], `${wanted.map(item => item.id).join("\n")}\n`);
  let at = 0;
  for (const { path, config } of wanted) {
    const end = output.indexOf(10, at);
    const size = Number(output.subarray(at, end).toString().split(" ")[2]);
    if (!Number.isInteger(size)) throw new Error(`Git could not read ${path}`);
    (config ? result.configFiles : result.sources).push({ path, content: output.subarray(end + 1, end + 1 + size).toString("utf8") });
    at = end + size + 2;
  }
  return result;
}
