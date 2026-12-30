import { trustPublishedKeys } from "./signing.js";
import { acceptRecords, checkReceipts, digestOf, prepareReceipts, recordsWarning, startFits, type RecordState } from "./receipts.js";
import * as fs from "node:fs";
import * as path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { IGNORED_DIRECTORIES, LANGUAGE_FOLDER, MAX_CONFIG_FILES, MAX_DOCUMENTS, MAX_DOCUMENT_BYTES, MAX_FORMAT_FILES, MAX_LANGUAGE_FILES, MAX_SETTINGS_BYTES, MAX_SETTINGS_FILES, MAX_SOURCE_BYTES, MAX_SOURCE_FILES, analyzeSources, inspectCode, isCompatibleDocument, isConfigFile, isDocument, isFormat, isSettingsFile, languageSet, unreadLanguage, mergeGeneratedDocument, settingsChanges, sourceChanges, staleDocuments, type AnalysisCache, type AnalysisProblem, type LanguageSet, type SourceInput, type UseGraph } from "@revim/analyzer";
import { ENGINEERING, adviseTools, applyEdits, applyPatch, canonicalJson, compareMaps, compileContext, composeHarness, coverageSummary, coverageWarning, createPatch, currentFindings, describeChangeset, engineeringMap, fileFingerprint, findRenames, harnessFlows, HARNESS_PRESETS, isEmptyPatch, readHarness, readReport, resolveReference, toolStatuses, type Changeset, type CodeByPath, type CompiledContext, type ContextOptions, type DocumentPatch, type FindingRun, type Harness, type Reference, type RevimDocument, type ToolAdvice, type ToolSightings, type ToolStatus } from "@revim/core";
import { parseRevim, serializeRevim } from "@revim/format";
import { COVERAGE_LIMIT, FINDING_LIMIT, coverChanges, isCobertura, isFileCoverage, isLcov, placer, readCoverage, GraphIndex, readScope, type AgentReport, type FileCoverage, type TaskScope } from "@revim/core";
import { detectTools, loadTools } from "./detect.js";
import { runHarness, type RunOptions, type RunRecord } from "./runner.js";
import { exclusively, isRunning, lockOf, pause } from "./lock.js";
import { headCommit, ignoredFiles, readBlobs, resolveRevision, sameContent, sourcesAt, type Blob, type Revision } from "./git.js";

export const DEFAULT_MAP = "architecture.revim";
/** The map of agents, tools and checks around the code. */
export const TOOLS_MAP = "engineering.revim";
/** The name under which Revim's own results are kept. */
const INSPECTOR = "Revim";
const MAX_MAP_BYTES = 100 * 1024 * 1024;
const MAX_UNSAVED = 5 * 1024 * 1024;

export interface Collected { sources: SourceInput[]; configFiles: SourceInput[]; truncated: boolean; skipped: string[]; unread: string[]; languages: LanguageSet; /** Layout and settings files beyond the limit. */ unlisted: number; /** Paths of settings files. They are read only when something is compared. */ settings: string[]; /** Paths of texts for people. They are read only when something is compared. */ documents: string[] }
/** One version of the project, as far as its documents are concerned. */
interface Written { sources: SourceInput[]; configFiles: SourceInput[]; settings: SourceInput[] }
/** Descriptions of languages that the project brings itself. They are data, and are checked before use. */
export function projectLanguages(root: string): LanguageSet {
  const folder = path.join(root, LANGUAGE_FOLDER);
  let names: string[] = [];
  try { if (fs.lstatSync(folder).isDirectory()) names = fs.readdirSync(folder).filter(name => name.endsWith(".json")).sort().slice(0, MAX_LANGUAGE_FILES); } catch { /* Most projects have none. */ }
  return languageSet(names.flatMap(name => { const file = path.join(folder, name), stat = fs.lstatSync(file); return stat.isFile() && stat.size <= 64 * 1024 ? [{ path: `${LANGUAGE_FOLDER}/${name}`, content: fs.readFileSync(file, "utf8") }] : []; }));
}
/** Reads source text below a folder. Symbolic links are not followed, so nothing outside the folder is read. */
export function collectSources(root: string): Collected {
  const result: Collected = { sources: [], configFiles: [], truncated: false, skipped: [], unread: [], languages: projectLanguages(root), unlisted: 0, settings: [], documents: [] };
  let formats = 0;
  const visit = (directory: string, relative: string): void => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (result.truncated) return;
      const file = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) { if (!IGNORED_DIRECTORIES.includes(entry.name)) visit(path.join(directory, entry.name), file); continue; }
      const config = isConfigFile(entry.name);
      if (entry.isFile() && unreadLanguage(entry.name)) result.unread.push(file);
      const language = config || !entry.isFile() ? undefined : result.languages.of(file);
      if (entry.isFile() && !language && result.settings.length < MAX_SETTINGS_FILES && isSettingsFile(file)) result.settings.push(file);
      if (entry.isFile() && result.documents.length < MAX_DOCUMENTS && isDocument(file)) result.documents.push(file);
      if (!entry.isFile() || !config && !language) continue;
      if (isFormat(language) && ++formats > MAX_FORMAT_FILES) { result.unlisted += 1; continue; }
      if (config ? result.configFiles.length >= MAX_CONFIG_FILES : result.sources.length - Math.min(formats, MAX_FORMAT_FILES) >= MAX_SOURCE_FILES) { if (config) continue; result.truncated = true; return; }
      if (fs.statSync(path.join(directory, entry.name)).size > MAX_SOURCE_BYTES) { result.skipped.push(file); continue; }
      (config ? result.configFiles : result.sources).push({ path: file, content: fs.readFileSync(path.join(directory, entry.name), "utf8") });
    }
  };
  visit(root, "");
  return result;
}

