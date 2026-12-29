// Reads an earlier version of the project out of Git. Nothing is checked out, and no hook or filter runs.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { MAX_CONFIG_FILES, MAX_DOCUMENTS, MAX_DOCUMENT_BYTES, MAX_FORMAT_FILES, MAX_LANGUAGE_FILES, MAX_SETTINGS_BYTES, MAX_SETTINGS_FILES, MAX_SOURCE_BYTES, MAX_SOURCE_FILES, isConfigFile, isDocument, isFormat, isIgnoredPath, isLanguageFile, isSettingsFile, languageSet, type LanguageSet, type SourceInput } from "@revim/analyzer";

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

/** A file in a commit. The id follows from the content, so equal ids mean equal files. */
export interface Blob { path: string; id: string }
export const sameContent = (blob: Blob, content: Buffer): boolean => createHash(blob.id.length === 64 ? "sha256" : "sha1").update(`blob ${content.length}\0`).update(content).digest("hex") === blob.id;
export function readBlobs(root: string, blobs: Blob[]): SourceInput[] {
  if (!blobs.length) return [];
  const output = git(root, ["cat-file", "--batch"], `${blobs.map(item => item.id).join("\n")}\n`);
  let at = 0;
  return blobs.map(({ path }) => {
    const end = output.indexOf(10, at), size = Number(output.subarray(at, end).toString().split(" ")[2]);
    if (!Number.isInteger(size)) throw new Error(`Git could not read ${path}`);
    at = end + size + 2;
    return { path, content: output.subarray(end + 1, end + 1 + size).toString("utf8") };
  });
}
/** Which of these files the project keeps out of Git. */
export function ignoredFiles(root: string, paths: string[]): Set<string> {
  if (!paths.length) return new Set();
  // Git answers "none" with a failure, so an empty line of its own is not an error here.
  try { return new Set(git(root, ["check-ignore", "-z", "--stdin"], paths.join("\0")).toString().split("\0")); } catch { return new Set(); }
}

/** Source files as they were in a commit, with the same limits as a normal scan. */
export function sourcesAt(root: string, commit: string): { sources: SourceInput[]; configFiles: SourceInput[]; truncated: boolean; languages: LanguageSet; settings: Blob[]; /** Texts for people. They are read only when something is compared. */ documents: Blob[]; /** Every file of the commit, also those that Revim does not read. */ files: Set<string> } {
  const settings: Blob[] = [], documents: Blob[] = [], files = new Set<string>();
  const wanted: Array<{ path: string; id: string; config: boolean }> = [];
  let sourceCount = 0, formatCount = 0, configCount = 0, truncated = false;
  const entries = git(root, ["ls-tree", "-r", "-l", "-z", commit]).toString().split("\0");
  const described = entries.flatMap(entry => { const match = /^100\d+ blob ([\da-f]+)\s+(\d+)\t([\s\S]+)$/.exec(entry); return match && Number(match[2]) <= 64 * 1024 && isLanguageFile(match[3]) ? [{ path: match[3], id: match[1] }] : []; }).slice(0, MAX_LANGUAGE_FILES);
  const languages = languageSet(described.map(({ path, id }) => ({ path, content: git(root, ["cat-file", "blob", id]).toString("utf8") })));
  for (const entry of entries) {
    const match = /^(\d+) blob ([\da-f]+)\s+(\d+)\t([\s\S]+)$/.exec(entry);
    if (match) files.add(match[4]);
    // 120000 is a symbolic link: its text is a path, not source.
    if (!match || match[1] === "120000" || Number(match[3]) > MAX_SOURCE_BYTES) continue;
    const path = match[4], config = isConfigFile(path.slice(path.lastIndexOf("/") + 1));
    if (isIgnoredPath(path)) continue;
    if (documents.length < MAX_DOCUMENTS && Number(match[3]) <= MAX_DOCUMENT_BYTES && isDocument(path)) documents.push({ path, id: match[2] });
    const language = config ? undefined : languages.of(path);
    if (!language && settings.length < MAX_SETTINGS_FILES && Number(match[3]) <= MAX_SETTINGS_BYTES && isSettingsFile(path)) settings.push({ path, id: match[2] });
    if (!config && !language) continue;
    if (isFormat(language)) { if (++formatCount > MAX_FORMAT_FILES) continue; wanted.push({ path, id: match[2], config }); continue; }
    if (config ? ++configCount > MAX_CONFIG_FILES : ++sourceCount > MAX_SOURCE_FILES) { truncated ||= !config; continue; }
    wanted.push({ path, id: match[2], config });
  }
  const read = readBlobs(root, wanted), of = (config: boolean) => read.filter((_, at) => wanted[at].config === config);
  return { sources: of(false), configFiles: of(true), truncated, languages, settings, documents, files };
}
