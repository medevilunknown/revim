import { trustPublishedKeys } from "./signing.js";
import * as fs from "node:fs";
import * as path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { IGNORED_DIRECTORIES, LANGUAGE_FOLDER, MAX_CONFIG_FILES, MAX_FORMAT_FILES, MAX_LANGUAGE_FILES, MAX_SOURCE_BYTES, MAX_SOURCE_FILES, analyzeSources, isCompatibleDocument, isConfigFile, isFormat, languageSet, unreadLanguage, mergeGeneratedDocument, sourceChanges, type AnalysisCache, type AnalysisProblem, type LanguageSet, type SourceInput, type UseGraph } from "@revim/analyzer";
import { ENGINEERING, adviseTools, applyEdits, applyPatch, canonicalJson, compareMaps, compileContext, composeHarness, coverageSummary, coverageWarning, createPatch, currentFindings, describeChangeset, engineeringMap, fileFingerprint, findRenames, harnessFlows, HARNESS_PRESETS, isEmptyPatch, readHarness, readReport, resolveReference, toolStatuses, type Changeset, type CodeByPath, type CompiledContext, type ContextOptions, type DocumentPatch, type FindingRun, type Harness, type Reference, type RevimDocument, type ToolAdvice, type ToolSightings, type ToolStatus } from "@revim/core";
import { parseRevim, serializeRevim } from "@revim/format";
import { detectTools, loadTools } from "./detect.js";
import { runHarness, type RunOptions, type RunRecord } from "./runner.js";
import { exclusively, isRunning } from "./lock.js";
import { headCommit, resolveRevision, sourcesAt, type Revision } from "./git.js";

export const DEFAULT_MAP = "architecture.revim";
/** The map of agents, tools and checks around the code. */
export const TOOLS_MAP = "engineering.revim";
const MAX_MAP_BYTES = 100 * 1024 * 1024;
const MAX_UNSAVED = 5 * 1024 * 1024;

export interface Collected { sources: SourceInput[]; configFiles: SourceInput[]; truncated: boolean; skipped: string[]; unread: string[]; languages: LanguageSet; /** Layout and settings files beyond the limit. */ unlisted: number }
/** Descriptions of languages that the project brings itself. They are data, and are checked before use. */
export function projectLanguages(root: string): LanguageSet {
  const folder = path.join(root, LANGUAGE_FOLDER);
  let names: string[] = [];
  try { if (fs.lstatSync(folder).isDirectory()) names = fs.readdirSync(folder).filter(name => name.endsWith(".json")).sort().slice(0, MAX_LANGUAGE_FILES); } catch { /* Most projects have none. */ }
  return languageSet(names.flatMap(name => { const file = path.join(folder, name), stat = fs.lstatSync(file); return stat.isFile() && stat.size <= 64 * 1024 ? [{ path: `${LANGUAGE_FOLDER}/${name}`, content: fs.readFileSync(file, "utf8") }] : []; }));
}
/** Reads source text below a folder. Symbolic links are not followed, so nothing outside the folder is read. */
export function collectSources(root: string): Collected {
  const result: Collected = { sources: [], configFiles: [], truncated: false, skipped: [], unread: [], languages: projectLanguages(root), unlisted: 0 };
  let formats = 0;
  const visit = (directory: string, relative: string): void => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (result.truncated) return;
      const file = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) { if (!IGNORED_DIRECTORIES.includes(entry.name)) visit(path.join(directory, entry.name), file); continue; }
      const config = isConfigFile(entry.name);
      if (entry.isFile() && unreadLanguage(entry.name)) result.unread.push(file);
      const language = config || !entry.isFile() ? undefined : result.languages.of(file);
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

const revisionOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);
interface Loaded { file: string; text: string; revision: string; document: RevimDocument }

