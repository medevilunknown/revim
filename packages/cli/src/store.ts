import * as fs from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { IGNORED_DIRECTORIES, MAX_CONFIG_FILES, MAX_SOURCE_BYTES, MAX_SOURCE_FILES, analyzeSources, isCompatibleDocument, isConfigFile, languageOf, mergeGeneratedDocument, type AnalysisCache, type AnalysisProblem, type SourceInput } from "@revim/analyzer";
import { applyEdits, applyPatch, createPatch, isEmptyPatch, type DocumentPatch, type RevimDocument } from "@revim/core";
import { parseRevim, serializeRevim } from "@revim/format";

export const DEFAULT_MAP = "architecture.revim";
const MAX_MAP_BYTES = 100 * 1024 * 1024;

export interface Collected { sources: SourceInput[]; configFiles: SourceInput[]; truncated: boolean; skipped: string[] }
/** Reads source text below a folder. Symbolic links are not followed, so nothing outside the folder is read. */
export function collectSources(root: string): Collected {
  const result: Collected = { sources: [], configFiles: [], truncated: false, skipped: [] };
  const visit = (directory: string, relative: string): void => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (result.truncated) return;
      const file = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) { if (!IGNORED_DIRECTORIES.includes(entry.name)) visit(path.join(directory, entry.name), file); continue; }
      const config = isConfigFile(entry.name);
      if (!entry.isFile() || !config && !languageOf(entry.name)) continue;
      if (config ? result.configFiles.length >= MAX_CONFIG_FILES : result.sources.length >= MAX_SOURCE_FILES) { if (config) continue; result.truncated = true; return; }
      if (fs.statSync(path.join(directory, entry.name)).size > MAX_SOURCE_BYTES) { result.skipped.push(file); continue; }
      (config ? result.configFiles : result.sources).push({ path: file, content: fs.readFileSync(path.join(directory, entry.name), "utf8") });
    }
  };
  visit(root, "");
  return result;
}

const revisionOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);
interface Loaded { file: string; text: string; revision: string; document: RevimDocument }

/** The only way agents reach the disk: `.revim` files inside one folder, validated on the way in and out. */
export class MapStore {
  readonly root: string;
  private readonly undoStack: Array<{ file: string; patch: DocumentPatch; changes: string[] }> = [];
  private readonly cache: AnalysisCache = new Map();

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
    const file = this.locate(name);
    if (!fs.existsSync(file)) throw new Error(`${path.relative(this.root, file)} does not exist yet. Call revim_refresh to create it from the source code`);
    if (fs.statSync(file).size > MAX_MAP_BYTES) throw new Error("The map is larger than 100 MB");
    const text = fs.readFileSync(file, "utf8");
    return { file, text, revision: revisionOf(text), document: parseRevim(text) };
  }

  /** Replaces the file in one step, and only if nobody changed it since it was read. */
  private write(file: string, expected: string | null, document: RevimDocument): string {
    const text = serializeRevim(document);
    const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
    try {
      fs.writeFileSync(temporary, text, { flag: "wx" });
      const current = fs.existsSync(file) ? revisionOf(fs.readFileSync(file, "utf8")) : null;
      if (current !== expected) throw new Error("The map changed while this edit was being prepared. Read it again and retry");
      fs.renameSync(temporary, file);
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

  /** Reads the source again. Names, groups, notes, positions and planned parts are kept. */
  refresh(options: { force?: boolean; map?: string } = {}) {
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
    }
    const collected = collectSources(this.root);
    if (!collected.sources.length) throw new Error("No supported source files were found.");
    const problems: AnalysisProblem[] = [];
    const generated = analyzeSources(path.basename(this.root), collected.sources, collected.configFiles, { cache: this.cache, problems });
    const document = mergeGeneratedDocument(generated, previous as Parameters<typeof mergeGeneratedDocument>[1]);
    const changed = !previous || !isEmptyPatch(createPatch(previous, document));
    const revision = changed ? this.write(file, text === undefined ? null : revisionOf(text), document) : revisionOf(text!);
    return { file, changed, revision, files: collected.sources.length, imports: generated.relationships.filter(edge => edge.id.startsWith("import:")).length, truncated: collected.truncated, skipped: collected.skipped, problems };
  }

  /** Leaves an explanation where an open Revim editor picks it up. The folder ignores itself in Git. */
  present(explanation: unknown): void {
    const folder = path.join(this.root, ".revim");
    fs.mkdirSync(folder, { recursive: true });
    if (fs.realpathSync(folder) !== folder) throw new Error(".revim must be a normal folder inside the project");
    // "wx" never writes through a link that a project may contain.
    try { fs.writeFileSync(path.join(folder, ".gitignore"), "*\n", { flag: "wx" }); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    const temporary = path.join(folder, `explanation.${process.pid}.tmp`);
    fs.writeFileSync(temporary, JSON.stringify(explanation, null, 2), { flag: "wx" });
    fs.renameSync(temporary, path.join(folder, "explanation.json"));
  }
}
