import { go } from "./go.js";
import { jvm } from "./jvm.js";
import { python } from "./python.js";
import { sql } from "./sql.js";
import { typescript } from "./typescript.js";
import type { LanguageAdapter } from "./facts.js";

export const LANGUAGES: readonly LanguageAdapter[] = [typescript, python, go, jvm, sql];
const byExtension = new Map(LANGUAGES.flatMap(language => language.extensions.map(extension => [extension, language] as const)));
export const languageOf = (file: string): LanguageAdapter | undefined => byExtension.get(/\.[^./]+$/.exec(file.toLowerCase())?.[0] ?? "");

export const SOURCE_EXTENSIONS: readonly string[] = [...byExtension.keys()];
export const isConfigFile = (name: string): boolean => /^readme\.md$/i.test(name) || LANGUAGES.some(language => language.configFiles?.test(name));
export const IGNORED_DIRECTORIES = ["node_modules", ".git", "dist", "build", "coverage", "out", "vendor", "target", ".next", ".nuxt", ".turbo", ".venv", "venv", "__pycache__", ".tox", ".gradle", ".revim", "site-packages"];
/** Glob forms of the same rules, for hosts that search with patterns. */
export const SOURCE_GLOB = `**/*.{${SOURCE_EXTENSIONS.map(extension => extension.slice(1)).join(",")}}`;
export const CONFIG_GLOB = "**/{tsconfig*.json,jsconfig*.json,package.json,go.mod,README.md}";
export const IGNORED_GLOB = `**/{${IGNORED_DIRECTORIES.join(",")}}/**`;
export const isIgnoredPath = (file: string): boolean => file.split("/").some(part => IGNORED_DIRECTORIES.includes(part));
export const MAX_SOURCE_FILES = 5000;
export const MAX_CONFIG_FILES = 1000;
export const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
export const LANGUAGE_NAMES = "TypeScript, JavaScript, Python, Go, Java, Kotlin and SQL";