/** What someone selected in the editor, written there for a connected agent to pick up. */
export interface SharedSelection { references: string[]; objective?: string; at: string }
export interface Task {
  id: string;
  title: string;
  /** What the person asked for, when the agent passed it on. */
  request?: string;
  author: string;
  /** One connection of an agent. Two windows of the same product share a name and differ here. */
  session?: string;
  startedAt: string;
  finishedAt?: string;
  /** Set when another session closed the task than the one that started it. */
  finishedBy?: string;
  revision?: string;
  changeset?: Changeset;
  /** Other tasks that were open at the same time, whose changes cannot be told apart from this one's. */
  overlaps?: string[];
}

class Conflict extends Error {}
/** Finished work is forgotten first. Open work stays, however much was started after it. */
function latest(tasks: Task[], limit = 50): Task[] {
  let extra = tasks.length - limit;
  return extra <= 0 ? tasks : tasks.filter(task => !(task.finishedAt && extra-- > 0));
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
    const text = fs.readFileSync(file, "utf8");
    return { file, text, revision: revisionOf(text), document: parseRevim(text) };
  }

  /** Replaces the file in one step, and only if nobody changed it since it was read. */
  private write(file: string, expected: string | null, document: RevimDocument): string {
    const text = serializeRevim(document), folder = path.dirname(file), prefix = `.${path.basename(file)}.`;
    const temporary = path.join(folder, `${prefix}${process.pid}.${randomUUID()}.tmp`);
    try {
      fs.writeFileSync(temporary, text, { flag: "wx" });
      // Comparing and replacing are two steps, so only one process may be between them.
      exclusively(path.join(folder, `${prefix}lock`), () => {
        const current = fs.existsSync(file) ? revisionOf(fs.readFileSync(file, "utf8")) : null;
        if (current !== expected) throw new Conflict("The map changed while this edit was being prepared. Read it again and retry");
        fs.renameSync(temporary, file);
        // Left behind by processes that were stopped by force.
        for (const name of fs.readdirSync(folder)) if (name.startsWith(prefix) && name.endsWith(".tmp")) { const pid = Number(/^\d+/.exec(name.slice(prefix.length))?.[0]); if (pid && pid !== process.pid && !isRunning(pid)) fs.rmSync(path.join(folder, name), { force: true }); }
      });
    } finally { fs.rmSync(temporary, { force: true }); }
    return revisionOf(text);
  }

  edit(edits: unknown, options: { author: string; reason: string; map?: string; revision?: string; dryRun?: boolean }) {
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
    const loaded = this.read(last.file);
    const revision = this.write(loaded.file, loaded.revision, applyPatch(loaded.document, last.patch, "backward"));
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
    return { uses, document: mergeGeneratedDocument(generated, previous as Parameters<typeof mergeGeneratedDocument>[1]), collected, problems, imports: generated.relationships.filter(edge => edge.id.startsWith("import:")).length };
  }

  /** The map as it would have been drawn at a commit, with today's names and groups so that the two line up. */
  at(name: string, current?: RevimDocument): { document: RevimDocument; revision: Revision; truncated: boolean; sources: SourceInput[]; languages: LanguageSet; uses?: UseGraph } {
    const revision = resolveRevision(this.root, name);
    const { sources, configFiles, truncated, languages } = sourcesAt(this.root, revision.commit);
    let uses: UseGraph | undefined;
    const generated = analyzeSources(path.basename(this.root), sources, configFiles, { languages, uses: graph => { uses = graph; } });
    // Parts that people added by hand are not in any commit, so they appear unchanged on both sides.
    const document = mergeGeneratedDocument(generated, current as Parameters<typeof mergeGeneratedDocument>[1]);
    return { document, revision, truncated, sources, languages, uses };
  }
  /** What is different inside the files that both versions have. */
  private inside(before: { document: Pick<RevimDocument, "nodes" | "relationships">; sources: SourceInput[] }, after: { document: RevimDocument; sources: SourceInput[]; languages: LanguageSet; uses?: UseGraph }): CodeByPath {
    const nodes = new Map(after.document.nodes.map(node => [node.id, node]));
    return sourceChanges(before.sources, after.sources, file => fileFingerprint(nodes.get(`file:${file}`)), { uses: after.uses, languages: after.languages, renames: findRenames(before.document, after.document) });
  }

  /** What changed in the source between two commits, or between a commit and the files as they are now. */
  changes(options: { since?: string; until?: string; map?: string } = {}): { from: Revision; to?: Revision; changeset: Changeset; code: CodeByPath; before: RevimDocument; after: RevimDocument } {
    const known = this.exists(options.map) ? this.read(options.map).document : undefined;
    const now = () => { const { document, uses, collected } = this.scan(known); return { document, uses, sources: collected.sources, languages: collected.languages, revision: undefined, truncated: false }; };
    const after = options.until ? this.at(options.until, known) : now();
    const before = this.at(options.since ?? "HEAD", after.document);
    const code = this.inside(before, after), changeset = compareMaps(before.document, after.document, { code });
    if (before.truncated || after.truncated) changeset.limits.push(`Only the first ${MAX_SOURCE_FILES} files of a version were read.`);
    return { from: before.revision, ...(after.revision ? { to: after.revision } : {}), changeset, code, before: before.document, after: after.document };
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
  private update<T>(name: string, change: (items: T[]) => T[]): string | undefined {
    const folder = this.folder(), file = path.join(folder, `${name}.json`);
    return exclusively(path.join(folder, `${name}.lock`), () => {
      const items = this.recall<T[]>(name);
      let aside: string | undefined;
      if (!Array.isArray(items) && fs.existsSync(file)) { aside = `${name}.damaged-${Date.now().toString(36)}.json`; fs.renameSync(file, path.join(folder, aside)); }
      this.keep(name, change(Array.isArray(items) ? items : []));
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
    const added = readReport(text, this.read(map).document, { root: this.root, revision: headCommit(this.root) });
    this.update<FindingRun>("findings", runs => [...runs, ...added].slice(-20));
    return added;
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
  startTask(title: string, author: string, request?: string): Task & { damaged?: string } {
    const { document, collected } = this.scan(this.exists() ? this.read().document : undefined);
    const now = new Date().toISOString(), commit = headCommit(this.root);
    const task: Task = { id: `task-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`, title: title.slice(0, 200), ...(request ? { request: request.slice(0, 2000) } : {}), author: author.slice(0, 80), session: this.session, startedAt: now, ...(commit ? { revision: commit } : {}) };
    this.keep(`before-${task.id}`, { nodes: document.nodes, relationships: document.relationships, ...(commit ? { unsaved: this.unsaved(commit, collected.sources) } : {}) });
    const damaged = this.update<Task>("tasks", tasks => latest([...tasks, task]));
    return { ...task, ...(damaged ? { damaged } : {}) };
  }
  /** Files that differ from the commit when a task starts, so that work from before it is not counted as part of it. `null` is a file that was gone. */
  private unsaved(commit: string, sources: SourceInput[]): Record<string, string | null> | undefined {
    try {
      const committed = new Map(sourcesAt(this.root, commit).sources.map(file => [file.path, file.content])), here = new Set(sources.map(file => file.path));
      const different = sources.filter(file => committed.get(file.path) !== file.content);
      if (different.reduce((sum, file) => sum + file.content.length, 0) > MAX_UNSAVED) return undefined;
      return Object.fromEntries([...different.map(file => [file.path, file.content] as const), ...[...committed.keys()].filter(file => !here.has(file)).map(file => [file, null] as const)]);
    } catch { return undefined; }
  }
  private startedWith(commit: string | undefined, unsaved: Record<string, string | null> | undefined): SourceInput[] | undefined {
    if (!commit || !unsaved || typeof unsaved !== "object") return undefined;
    try {
      const files = new Map(sourcesAt(this.root, commit).sources.map(file => [file.path, file.content]));
      for (const [file, content] of Object.entries(unsaved)) if (typeof content === "string") files.set(file, content); else files.delete(file);
      return [...files].map(([file, content]) => ({ path: file, content }));
    } catch { return undefined; }
  }
  /** Without an id, only work of this session can be meant. Another agent's task is never closed by guessing. */
  finishTask(id: string | undefined, author: string, map?: string): Task {
    const open = this.tasks().filter(item => !item.finishedAt);
    const found = id ? open.find(item => item.id === id) : open.filter(item => item.session === this.session).at(-1);
    if (!found) throw new Error(id ? `There is no open task ${id}` : open.length ? `No task was started in this session. Open tasks of others: ${open.slice(-10).map(item => `${item.id} ("${item.title}", ${item.author})`).join(", ")}. Pass an id to finish one of them` : "No task was started");
    const task = { ...found };
    const before = this.recall<Pick<RevimDocument, "nodes" | "relationships"> & { unsaved?: Record<string, string | null> }>(`before-${task.id}`);
    if (!before) throw new Error("The record of how the project was before this task is gone");
    this.refresh({ map });
    const { document } = this.read(map), sources = this.startedWith(task.revision, before.unsaved);
    let code: CodeByPath | undefined;
    if (sources) { const { uses, collected } = this.scan(document); code = this.inside({ document: before, sources }, { document, sources: collected.sources, languages: collected.languages, uses }); }
    task.changeset = compareMaps(before, document, { code });
    if (!sources && task.changeset.areas.length) task.changeset.limits.push("What is different inside each file is only shown for a project in Git, up to 5 MB of files that were not committed when the work started.");
    task.finishedAt = new Date().toISOString();
    if (task.session !== this.session) task.finishedBy = author.slice(0, 80);
    this.update<Task>("tasks", tasks => {
      if (!tasks.some(item => item.id === task.id && !item.finishedAt)) throw new Error(`The task ${task.id} was finished by someone else meanwhile`);
      task.overlaps = tasks.filter(item => item.id !== task.id && item.startedAt < task.finishedAt! && (item.finishedAt ?? "~") > task.startedAt).map(item => item.id);
      return tasks.map(item => item.id === task.id ? task : item);
    });
    fs.rmSync(path.join(this.root, ".revim", `before-${task.id}.json`), { force: true });
    return task;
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

  /** Reads the source again. Names, groups, notes, positions and planned parts are kept. */
  refresh(options: { force?: boolean; map?: string } = {}) {
    // Someone may save the map while the source is read. Reading again keeps their change.
    for (let attempt = 1; ; attempt += 1) try { return this.refreshOnce(options); } catch (error) { if (!(error instanceof Conflict) || attempt === 4) throw error; }
  }
  private refreshOnce(options: { force?: boolean; map?: string }) {
    const file = this.locate(options.map);
    const exists = fs.existsSync(file);
    if (exists && options.force === false) throw new Error(`${path.basename(file)} already exists. Use --force to regenerate and preserve compatible manual content.`);
    const text = exists ? fs.readFileSync(file, "utf8") : undefined;
    let previous: RevimDocument | undefined;
    if (text !== undefined) {
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch (error) { throw new Error(`Existing ${path.basename(file)} is invalid JSON and was left unchanged: ${(error as Error).message}`); }
      if (!isCompatibleDocument(parsed)) throw new Error(`Existing ${path.basename(file)} is not a compatible Revim 1.0 document and was left unchanged.`);
      previous = parsed as RevimDocument;
      if (previous.project.map === ENGINEERING) throw new Error(`${path.basename(file)} is a map of tools, not of source code. Update it with: revim tools --map`);
    }
    const { document, collected, problems, imports } = this.scan(previous);
    const changed = !previous || !isEmptyPatch(createPatch(previous, document)) || canonicalJson(previous.coverage ?? null) !== canonicalJson(document.coverage ?? null);
    const revision = changed ? this.write(file, text === undefined ? null : revisionOf(text), document) : revisionOf(text!);
    return { file, changed, revision, files: collected.sources.length, imports, truncated: collected.truncated, skipped: collected.skipped, unlisted: collected.unlisted, problems, warning: coverageWarning(document.coverage), summary: coverageSummary(document) };
  }

  /** Leaves an explanation where an open Revim editor picks it up. The folder ignores itself in Git. */
  present(explanation: unknown): void {
    this.keep("explanation", explanation);
  }
}