/** The same text on every system, whatever its line ends. */
const textDigest = (text: string) => createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex").slice(0, 32);
const revisionOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);
interface Loaded { file: string; text: string; revision: string; document: RevimDocument }

/** What someone selected in the editor, written there for a connected agent to pick up. */
export interface SharedSelection { references: string[]; objective?: string; at: string }
export interface Task {
  id: string;
  title: string;
  /** What the person asked for, when the agent passed it on. */
  request?: string;
  /** The parts that the request was about, read when the work began. What is said later does not widen it. */
  about?: TaskScope;
  author: string;
  /** One connection of an agent. Two windows of the same product share a name and differ here. */
  session?: string;
  startedAt: string;
  finishedAt?: string;
  /** Set when another session closed the task than the one that started it. */
  finishedBy?: string;
  revision?: string;
  changeset?: Changeset;
  /** What the agent said about its own work, when it ran inside Revim. */
  report?: AgentReport;
  /** Other tasks that were open at the same time, whose changes cannot be told apart from this one's. */
  overlaps?: string[];
}

/** Someone else wrote the map between reading and writing it. */
class MapChanged extends Error {}
/** Does it again on the newer map when someone else saved meanwhile. */
function onNewest<T>(tries: number, work: () => T): T {
  for (let at = 1; ; at += 1) try { return work(); } catch (error) { if (!(error instanceof MapChanged) || at === tries) throw error; pause(Math.random() * 10 * at); }
}
/** Finished work is forgotten first. Open work stays, however much was started after it. */
function latest(tasks: Task[], limit = 50): Task[] {
  let extra = tasks.length - limit;
  return extra <= 0 ? tasks : tasks.filter(task => !(task.finishedAt && extra-- > 0));
}

/** An editor empties a file before it fills it. A file that was changed a moment ago and stops before its end is therefore read again. Time alone does not end this, because a busy computer can use it up before the second look. */
function whenSaved<T>(file: string, read: (text: string) => T): { text: string; value: T } {
  for (let tries = 1, until = Date.now() + 400; ; tries += 1, pause(15)) {
    const text = fs.readFileSync(file, "utf8");
    try { return { text, value: read(text) }; }
    catch (error) { if (text.trimEnd().endsWith("}") || tries >= 10 && Date.now() > until || Date.now() - fs.statSync(file).mtimeMs > 1000) throw error; }
  }
}
/** The only way agents reach the disk: `.revim` files inside one folder, validated on the way in and out. */
export class MapStore {
  readonly root: string;
  private readonly undoStack: Array<{ file: string; patch: DocumentPatch; changes: string[] }> = [];
  private readonly cache: AnalysisCache = new Map();
  private readonly session = randomUUID();

  constructor(root: string) {
    this.root = fs.realpathSync(path.resolve(root));
    if (!fs.statSync(this.root).isDirectory()) throw new Error(`Not a folder: ${this.root}`);
  }

  private locate(name = DEFAULT_MAP): string {
    if (!name.endsWith(".revim") || name.includes("\0")) throw new Error("Name a .revim file inside the project");
    const file = path.resolve(this.root, name);
    const outside = (value: string) => value !== this.root && !value.startsWith(this.root + path.sep);
    if (outside(file)) throw new Error("The map must be inside the project folder");
    // A link could point anywhere, so the real location is what counts.
    const real = fs.existsSync(file) ? fs.realpathSync(file) : path.join(fs.existsSync(path.dirname(file)) ? fs.realpathSync(path.dirname(file)) : path.dirname(file), path.basename(file));
    if (outside(real)) throw new Error("The map must be inside the project folder");
    return real;
  }
  exists(name?: string): boolean { return fs.existsSync(this.locate(name)); }

  read(name?: string): Loaded {
    trustPublishedKeys();
    const file = this.locate(name);
    if (!fs.existsSync(file)) throw new Error(`${path.relative(this.root, file)} does not exist yet. Call revim_refresh to create it from the source code`);
    if (fs.statSync(file).size > MAX_MAP_BYTES) throw new Error("The map is larger than 100 MB");
    const { text, value } = whenSaved(file, parseRevim);
    return { file, text, revision: revisionOf(text), document: value };
  }

  /** Replaces the file in one step, and only if nobody changed it since it was read. */
  private write(file: string, expected: string | null, document: RevimDocument): string {
    const text = serializeRevim(document), folder = path.dirname(file), prefix = `.${path.basename(file)}.`;
    const temporary = path.join(folder, `${prefix}${process.pid}.${randomUUID()}.tmp`);
    try {
      fs.writeFileSync(temporary, text, { flag: "wx" });
      // Comparing and replacing are two steps, so only one process may be between them.
      exclusively(lockOf(file), () => {
        const current = fs.existsSync(file) ? revisionOf(fs.readFileSync(file, "utf8")) : null;
        if (current !== expected) throw new MapChanged("The map changed while this edit was being prepared. Read it again and retry");
        fs.renameSync(temporary, file);
        // Left behind by processes that were stopped by force.
        for (const name of fs.readdirSync(folder)) if (name.startsWith(prefix) && name.endsWith(".tmp")) { const pid = Number(/^\d+/.exec(name.slice(prefix.length))?.[0]); if (pid && pid !== process.pid && !isRunning(pid)) fs.rmSync(path.join(folder, name), { force: true }); }
      });
    } finally { fs.rmSync(temporary, { force: true }); }
    return revisionOf(text);
  }

