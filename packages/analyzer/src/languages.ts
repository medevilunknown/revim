import { dart } from "./dart.js";
import { go } from "./go.js";
import { jvm } from "./jvm.js";
import { python } from "./python.js";
import { sql } from "./sql.js";
import { swift } from "./swift.js";
import { typescript } from "./typescript.js";
import { digest, lineCounter, mask, type LanguageAdapter, type SourceInput } from "./facts.js";
import { NATIVE, PACKS, UNREAD } from "./library/index.js";
import { adapterFor, filePattern, queriesIn, readPack, type LanguagePack } from "./packs.js";

/** Languages with a reader of their own. */
export const NATIVE_LANGUAGES: readonly LanguageAdapter[] = [typescript, python, go, jvm, dart, swift, sql].map(language => {
  const { concepts, style, ignoreCase } = NATIVE[language.id], patterns = Object.entries(concepts).map(([name, rule]) => ({ name, pattern: new RegExp((rule as RegExp).source, `gm${ignoreCase ? "i" : ""}`) }));
  return { ...language, inspect(file: string, content: string) {
    const read = language.inspect(file, content), queries = language.id === "typescript" || language.id === "sql" ? [] : queriesIn(content, style);
    const facts = queries.length ? { ...read, dataAccess: [...(read.dataAccess ?? []), ...queries] } : read, likely = patterns.filter(({ pattern }) => content.search(pattern) >= 0);
    if (!likely.length) return facts;
    const code = mask(content, style), lineAt = lineCounter(content);
    const found = likely.flatMap(({ name, pattern }) => { for (const match of content.matchAll(pattern)) { const index = match.index + Math.max(0, match[0].search(/\S/)); if (/\S/.test(code[index] ?? " ")) return [{ name, line: lineAt(index) }]; } return []; });
    return found.length ? { ...facts, concepts: found } : facts;
  } };
});

/** A project may describe languages of its own in this folder, one JSON file for each. */
export const LANGUAGE_FOLDER = "revim-languages";
export const MAX_LANGUAGE_FILES = 50;
export const isLanguageFile = (file: string): boolean => new RegExp(`^${LANGUAGE_FOLDER}/[^/]+\\.json$`).test(file);

export interface LanguageSet {
  readonly languages: readonly LanguageAdapter[];
  /** Changes with the project's own descriptions, so that earlier readings are not reused for a new one. */
  readonly version: string;
  readonly problems: ReadonlyArray<{ path: string; message: string }>;
  /** The text settles which language it is when several share a file ending. Without the text, the most likely one is given. */
  of(file: string, content?: string): LanguageAdapter | undefined;
  readonly sourceGlob: string;
}
/** Endings that other tools use too, so the text has to look like the language. */
const UNSURE = new Set([".v", ".m", ".h", ".pl", ".pro", ".fs", ".vs", ".cl", ".cls", ".d", ".pkl"]);
const nameOf = (file: string) => file.slice(file.lastIndexOf("/") + 1).toLowerCase();
export function languageSet(files: SourceInput[] = []): LanguageSet {
  const problems: Array<{ path: string; message: string }> = [], own: LanguageAdapter[] = [];
  const builtIn = [...NATIVE_LANGUAGES, ...PACKS.map(adapterFor)];
  const taken = new Set(builtIn.flatMap(language => [language.id, ...language.extensions.map(extension => `*${extension}`), ...(language.pack?.files ?? [])].map(item => item.toLowerCase())));
  for (const file of files.slice(0, MAX_LANGUAGE_FILES)) {
    try {
      const pack = readPack(file.content), clash = [pack.id, ...pack.files].find(item => taken.has(item.toLowerCase()));
      // A project could otherwise hide its own code from the map.
      if (clash) throw new Error(`Revim already reads ${clash}`);
      for (const item of [pack.id, ...pack.files]) taken.add(item.toLowerCase());
      own.push(adapterFor(pack));
    } catch (error) { problems.push({ path: file.path, message: `Language not used: ${(error as Error).message}` }); }
  }
  const languages = [...own, ...builtIn], byEnding = new Map<string, LanguageAdapter[]>(), byPattern: Array<{ pattern: RegExp; language: LanguageAdapter }> = [], globs: string[] = [];
  for (const language of languages) for (const item of [...language.extensions.map(extension => `*${extension}`), ...(language.pack?.files ?? [])]) {
    globs.push(item);
    if (/^\*\.\w+$/.test(item)) { const ending = item.slice(1).toLowerCase(), known = byEnding.get(ending); if (known) known.push(language); else byEnding.set(ending, [language]); }
    else byPattern.push({ pattern: filePattern(item), language });
  }
  // One test for all names first, because most files have a plain ending.
  const special = new RegExp(byPattern.map(item => item.pattern.source).join("|"), "i");
  return {
    languages, problems, version: own.length ? digest(files.map(file => file.content).join("\0")) : "",
    sourceGlob: `**/{${[...new Set(globs)].join(",")}}`,
    of(file, content) {
      if (special.test(file)) return byPattern.find(item => item.pattern.test(file))!.language;
      const ending = /\.[^./]+$/.exec(nameOf(file))?.[0] ?? "", candidates = byEnding.get(ending);
      if (!candidates || content === undefined) return candidates?.find(language => !language.pack?.detect) ?? candidates?.[0];
      return candidates.find(language => language.pack?.detect?.test(content)) ?? candidates.find(language => !language.pack?.detect) ?? (UNSURE.has(ending) ? undefined : candidates[0]);
    }
  };
}
const BUILT_IN = languageSet();
export const LANGUAGES = BUILT_IN.languages;
export const languageOf = BUILT_IN.of;
/** Code comes before layout and settings when a project has more files than Revim reads. */
export const isFormat = (language: LanguageAdapter | undefined): boolean => language?.pack?.type === "format";

