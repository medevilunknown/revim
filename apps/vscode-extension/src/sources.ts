import * as vscode from "vscode";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { CONFIG_GLOB, IGNORED_GLOB, LANGUAGE_FOLDER, MAX_CONFIG_FILES, MAX_FORMAT_FILES, MAX_LANGUAGE_FILES, MAX_SOURCE_BYTES, MAX_SOURCE_FILES, UNREAD_GLOB, analyzeSources, isFormat, languageSet, mergeGeneratedDocument, type AnalysisCache, type AnalysisProblem, type GeneratedDocument, type LanguageSet, type SourceInput } from "@revim/analyzer";

/** Only counted, never opened. */
const MAX_UNREAD = 20_000;
export interface Analysis { document: GeneratedDocument; files: number; imports: number; truncated: boolean; skipped: number; /** Layout and settings files beyond the limit. */ unlisted: number; problems: AnalysisProblem[] }

/** Resolves links before comparing, so that a link cannot lead a reader out of the folder. */
export async function isInside(root: vscode.Uri, uri: vscode.Uri): Promise<boolean> {
  if (uri.scheme !== root.scheme) return false;
  if (uri.scheme !== "file") return uri.path === root.path || uri.path.startsWith(`${root.path.replace(/\/$/, "")}/`);
  try {
    const [rootPath, filePath] = await Promise.all([fs.realpath(root.fsPath), fs.realpath(uri.fsPath)]);
    return filePath === rootPath || filePath.startsWith(`${rootPath}${path.sep}`);
  } catch { return false; }
}

/**
 * Leaves out what lies behind a link that leads out of the folder. VS Code's search follows links, and such files are never read,
 * so they must not use up the limits either. Each folder is looked up once.
 */
async function withoutOutside(root: vscode.Uri, uris: vscode.Uri[]): Promise<vscode.Uri[]> {
  if (root.scheme !== "file") return uris;
  const folders = [...new Set(uris.map(uri => path.dirname(uri.fsPath)))], inside = new Set<string>();
  for (let index = 0; index < folders.length; index += 32) await Promise.all(folders.slice(index, index + 32).map(async folder => { if (await isInside(root, vscode.Uri.file(folder))) inside.add(folder); }));
  return uris.filter(uri => inside.has(path.dirname(uri.fsPath)));
}

/** Descriptions of languages that the project brings itself. They are data, and are checked before use. */
export async function projectLanguages(root: vscode.Uri): Promise<LanguageSet> {
  const folder = vscode.Uri.joinPath(root, LANGUAGE_FOLDER), files: SourceInput[] = [];
  let names: string[] = [];
  try { names = (await vscode.workspace.fs.readDirectory(folder)).filter(([name, type]) => type === vscode.FileType.File && name.endsWith(".json")).map(([name]) => name).sort().slice(0, MAX_LANGUAGE_FILES); } catch { /* Most projects have none. */ }
  for (const name of names) {
    const file = vscode.Uri.joinPath(folder, name);
    try { if ((await vscode.workspace.fs.stat(file)).size <= 64 * 1024 && await isInside(root, file)) files.push({ path: `${LANGUAGE_FOLDER}/${name}`, content: new TextDecoder().decode(await vscode.workspace.fs.readFile(file)) }); } catch { /* Removed meanwhile. */ }
  }
  return languageSet(files);
}

/** Reads and analyses one workspace folder, keeping what did not change since the last run. */
export class FolderAnalyzer {
  private static readonly instances = new Map<string, FolderAnalyzer>();
  static for(folder: vscode.WorkspaceFolder): FolderAnalyzer {
    const key = folder.uri.toString();
    const known = this.instances.get(key) ?? new FolderAnalyzer(folder);
    this.instances.set(key, known);
    return known;
  }
  private readonly texts = new Map<string, { stamp: string; content: string }>();
  private readonly cache: AnalysisCache = new Map();
  private constructor(private readonly folder: vscode.WorkspaceFolder) {}

  async run(previous: unknown, cancelled: () => boolean = () => false, progress?: (done: number, total: number) => void): Promise<Analysis | undefined> {
    const find = async (glob: string, limit: number) => withoutOutside(this.folder.uri, await vscode.workspace.findFiles(new vscode.RelativePattern(this.folder, glob), IGNORED_GLOB, limit + 1));
    const languages = await projectLanguages(this.folder.uri);
    const [found, configs, unread] = await Promise.all([find(languages.sourceGlob, MAX_SOURCE_FILES + MAX_FORMAT_FILES + MAX_UNREAD), find(CONFIG_GLOB, MAX_CONFIG_FILES + MAX_UNREAD), find(UNREAD_GLOB, MAX_UNREAD)]);
    const place = (uri: vscode.Uri) => path.posix.relative(this.folder.uri.path, uri.path), formats = found.filter(uri => isFormat(languages.of(place(uri))));
    const files = found.filter(uri => !isFormat(languages.of(place(uri))));
    const truncated = files.length > MAX_SOURCE_FILES;
    const ordered = (uris: vscode.Uri[], limit: number) => uris.sort((a, b) => a.path.localeCompare(b.path)).slice(0, limit);
    const sources = [...ordered(files, MAX_SOURCE_FILES), ...ordered(formats, MAX_FORMAT_FILES)], configFiles = ordered(configs, MAX_CONFIG_FILES);
    let done = 0, skipped = 0;
    const unlisted = Math.max(0, formats.length - MAX_FORMAT_FILES);
    const read = async (uri: vscode.Uri): Promise<SourceInput | undefined> => {
      if (cancelled()) return undefined;
      const relative = path.posix.relative(this.folder.uri.path, uri.path);
      try {
        const stat = await vscode.workspace.fs.stat(uri);
        const stamp = `${stat.mtime}:${stat.size}`;
        const known = this.texts.get(relative);
        if (known?.stamp === stamp) return { path: relative, content: known.content };
        if (stat.size > MAX_SOURCE_BYTES || !(await isInside(this.folder.uri, uri))) { skipped += 1; return undefined; }
        const content = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
        this.texts.set(relative, { stamp, content });
        return { path: relative, content };
      } catch { return undefined; /* Removed between listing and reading. */ }
      finally { done += 1; if (done % 50 === 0) progress?.(done, sources.length + configFiles.length); }
    };
    const readAll = async (uris: vscode.Uri[]) => {
      const results: SourceInput[] = [];
      for (let index = 0; index < uris.length; index += 32) for (const item of await Promise.all(uris.slice(index, index + 32).map(read))) if (item) results.push(item);
      return results;
    };
    const sourceInputs = await readAll(sources), configInputs = await readAll(configFiles);
    if (cancelled()) return undefined;
    const present = new Set([...sourceInputs, ...configInputs].map(item => item.path));
    for (const file of this.texts.keys()) if (!present.has(file)) this.texts.delete(file);
    const problems: AnalysisProblem[] = [];
    const generated = analyzeSources(this.folder.name, sourceInputs, configInputs, { cache: this.cache, problems, languages, ...(truncated ? { limit: MAX_SOURCE_FILES } : {}), unread: unread.map(uri => path.posix.relative(this.folder.uri.path, uri.path)) });
    return {
      document: mergeGeneratedDocument(generated, previous as Partial<GeneratedDocument> | undefined), files: sourceInputs.length,
      imports: generated.relationships.filter(edge => edge.id.startsWith("import:")).length, truncated, skipped, unlisted, problems
    };
  }
}