  /** Edits name parts by id, so when someone else saved the map meanwhile, they are checked and applied again on the newer one. An agent that names a revision decides that itself. */
  edit(edits: unknown, options: { author: string; reason: string; map?: string; revision?: string; dryRun?: boolean }) {
    return onNewest(options.revision ? 1 : 20, () => this.editOnce(edits, options));
  }
  private editOnce(edits: unknown, options: { author: string; reason: string; map?: string; revision?: string; dryRun?: boolean }) {
    const loaded = this.read(options.map);
    if (options.revision && options.revision !== loaded.revision) throw new Error(`The map changed since revision ${options.revision}. It is now ${loaded.revision}; read it again before editing`);
    const result = applyEdits(loaded.document, edits, options);
    if (!result.document) throw new Error(`Nothing was changed:\n- ${result.errors.join("\n- ")}`);
    if (options.dryRun) { serializeRevim(result.document); return { applied: false, changes: result.changes, revision: loaded.revision }; }
    const revision = this.write(loaded.file, loaded.revision, result.document);
    this.undoStack.push({ file: loaded.file, patch: createPatch(loaded.document, result.document), changes: result.changes });
    if (this.undoStack.length > 50) this.undoStack.shift();
    return { applied: true, changes: result.changes, revision };
  }

  /** Reverts the latest edit made through this process, keeping anything that changed since. */
  undo() {
    const last = this.undoStack.at(-1);
    if (!last) throw new Error("There is no edit from this session to undo");
    const revision = onNewest(20, () => { const loaded = this.read(last.file); return this.write(loaded.file, loaded.revision, applyPatch(loaded.document, last.patch, "backward")); });
    this.undoStack.pop();
    return { undone: last.changes, revision };
  }

  /** The map as the source files are now, without saving it. */
  private scan(previous: RevimDocument | undefined) {
    const collected = collectSources(this.root);
    if (!collected.sources.length) throw new Error(`No supported source files were found.${collected.unread.length ? ` Revim cannot read ${[...new Set(collected.unread.map(file => unreadLanguage(file)))].join(", ")} yet.` : ""}`);
    const problems: AnalysisProblem[] = [];
    let uses: UseGraph | undefined;
    const generated = analyzeSources(path.basename(this.root), collected.sources, collected.configFiles, { cache: this.cache, problems, unread: collected.unread, languages: collected.languages, ...(collected.truncated ? { limit: MAX_SOURCE_FILES } : {}), uses: graph => { uses = graph; } });
    return { uses, document: mergeGeneratedDocument(generated, previous as Parameters<typeof mergeGeneratedDocument>[1]), collected, problems, imports: generated.relationships.filter(edge => edge.id.startsWith("import:")).length, unimported: generated.relationships.filter(edge => edge.id.startsWith("code-use:")).length };
  }

  /** The map as it would have been drawn at a commit, with today's names and groups so that the two line up. */
  at(name: string, current?: RevimDocument): { document: RevimDocument; revision: Revision; truncated: boolean; sources: SourceInput[]; languages: LanguageSet; uses?: UseGraph; settings: Blob[]; configFiles: SourceInput[]; documents: Blob[]; files: Set<string> } {
    const revision = resolveRevision(this.root, name);
    const { sources, configFiles, truncated, languages, settings, documents, files } = sourcesAt(this.root, revision.commit);
    let uses: UseGraph | undefined;
    const generated = analyzeSources(path.basename(this.root), sources, configFiles, { languages, uses: graph => { uses = graph; } });
    // Parts that people added by hand are not in any commit, so they appear unchanged on both sides.
    const document = mergeGeneratedDocument(generated, current as Parameters<typeof mergeGeneratedDocument>[1]);
    return { document, revision, truncated, sources, languages, uses, settings, configFiles, documents, files };
  }
  /** Settings files that are not as they were in a commit, in both versions. New ones that Git ignores are the person's own and are left out. */
  private changedSettings(committed: Blob[], paths: string[]): { before: SourceInput[]; after: SourceInput[] } {
    const known = new Map(committed.map(item => [item.path, item])), here = new Set(paths), read: Array<{ path: string; content: Buffer }> = [];
    for (const file of paths) {
      const place = path.join(this.root, file);
      try { if (fs.statSync(place).size > MAX_SETTINGS_BYTES) { here.delete(file); known.delete(file); continue; } const content = fs.readFileSync(place), blob = known.get(file); if (!blob || !sameContent(blob, content)) read.push({ path: file, content }); }
      catch { here.delete(file); }
    }
    const ignored = ignoredFiles(this.root, read.filter(file => !known.has(file.path)).map(file => file.path)), after = read.filter(file => !ignored.has(file.path)), different = new Set(after.map(file => file.path));
    return { before: readBlobs(this.root, [...known.values()].filter(item => different.has(item.path) || !here.has(item.path))), after: after.map(file => ({ path: file.path, content: file.content.toString("utf8") })) };
  }
  /** What is different inside the files that both versions have. */
  private inside(before: { document: Pick<RevimDocument, "nodes" | "relationships">; sources: SourceInput[] }, after: { document: RevimDocument; sources: SourceInput[]; languages: LanguageSet; uses?: UseGraph }): CodeByPath {
    const nodes = new Map(after.document.nodes.map(node => [node.id, node]));
    const renames = findRenames(before.document, after.document), code = sourceChanges(before.sources, after.sources, file => fileFingerprint(nodes.get(`file:${file}`)), { uses: after.uses, languages: after.languages, renames });
    const coverage = this.coverage();
    if (!coverage.size) return code;
    const origin = new Map([...renames].map(([from, to]) => [to.replace(/^file:/, ""), from.replace(/^file:/, "")])), old = new Map(before.sources.map(source => [source.path, source.content]));
    for (const { path: file, content } of after.sources) {
      const measured = coverage.get(file), fingerprint = fileFingerprint(nodes.get(`file:${file}`)), earlier = old.get(file) ?? old.get(origin.get(file) ?? "");
      if (!measured || fingerprint === undefined || earlier === content) continue;
      code[file] = { ...code[file] ?? { fingerprint, changes: [] }, ran: coverChanges(measured, textDigest(content), earlier, content) };
    }
    return code;
  }