/** What Revim does with a language, from what its reader holds. Nothing here is a promise about future work. */
export type Support = "yes" | "part" | "no";
export interface LanguageSupport { id: string; name: string; files: string[]; format: boolean; levels: Record<"detect" | "syntax" | "symbols" | "links" | "flow" | "framework" | "semantics" | "crossLanguage" | "runtime" | "impact", Support>; limits?: string; about?: LanguagePack["about"] }
export function supportOf(language: LanguageAdapter): LanguageSupport {
  const { pack } = language, native = NATIVE[language.id], script = pack?.readAs?.id;
  const symbols = !pack || script || pack.reader || pack.symbols?.length, links = pack ? Boolean(script || pack.reader || pack.resolver || pack.imports?.some(rule => rule.resolve.by !== "library")) : language.id !== "sql" && language.id !== "swift";
  const part = (value: unknown): Support => value ? "part" : "no";
  return {
    id: language.id, name: language.name, files: [...language.extensions.map(extension => `*${extension}`), ...(pack?.files ?? [])], format: isFormat(language),
    levels: {
      detect: "yes", syntax: language.id === "typescript" || script === "component" ? "yes" : "no", symbols: part(symbols), links: part(links), flow: part(language.id === "typescript" || script === "typescript" || language.id === "python" || language.id === "jvm" || ["csharp", "go", "dart", "rust"].includes(language.id)),
      framework: part(script || pack?.routes || ["csharp", "php", "ruby", "rust", "typescript", "python", "go", "jvm", "dart"].includes(language.id)), semantics: part(native || Object.keys(pack?.concepts ?? {}).length),
      crossLanguage: part(!pack || script || pack.routes || pack.queries || ["html", "docker", "github-actions", "shell", "make", "gitlab-ci", "agent-instructions", "godot-scene"].includes(language.id)), runtime: "no", impact: part(links)
    },
    ...(pack?.limits ?? native?.limits ? { limits: pack?.limits ?? native?.limits } : {}), ...(pack?.about ?? native?.about ? { about: pack?.about ?? native?.about } : {})
  };
}

/** Languages people should know were left out, by file ending. */
export const unreadLanguage = (file: string): string | undefined => { const ending = /\.([^./]+)$/.exec(file.toLowerCase())?.[1] ?? ""; return Object.hasOwn(UNREAD, ending) ? UNREAD[ending] : undefined; };
export const UNREAD_GLOB = `**/*.{${Object.keys(UNREAD).join(",")}}`;

/** Written by a tool for a tool: build output, code generators and minifiers. */
export const isGeneratedName = (file: string): boolean => /\.(?:min|bundle|chunk)\.[cm]?js$|\.(?:g|gr|freezed|mocks|pb|pbenum|pbjson|pbserver)\.dart$|\.pb(?:\.gw)?\.go$|\.pb\.(?:h|cc)$|(?:^|\/)moc_[^/]+\.cpp$|\.(?:designer|g|g\.i)\.cs$|(?:^|\/)obj\/(?:.*\/)?[^/]+\.cs$|_pb2(?:_grpc)?\.pyi?$|_pb\.[jt]s$|_pb\.rb$|\.min\.css$|(?:^|\/)(?:GeneratedPluginRegistrant|generated_plugin_registrant|dart_plugin_registrant)\.\w+$/i.test(file);
/** Minified code has very long lines throughout. A single long line of data in normal code does not count. */
export const isGeneratedCode = (file: string, content: string): boolean => isGeneratedName(file) || /\.(?:[cm]?js|css|html?)$/i.test(file) && content.length > 5000 && content.length / content.split("\n").length > 400;

export const isConfigFile = (name: string): boolean => /^readme\.md$/i.test(name) || LANGUAGES.some(language => language.configFiles?.test(name));
export const IGNORED_DIRECTORIES = ["node_modules", ".git", "dist", "build", "coverage", "out", "vendor", "target", ".next", ".nuxt", ".turbo", ".venv", "venv", "__pycache__", ".tox", ".gradle", ".revim", "site-packages",
  ".dart_tool", ".symlinks", ".plugin_symlinks", "ephemeral", "Pods", "DerivedData", ".build", ".expo", ".svelte-kit", ".output", ".vercel", ".netlify", ".cache", ".mypy_cache", ".pytest_cache", ".ruff_cache",
  ".nyc_output", "htmlcov", "test-results", "playwright-report", ".testsprite", "bower_components", "third_party", "third-party"];
/** Glob forms of the same rules, for hosts that search with patterns. */
export const SOURCE_GLOB = BUILT_IN.sourceGlob;
export const CONFIG_GLOB = "**/{tsconfig*.json,jsconfig*.json,package.json,go.mod,pubspec.yaml,Cargo.toml,Scarb.toml,pyproject.toml,README.md}";
export const IGNORED_GLOB = `**/{${IGNORED_DIRECTORIES.join(",")}}/**`;
export const isIgnoredPath = (file: string): boolean => file.split("/").some(part => IGNORED_DIRECTORIES.includes(part));
export const MAX_SOURCE_FILES = 5000;
/** Counted apart from code, so that a folder of pages never pushes code off the map. */
export const MAX_FORMAT_FILES = 2000;
export const MAX_CONFIG_FILES = 1000;
export const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const APART = new Set(["c", "cpp", "csharp", "php", "ruby", "rust"]);
export const LANGUAGE_NAMES = `TypeScript, JavaScript, Python, Go, Java, Kotlin, C#, C, C++, PHP, Ruby, Rust, Dart, Swift, SQL and ${PACKS.filter(pack => !APART.has(pack.id)).length} other languages and formats`;
