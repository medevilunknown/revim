import { c } from "./c.js";
import { csharp } from "./csharp.js";
import { dart } from "./dart.js";
import { go } from "./go.js";
import { jvm } from "./jvm.js";
import { php } from "./php.js";
import { python } from "./python.js";
import { ruby } from "./ruby.js";
import { rust } from "./rust.js";
import { sql } from "./sql.js";
import { swift } from "./swift.js";
import { typescript } from "./typescript.js";
import type { LanguageAdapter } from "./facts.js";

export const LANGUAGES: readonly LanguageAdapter[] = [typescript, python, go, jvm, csharp, c, php, ruby, rust, dart, swift, sql];
/** Languages people should know were left out, by file ending. */
const UNREAD: Record<string, string> = {
fs: "F#", vb: "Visual Basic", m: "Objective-C", mm: "Objective-C",
  scala: "Scala", clj: "Clojure", groovy: "Groovy", ex: "Elixir", exs: "Elixir", erl: "Erlang", hs: "Haskell", ml: "OCaml", lua: "Lua", pl: "Perl", r: "R", jl: "Julia", zig: "Zig", nim: "Nim", sol: "Solidity",
  vue: "Vue", svelte: "Svelte", astro: "Astro", ipynb: "Jupyter notebooks"
};
export const unreadLanguage = (file: string): string | undefined => { const ending = /\.([^./]+)$/.exec(file.toLowerCase())?.[1] ?? ""; return Object.hasOwn(UNREAD, ending) ? UNREAD[ending] : undefined; };
export const UNREAD_GLOB = `**/*.{${Object.keys(UNREAD).join(",")}}`;

/** Written by a tool for a tool: build output, code generators and minifiers. */
export const isGeneratedName = (file: string): boolean => /\.(?:min|bundle|chunk)\.[cm]?js$|\.(?:g|gr|freezed|mocks|pb|pbenum|pbjson|pbserver)\.dart$|\.pb(?:\.gw)?\.go$|\.pb\.(?:h|cc)$|(?:^|\/)moc_\w+\.cpp$|\.(?:designer|g|g\.i)\.cs$|(?:^|\/)obj\/(?:.*\/)?[^/]+\.cs$|_pb2(?:_grpc)?\.pyi?$|_pb\.[jt]s$|(?:^|\/)(?:GeneratedPluginRegistrant|generated_plugin_registrant|dart_plugin_registrant)\.\w+$/i.test(file);
/** Minified code has very long lines throughout. A single long line of data in normal code does not count. */
export const isGeneratedCode = (file: string, content: string): boolean => isGeneratedName(file) || /\.[cm]?js$/i.test(file) && content.length > 5000 && content.length / content.split("\n").length > 400;

const byExtension = new Map(LANGUAGES.flatMap(language => language.extensions.map(extension => [extension, language] as const)));
export const languageOf = (file: string): LanguageAdapter | undefined => byExtension.get(/\.[^./]+$/.exec(file.toLowerCase())?.[0] ?? "");

export const SOURCE_EXTENSIONS: readonly string[] = [...byExtension.keys()];
export const isConfigFile = (name: string): boolean => /^readme\.md$/i.test(name) || LANGUAGES.some(language => language.configFiles?.test(name));
export const IGNORED_DIRECTORIES = ["node_modules", ".git", "dist", "build", "coverage", "out", "vendor", "target", ".next", ".nuxt", ".turbo", ".venv", "venv", "__pycache__", ".tox", ".gradle", ".revim", "site-packages",
  ".dart_tool", "ephemeral", "Pods", "DerivedData", ".build", ".expo", ".svelte-kit", ".output", ".vercel", ".netlify", ".cache", ".mypy_cache", ".pytest_cache", ".ruff_cache",
  ".nyc_output", "htmlcov", "test-results", "playwright-report", ".testsprite", "bower_components", "third_party", "third-party"];
/** Glob forms of the same rules, for hosts that search with patterns. */
export const SOURCE_GLOB = `**/*.{${SOURCE_EXTENSIONS.map(extension => extension.slice(1)).join(",")}}`;
export const CONFIG_GLOB = "**/{tsconfig*.json,jsconfig*.json,package.json,go.mod,Cargo.toml,pubspec.yaml,README.md}";
export const IGNORED_GLOB = `**/{${IGNORED_DIRECTORIES.join(",")}}/**`;
export const isIgnoredPath = (file: string): boolean => file.split("/").some(part => IGNORED_DIRECTORIES.includes(part));
export const MAX_SOURCE_FILES = 5000;
export const MAX_CONFIG_FILES = 1000;
export const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
export const LANGUAGE_NAMES = "TypeScript, JavaScript, Python, Go, Java, Kotlin, C#, C, C++, PHP, Ruby, Rust, Dart, Swift and SQL";