  /** Adds what documents still say about the earlier version. Those of the earlier one are always read from the commit. */
  private behind(map: RevimDocument, before: Written & { documents: Blob[]; files: Set<string> }, after: Written & { documents: Array<Blob | string>; /** Missing for the folder as it is. */ files?: Set<string> }, code: CodeByPath): void {
    const known = new Map(before.documents.map(item => [item.path, item])), old = new Map<string, string>(), now = new Map<string, string>(), fetch: Blob[] = [];
    for (const item of after.documents) {
      const file = typeof item === "string" ? item : item.path, blob = known.get(file);
      // What is said in a new document was written with the change.
      if (!blob) continue;
      if (typeof item !== "string") { fetch.push(blob); if (item.id !== blob.id) now.set(file, readBlobs(this.root, [item])[0].content); continue; }
      try { const place = path.join(this.root, file); if (fs.statSync(place).size > MAX_DOCUMENT_BYTES) continue; const content = fs.readFileSync(place), text = content.toString("utf8"); now.set(file, text); if (sameContent(blob, content)) old.set(file, text); else fetch.push(blob); }
      catch { /* It went away meanwhile. */ }
    }
    for (const { path: file, content } of readBlobs(this.root, fetch)) old.set(file, content);
    const texts = [...old].map(([file, content]) => ({ path: file, before: content, after: now.get(file) ?? content }));
    // A README is among the files that Revim reads for the map. It is what is asked about here, not what answers.
    const all = (version: Written) => { const files = new Map([...version.sources, ...version.configFiles, ...version.settings].map(file => [file.path, file])); return [...files.values()].filter(file => !isDocument(file.path)); };
    const found = staleDocuments(texts, all(before), all(after), code, { was: file => before.files.has(file), is: file => after.files?.has(file) ?? fs.existsSync(path.join(this.root, file)) });
    // Instructions for agents are drawn on the map, and may have an entry of their own.
    if (Object.keys(found).length) { const nodes = new Map(map.nodes.map(node => [node.id, node])); for (const [file, stale] of Object.entries(found)) code[file] = { ...code[file] ?? { fingerprint: fileFingerprint(nodes.get(`file:${file}`)) ?? "", changes: [] }, stale }; }
  }

  /** What changed in the source between two commits, or between a commit and the files as they are now. */
  changes(options: { since?: string; until?: string; map?: string; /** What the change was for, in the words of the person who asks. */ request?: string } = {}): { from: Revision; to?: Revision; changeset: Changeset; code: CodeByPath; before: RevimDocument; after: RevimDocument; /** The map as it is now, also when an earlier version is looked at. */ now: RevimDocument } {
    const known = this.exists(options.map) ? this.read(options.map).document : undefined;
    const now = () => { const { document, uses, collected } = this.scan(known); return { document, uses, sources: collected.sources, languages: collected.languages, revision: undefined, truncated: false, settings: collected.settings, configFiles: collected.configFiles, documents: collected.documents, files: undefined }; };
    const after = options.until ? this.at(options.until, known) : now();
    const before = this.at(options.since ?? "HEAD", after.document);
    const ids = (list: Blob[]) => new Map(list.map(item => [item.path, item.id])), blobs = "revision" in after && after.revision ? after.settings as Blob[] : undefined;
    const differ = (list: Blob[], other: Blob[]) => { const known = ids(other); return readBlobs(this.root, list.filter(item => known.get(item.path) !== item.id)); };
    const settings = blobs ? { before: differ(before.settings, blobs), after: differ(blobs, before.settings) } : this.changedSettings(before.settings, after.settings as string[]);
    const code = { ...this.inside(before, after), ...settingsChanges(settings.before, settings.after) };
    this.behind(after.document, { ...before, settings: settings.before }, { sources: after.sources, configFiles: after.configFiles, settings: settings.after, documents: after.documents, files: after.files }, code);
    const changeset = compareMaps(before.document, after.document, { code, ...(options.request?.trim() ? { scope: readScope(new GraphIndex(before.document), options.request, "person") } : {}) });
    if (before.truncated || after.truncated) changeset.limits.push(`Only the first ${MAX_SOURCE_FILES} files of a version were read.`);
    return { from: before.revision, ...(after.revision ? { to: after.revision } : {}), changeset, code, before: before.document, after: after.document, now: known ?? after.document };
  }

  // ---- Local records. They stay in .revim, which ignores itself in Git. ----------------------
  private folder(): string {
    const folder = path.join(this.root, ".revim");
    fs.mkdirSync(folder, { recursive: true });
    if (fs.realpathSync(folder) !== folder) throw new Error(".revim must be a normal folder inside the project");
    // "wx" never writes through a link that a project may contain.
    try { fs.writeFileSync(path.join(folder, ".gitignore"), "*\n", { flag: "wx" }); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    return folder;
  }
  private keep(name: string, value: unknown): void {
    const folder = this.folder(), temporary = path.join(folder, `${name}.${process.pid}.${randomUUID()}.tmp`);
    fs.writeFileSync(temporary, JSON.stringify(value, null, 1), { flag: "wx", mode: 0o600 });
    fs.renameSync(temporary, path.join(folder, `${name}.json`));
  }
  private recall<T>(name: string): T | undefined {
    const file = path.join(this.root, ".revim", `${name}.json`);
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.size > 50 * 1024 * 1024 || fs.realpathSync(path.dirname(file)) !== path.dirname(file)) return undefined;
      return JSON.parse(fs.readFileSync(file, "utf8")) as T;
    } catch { return undefined; }
  }

  /** Changes a list of records while no other process does. A list that cannot be read is moved aside, never replaced; its new name is returned. */
  private update<T>(name: string, change: (items: T[]) => T[], written?: () => void): string | undefined {
    const folder = this.folder(), file = path.join(folder, `${name}.json`);
    return exclusively(path.join(folder, `${name}.lock`), () => {
      const items = this.recall<T[]>(name);
      let aside: string | undefined;
      if (!Array.isArray(items) && fs.existsSync(file)) { aside = `${name}.damaged-${Date.now().toString(36)}.json`; fs.renameSync(file, path.join(folder, aside)); }
      this.keep(name, change(Array.isArray(items) ? items : []));
      written?.();
      return aside;
    });
  }

  /** What the person last pointed at in the editor, if they chose to share it. */
  selection(): SharedSelection | undefined {
    const value = this.recall<SharedSelection>("selection");
    return value && Array.isArray(value.references) && value.references.every(item => typeof item === "string") ? value : undefined;
  }
  share(references: unknown, objective: unknown): void {
    if (!Array.isArray(references) || !references.length && !(typeof objective === "string" && objective.trim()) || references.length > 50 || references.some(item => typeof item !== "string" || item.length > 600)) throw new Error("Select 1 to 50 parts");
    this.keep("selection", { references, ...(typeof objective === "string" && objective.trim() ? { objective: objective.trim().slice(0, 4000) } : {}), at: new Date().toISOString() } satisfies SharedSelection);
  }
  /** Tells an open Revim editor which agent uses this map. Written only where a map exists, and removed when this process ends. */
  announce(name: string, connectedAt: string, used: boolean): void {
    if (!this.exists()) return;
    const file = path.join(this.folder(), `agent-${process.pid}.json`);
    this.keep(`agent-${process.pid}`, { name: name.slice(0, 80), connectedAt, ...(used ? { lastUsedAt: new Date().toISOString() } : {}) });
    if (!this.announced) for (const name of fs.readdirSync(path.dirname(file))) {
      const id = Number(/^agent-(\d{1,10})\.json$/.exec(name)?.[1] ?? 0);
      // Notes of servers that were stopped by force.
      if (id && id !== process.pid) try { process.kill(id, 0); } catch (error) { if ((error as NodeJS.ErrnoException).code === "ESRCH") fs.rmSync(path.join(path.dirname(file), name), { force: true }); }
    }
    if (!this.announced) process.once("exit", () => { try { fs.rmSync(file, { force: true }); } catch { /* The editor also checks that the process still runs. */ } });
    this.announced = true;
  }
  private announced = false;
  findings(): FindingRun[] { const runs = this.recall<FindingRun[]>("findings"); return Array.isArray(runs) ? runs : []; }
  /** Adds the results in a report. Earlier runs of the same tool are kept, but only the latest one counts. */
  importReport(text: string, map?: string): FindingRun[] {
    if (isLcov(text) || isCobertura(text)) throw new Error("This is a coverage report. Revim needs its file, to see when it was written");
    const added = readReport(text, this.read(map).document, { root: this.root, revision: headCommit(this.root) });
    this.update<FindingRun>("findings", runs => [...runs, ...added].slice(-20));
    return added;
  }

  /** Every file that a report speaks of, from its newest report. */
  coverage(): Map<string, FileCoverage> {
    const kept = this.recall<unknown[]>("coverage");
    return new Map((Array.isArray(kept) ? kept : []).filter(isFileCoverage).map(item => [item.path, item]));
  }
  /** Reads a report of any kind that Revim knows. */
  importFile(file: string, map?: string): { runs: FindingRun[]; coverage?: { format: string; files: number; outdated: string[]; omitted: number } } {
    const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    if (!isLcov(text) && !isCobertura(text)) return { runs: this.importReport(text, map) };
    const written = fs.statSync(file).mtimeMs, sources = new Map(collectSources(this.root).sources.map(source => [source.path, source.content]));
    const { format, files, omitted } = readCoverage(text, placer([...sources.keys()], this.root))!;
    if (!files.length) throw new Error("No file of this coverage report is in the project. Its paths have to lead to source files");
    const importedAt = new Date().toISOString();
    const added = files.map((item): FileCoverage => {
      const content = sources.get(item.path)!, last = item.lines.at(-1)?.[1] ?? 0;
      // Edited after the tests ran, or the report counts lines that are not there: its numbers belong to another text.
      const fits = fs.statSync(path.join(this.root, item.path)).mtimeMs <= written && last <= content.split("\n").length;
      return { ...item, digest: fits ? textDigest(content) : "", importedAt };
    });
    const fresh = new Set(added.map(item => item.path));
    this.update<FileCoverage>("coverage", items => [...items.filter(item => isFileCoverage(item) && !fresh.has(item.path)), ...added].slice(-COVERAGE_LIMIT));
    return { runs: [], coverage: { format, files: files.length, outdated: added.filter(item => !item.digest).map(item => item.path), omitted } };
  }

  /** What Revim itself can say about the code as it is now. The results are kept like those of any other tool. */
  /** Who uses a definition, directly or through other code, in the files as they are now. */
  users(file: string, name: string) {
    const { uses, collected } = this.scan(undefined), place = file.replace(/^file:/, "").replace(/^\.\//, "");
    if (!collected.sources.some(source => source.path === place)) throw new Error(`Revim read no file ${place}`);
    if (!uses?.follows(place)) throw new Error(`Revim does not follow uses in ${place}. It does in TypeScript, JavaScript, Python, Java and C#, when the file has no syntax error. Search the text instead`);
    const known = uses.definedIn(place);
    if (!known.includes(name)) throw new Error(`${place} has no ${name}. It defines ${known.slice(0, 40).join(", ") || "nothing"}`);
    const users = uses.usersOf(place, name, 5000), files = (list: typeof users) => [...new Set(list.map(item => item.path))].filter(item => item !== place).sort();
    return { files: files(users.filter(item => !item.maybe)), ...(users.some(item => item.maybe) ? { filesThatCouldUseIt: files(users.filter(item => item.maybe)) } : {}), users: users.slice(0, 100), ...(users.length > 100 ? { omitted: users.length - 100 } : {}), note: "Found by reading the code. distance 1 names it directly. A value chosen while the program runs, and code in languages whose uses are not followed, is missing here" };
  }
  inspect(map?: string): FindingRun {
    this.refresh({ map });
    const { uses, collected, document } = this.scan(this.read(map).document), found = uses ? inspectCode(collected.sources, uses) : [], nodes = new Map(document.nodes.map(node => [node.id, node]));
    const now = new Date().toISOString(), revision = headCommit(this.root), others = this.findings().filter(run => run.tool !== INSPECTOR);
    const run: FindingRun = {
      id: `run-${Date.parse(now)}-1`, tool: INSPECTOR, kind: "scan", importedAt: now, ...(revision ? { revision } : {}), omitted: Math.max(0, found.length - FINDING_LIMIT),
      findings: found.slice(0, FINDING_LIMIT).map((item, at) => { const fingerprint = fileFingerprint(nodes.get(`file:${item.path}`)); return { id: `finding-1-${at + 1}`, ...item, ...(fingerprint ? { fingerprint } : {}) }; }),
      limits: "Covers TypeScript and JavaScript. Code that is reached by its name as text, or by a framework, can look unused. It finds no security problems."
    };
    this.keep("findings", [...others.slice(-19), run]);
    return run;
  }

  context(wanted: string[], objective: string, options: ContextOptions & { map?: string } = {}): CompiledContext {
    const { document } = this.read(options.map);
    const references: Reference[] = wanted.map(text => {
      const { reference, candidates } = resolveReference(document, text);
      if (reference) return reference;
      throw new Error(candidates.length ? `"${text}" could be ${candidates.join(", ")}. Name one of them` : `"${text}" is not on the map. Look for it with revim_find, or update the map first if it is new`);
    });
    return compileContext(document, references, objective, { issues: currentFindings(document, this.findings()).map(item => ({ nodeId: item.nodeId, path: item.path, line: item.line, text: `${item.run.tool}: ${item.name}. ${item.text}${item.stale ? " (the file changed since)" : ""}` })), ...options });
  }

  // ---- Tasks. An agent says when it starts and finishes, which ties a request to what changed meanwhile. ----
  tasks(): Task[] { const tasks = this.recall<Task[]>("tasks"); return Array.isArray(tasks) ? tasks : []; }
  /** The records as they are, each with a note when it is not what Revim wrote. */
  checkedTasks(): { tasks: Array<Task & { record?: RecordState }>; missing: number; warning?: string } {
    const look = () => { const tasks = this.tasks(), found = checkReceipts(this.root, tasks); return { tasks, found, warning: recordsWarning(found) }; };
    let seen = look();
    // Records and receipts are two files. Before anything is reported, both are read while no agent is between them.
    if (seen.warning) try { seen = exclusively(path.join(this.folder(), "tasks.lock"), look); } catch { /* The project may be read-only. */ }
    const { tasks, found, warning } = seen;
    return { tasks: tasks.map(({ record: _own, ...task }: Task & { record?: unknown }) => { const record = found.states.get(task.id); return { ...task, ...(record ? { record } : {}) }; }), missing: found.missing, ...(warning ? { warning } : {}) };
  }
  /** Only for a person who looked at the records. */
  acceptTasks(): void { this.update<Task>("tasks", tasks => { acceptRecords(this.root, tasks); return tasks; }); }
  /** Every change of the records goes through here, so that each has its receipt. */
  private updateTasks(change: (tasks: Task[]) => Task[], started?: Record<string, string>): string | undefined {
    let written: (() => void) | undefined;
    return this.update<Task>("tasks", tasks => { const next = change(tasks); written = prepareReceipts(this.root, tasks, next, started); return next; }, () => written?.());
  }
  private startingPoint(id: string): string { try { return fs.readFileSync(path.join(this.root, ".revim", `before-${id}.json`), "utf8"); } catch { return ""; } }
  startTask(title: string, author: string, request?: string, person?: { /** The part that the person had selected. */ nodeId?: string }): Task & { damaged?: string; warning?: string } {
    const { document, collected } = this.scan(this.exists() ? this.read().document : undefined);
    const now = new Date().toISOString(), commit = headCommit(this.root);
    const task: Task = { id: `task-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`, title: title.slice(0, 200), ...(request ? { request: request.slice(0, 2000) } : {}), about: readScope(new GraphIndex(document), `${title}\n${request ?? ""}`, person ? "person" : "agent", person?.nodeId), author: author.slice(0, 80), session: this.session, startedAt: now, ...(commit ? { revision: commit } : {}) };
    this.keep(`before-${task.id}`, { nodes: document.nodes, relationships: document.relationships, ...(commit ? { unsaved: this.unsaved(commit, collected) } : {}) });
    const { warning } = this.checkedTasks();
    const damaged = this.updateTasks(tasks => latest([...tasks, task]), { [task.id]: digestOf(this.startingPoint(task.id)) });
    return { ...task, ...(damaged ? { damaged } : {}), ...(warning ? { warning } : {}) };
  }
  /** Forgets a task that never began. */
  dropTask(id: string): void {
    const task = this.tasks().find(item => item.id === id && !item.finishedAt);
    if (!task) return;
    this.updateTasks(items => items.filter(item => item.id !== id || item.finishedAt));
    fs.rmSync(path.join(this.root, ".revim", `before-${task.id}.json`), { force: true });
  }
  /** Files that differ from the commit when a task starts, so that work from before it is not counted as part of it. `null` is a file that was gone. */
  private unsaved(commit: string, { sources, settings }: Collected): Record<string, string | null> | undefined {
    try {
      const then = sourcesAt(this.root, commit), own = this.changedSettings(then.settings, settings), left = new Set(own.after.map(file => file.path));
      const committed = new Map(then.sources.map(file => [file.path, file.content])), here = new Set(sources.map(file => file.path));
      const different = [...sources.filter(file => committed.get(file.path) !== file.content), ...own.after];
      if (different.reduce((sum, file) => sum + file.content.length, 0) > MAX_UNSAVED) return undefined;
      return Object.fromEntries([...different.map(file => [file.path, file.content] as const), ...[...[...committed.keys()].filter(file => !here.has(file)), ...own.before.map(file => file.path).filter(file => !left.has(file))].map(file => [file, null] as const)]);
    } catch { return undefined; }
  }
  private startedWith(commit: string | undefined, unsaved: Record<string, string | null> | undefined, now: Collected): { sources: SourceInput[]; settings: CodeByPath; written: Written & { documents: Blob[]; files: Set<string> }; later: SourceInput[] } | undefined {
    if (!commit || !unsaved || typeof unsaved !== "object") return undefined;
    try {
      const then = sourcesAt(this.root, commit), files = new Map(then.sources.map(file => [file.path, file.content])), { before, after } = this.changedSettings(then.settings, now.settings);
      const isSettings = (file: string) => !then.languages.of(file) && isSettingsFile(file), old = new Map(before.map(file => [file.path, file.content])), later = new Map(after.map(file => [file.path, file.content])), committed = new Map(then.settings.map(item => [item.path, item])), here = new Set(now.settings);
      for (const [file, content] of Object.entries(unsaved)) {
        const own = isSettings(file), target = own ? old : files;
        // Put back to how it is in the commit, so it is different from when the work started.
        if (own && !later.has(file) && here.has(file) && committed.has(file)) later.set(file, readBlobs(this.root, [committed.get(file)!])[0].content);
        if (typeof content === "string") target.set(file, content); else target.delete(file);
      }
      for (const [file, content] of old) if (later.get(file) === content) { old.delete(file); later.delete(file); }
      const list = (map: Map<string, string>) => [...map].map(([file, content]) => ({ path: file, content }));
      return { sources: list(files), settings: settingsChanges(list(old), list(later)), written: { sources: list(files), configFiles: then.configFiles, settings: list(old), documents: then.documents, files: then.files }, later: list(later) };
    } catch { return undefined; }
  }
  /** Without an id, only work of this session can be meant. Another agent's task is never closed by guessing. */
  finishTask(id: string | undefined, author: string, map?: string): Task {
    return this.finish(id, map, undefined, author).task;
  }
  /** With a report the work ran inside the editor, which keeps its map up to date itself, so the map is not written here. The editor starts a new process for each step, so it gives no author: another session means nothing there. */
  finish(id: string | undefined, map?: string, report?: AgentReport, author?: string): { task: Task; document: RevimDocument } {
    const open = this.tasks().filter(item => !item.finishedAt);
    const found = id ? open.find(item => item.id === id) : open.filter(item => item.session === this.session).at(-1);
    if (!found) throw new Error(id ? `There is no open task ${id}` : open.length ? `No task was started in this session. Open tasks of others: ${open.slice(-10).map(item => `${item.id} ("${item.title}", ${item.author})`).join(", ")}. Pass an id to finish one of them` : "No task was started");
    const task = { ...found };
    const before = this.recall<Pick<RevimDocument, "nodes" | "relationships"> & { unsaved?: Record<string, string | null> }>(`before-${task.id}`);
    if (!before) throw new Error("The record of how the project was before this task is gone");
    if (!report) this.refresh({ map });
    const now = report && this.scan(this.exists(map) ? this.read(map).document : undefined);
    const document = now?.document ?? this.read(map).document, { uses, collected } = now ?? this.scan(document), started = this.startedWith(task.revision, before.unsaved, collected);
    const code: CodeByPath | undefined = started && { ...this.inside({ document: before, sources: started.sources }, { document, sources: collected.sources, languages: collected.languages, uses }), ...started.settings };
    if (started) this.behind(document, started.written, { sources: collected.sources, configFiles: collected.configFiles, settings: started.later, documents: collected.documents }, code!);
    const shared = this.tasks().some(item => item.id !== task.id && (item.finishedAt ?? "~") > task.startedAt);
    task.changeset = compareMaps(before, document, { code, ...(task.about ? { scope: { ...task.about, ...(shared ? { shared } : {}) } } : {}) });
    if (!started && task.changeset.areas.length) task.changeset.limits.push("What is different inside each file is only shown for a project in Git, up to 5 MB of files that were not committed when the work started.");
    if (!startFits(this.root, task.id, this.startingPoint(task.id))) task.changeset.limits.push("How the project was at the start was changed outside Revim, so this comparison may be wrong or leave something out.");
    if (report) task.report = report;
    task.finishedAt = new Date().toISOString();
    if (author && task.session !== this.session) task.finishedBy = author.slice(0, 80);
    this.updateTasks(tasks => {
      if (!tasks.some(item => item.id === task.id && !item.finishedAt)) throw new Error(`The task ${task.id} was finished by someone else meanwhile`);
      task.overlaps = tasks.filter(item => item.id !== task.id && item.startedAt < task.finishedAt! && (item.finishedAt ?? "~") > task.startedAt).map(item => item.id);
      return tasks.map(item => item.id === task.id ? task : item);
    });
    fs.rmSync(path.join(this.root, ".revim", `before-${task.id}.json`), { force: true });
    return { task, document };
  }

  // ---- What surrounds the code: agents, tools, checks and the chains made of them. ----------
  tools(document?: RevimDocument): { statuses: ToolStatus[]; advice: ToolAdvice[]; seen: ToolSightings; problems: string[] } {
    const { tools, problems } = loadTools(this.root), seen = detectTools(this.root, tools), statuses = toolStatuses(tools, seen);
    const map = document ?? (this.exists() ? this.read().document : undefined);
    return { statuses, seen, problems, advice: map ? adviseTools(map, statuses, seen) : [] };
  }
  /** Draws the Engineering Map again. Harnesses, names, notes and planned parts are kept. Tools found only on this computer are left out unless asked for, because the file is shared. */
  refreshTools(options: { computer?: boolean; map?: string } = {}) {
    const name = options.map ?? TOOLS_MAP, previous = this.exists(name) ? this.read(name) : undefined;
    if (previous && previous.document.project.map !== ENGINEERING) throw new Error(`${name} is not a map of tools and was left unchanged`);
    const { statuses, seen, problems } = this.tools();
    const generated = engineeringMap(path.basename(this.root), statuses, seen, options);
    const document = mergeGeneratedDocument(generated as Parameters<typeof mergeGeneratedDocument>[0], previous?.document as Parameters<typeof mergeGeneratedDocument>[1]) as RevimDocument;
    const changed = !previous || !isEmptyPatch(createPatch(previous.document, document));
    const file = this.locate(name);
    if (changed) this.write(file, previous?.revision ?? null, document);
    return { file, changed, parts: document.nodes.length, problems, document };
  }
  /** Adds a harness made of what is really here. Nothing runs. */
  addHarness(presetId: string): { flowId: string; missing: string[] } {
    const preset = HARNESS_PRESETS.find(item => item.id === presetId);
    if (!preset) throw new Error(`Choose from ${HARNESS_PRESETS.map(item => item.id).join(", ")}`);
    this.refreshTools();
    const { document, file, revision } = this.read(TOOLS_MAP), { statuses, seen } = this.tools();
    const { nodes, relationships, missing } = composeHarness(preset, statuses, seen.scripts);
    if (document.nodes.some(node => node.id === nodes[0].id)) throw new Error(`The harness ${preset.title} is already on the map. Remove it there first`);
    if (nodes.length < 2) throw new Error(`Nothing here can take part in this harness:\n- ${missing.join("\n- ")}`);
    const flows = harnessFlows(document).length;
    nodes[0].position = { x: 60 + flows * 320, y: Math.min(60, ...document.nodes.filter(node => !node.parentId && node.kind !== "harness:flow").map(node => node.position.y)) - 290 };
    this.write(file, revision, { ...document, nodes: [...document.nodes, ...nodes], relationships: [...document.relationships, ...relationships] });
    return { flowId: nodes[0].id, missing };
  }
  harnesses(): Harness[] {
    if (!this.exists(TOOLS_MAP)) return [];
    const { document } = this.read(TOOLS_MAP), { statuses } = this.tools();
    return harnessFlows(document).map(flow => readHarness(document, flow.id, statuses));
  }
  harness(name: string): Harness {
    const all = this.harnesses(), found = all.find(item => [item.flow.id, item.flow.id.replace(/^flow:/, ""), item.flow.title].includes(name));
    if (!found) throw new Error(all.length ? `There is no harness ${name}. There is ${all.map(item => item.flow.id.replace(/^flow:/, "")).join(", ")}` : "There is no harness yet. Add one with: revim harness add careful");
    return found;
  }
  runs(): RunRecord[] { const runs = this.recall<RunRecord[]>("runs"); return Array.isArray(runs) ? runs : []; }
  async run(options: Omit<RunOptions, "root" | "summarize">): Promise<RunRecord> {
    this.folder();
    const record = await runHarness({ ...options, root: this.root, summarize: folder => {
      const { changeset, after } = new MapStore(folder).changes({ since: "HEAD" });
      const titles = new Map(after.nodes.map(node => [node.id, node.sources?.[0]?.path ?? node.title]));
      return describeChangeset(changeset, { nameOf: id => titles.get(id) ?? id, limit: 12 });
    } });
    this.update<RunRecord>("runs", runs => [...runs, record].slice(-30));
    return record;
  }

  /** Reads the code and brings the map up to date. Names, groups, notes, positions and planned parts are kept. An open editor saves the same map, so a map that changed meanwhile is read again. */
  refresh(options: { force?: boolean; map?: string } = {}) {
    for (let tries = 1; ; tries += 1) try { return this.refreshOnce(options); } catch (error) { if (!(error instanceof MapChanged) || tries === 4) throw error; }
  }
  private refreshOnce(options: { force?: boolean; map?: string }) {
    const file = this.locate(options.map);
    const exists = fs.existsSync(file);
    if (exists && options.force === false) throw new Error(`${path.basename(file)} already exists. Use --force to regenerate and preserve compatible manual content.`);
    let text: string | undefined, previous: RevimDocument | undefined;
    if (exists) {
      let parsed: unknown;
      try { ({ text, value: parsed } = whenSaved(file, content => JSON.parse(content) as unknown)); } catch (error) { throw new Error(`Existing ${path.basename(file)} is invalid JSON and was left unchanged: ${(error as Error).message}`); }
      if (!isCompatibleDocument(parsed)) throw new Error(`Existing ${path.basename(file)} is not a compatible Revim 1.0 document and was left unchanged.`);
      previous = parsed as RevimDocument;
      if (previous.project.map === ENGINEERING) throw new Error(`${path.basename(file)} is a map of tools, not of source code. Update it with: revim tools --map`);
    }
    const { document, collected, problems, imports, unimported } = this.scan(previous);
    const changed = !previous || !isEmptyPatch(createPatch(previous, document)) || canonicalJson(previous.coverage ?? null) !== canonicalJson(document.coverage ?? null);
    const revision = changed ? this.write(file, text === undefined ? null : revisionOf(text), document) : revisionOf(text!);
    return { file, changed, revision, files: collected.sources.length, imports, unimported, truncated: collected.truncated, skipped: collected.skipped, unlisted: collected.unlisted, problems, warning: coverageWarning(document.coverage), summary: coverageSummary(document) };
  }

  /** Leaves an explanation where an open Revim editor picks it up. The folder ignores itself in Git. */
  present(explanation: unknown): void {
    this.keep("explanation", explanation);
  }
}
