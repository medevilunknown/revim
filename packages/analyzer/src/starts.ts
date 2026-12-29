// What a project says about itself: its purpose, and where it starts. Both are quoted with their line, never guessed.
import * as path from "node:path";
import type { RevimClaim, RevimEvidence } from "@revim/core";
import type { RevimNode, SourceInput } from "./facts.js";
import { purposeSentence } from "./facts.js";
import { readmeIntro } from "./hierarchy.js";
import { resolveSourcePath } from "./typescript.js";

type Way = "command" | "app" | "library" | "script";
interface Start { file: string; way: Way; text: string; at: string; line: number; says: string }
/** The evidence that holds the project's purpose in its own words. */
const PURPOSE = "doc:project";

const lineOf = (content: string, index: number) => content.slice(0, index).split("\n").length;
const nameIn = (file: string) => path.posix.basename(file);
/** The settings of one kind of TOML section, each time it occurs. Enough for manifests, which hold simple text values here. */
function sections(content: string, name: string): Array<Map<string, { value: string; line: number }>> {
  const found: Array<Map<string, { value: string; line: number }>> = [];
  let open: Map<string, { value: string; line: number }> | undefined;
  content.split(/\r?\n/).forEach((text, at) => {
    const header = /^\s*\[{1,2}\s*([^\]]+?)\s*\]{1,2}\s*(?:#.*)?$/.exec(text);
    if (header) { open = header[1] === name ? new Map() : undefined; if (open) found.push(open); return; }
    const pair = open && /^\s*"?([\w.-]+)"?\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(text);
    if (pair) open!.set(pair[1], { value: pair[2] ?? pair[3], line: at + 1 });
  });
  return found;
}
const json = (file: SourceInput): Record<string, unknown> | undefined => { try { const value = JSON.parse(file.content); return value && typeof value === "object" && !Array.isArray(value) ? value : undefined; } catch { return undefined; } };
/** The line of a value below a key, or of the key itself. */
function lineIn(content: string, key: string, value?: string): number {
  const start = content.search(new RegExp(`"${key}"\\s*:`)), at = start < 0 ? -1 : value === undefined ? start : content.indexOf(JSON.stringify(value), start);
  return at < 0 ? start < 0 ? 1 : lineOf(content, start) : lineOf(content, at);
}
/** Every file that a package offers, whatever condition it is offered under. */
const offered = (value: unknown): string[] => typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(offered) : [];

/** A main function, as each language writes it at the start of a line. */
const MAIN: Array<[RegExp, RegExp]> = [
  [/\.go$/, /^func main\(\)/m], [/\.java$/, /^[ \t]*(?:public[ \t]+)?static[ \t]+(?:public[ \t]+)?(?:final[ \t]+)?void[ \t]+main[ \t]*\(/m], [/\.kt$/, /^(?:suspend )?fun main\(/m],
  [/\.cs$/, /^[ \t]*(?:(?:public|private|internal)[ \t]+)?static[ \t]+(?:async[ \t]+)?(?:void|int|Task(?:<int>)?)[ \t]+Main[ \t]*\(/m], [/\.(?:c|cc|cpp|cxx)$/, /^(?:int|void|auto)[ \t]+main[ \t]*\(/m],
  [/\.dart$/, /^(?:(?:Future<void>|void)[ \t]+)?main\([^)\n]*\)/m], [/\.swift$/, /^@main\b/m]
];

function* startsOf(sources: Map<string, string>, manifests: SourceInput[]): Generator<Start> {
  const paths = new Set(sources.keys());
  const inside = (folder: string, file: string) => { const full = path.posix.normalize(path.posix.join(folder, file)); return full.startsWith("../") ? undefined : full; };
  for (const manifest of manifests) {
    const folder = path.posix.dirname(manifest.path), kind = nameIn(manifest.path);
    if (kind === "package.json") {
      const item = json(manifest);
      if (!item) continue;
      const name = typeof item.name === "string" ? item.name : path.posix.basename(folder);
      /** Packages offer built files. The source next to the build folder stands for them. */
      const source = (file: string) => { for (const candidate of [file, file.replace(/^(?:\.\/)?(?:out|dist|lib|build)\/(?:(?:esm|cjs|es)\/)?/, "src/")]) { const full = inside(folder, candidate.replace(/\.d\.([cm]?ts)$/, ".$1")), found = full && resolveSourcePath(full, paths); if (found) return found; } return undefined; };
      const bins = typeof item.bin === "string" ? { [name.replace(/^@[^/]+\//, "")]: item.bin } : item.bin && typeof item.bin === "object" ? item.bin as Record<string, unknown> : {};
      for (const [command, target] of Object.entries(bins)) { const file = typeof target === "string" && source(target); if (file) yield { file, way: "command", text: `The command "${command}" starts here.`, at: manifest.path, line: lineIn(manifest.content, "bin", target as string), says: `names the command ${command}` }; }
      const main = [item.main, item.module, ...offered(item.exports)].filter((value): value is string => typeof value === "string" && !value.includes("*"));
      const shown = new Set<string>();
      for (const value of main) { const file = source(value); if (!file || shown.has(file) || file.endsWith(".json")) continue; shown.add(file); const key = [item.main, item.module].includes(value) ? item.main === value ? "main" : "module" : "exports"; yield { file, way: "library", text: `Code that uses the package "${name}" loads this file.`, at: manifest.path, line: lineIn(manifest.content, key, value), says: `offers it as ${key} of ${name}` }; }
      // Node loads index.js when a published package names nothing else.
      if (!main.length && item.private !== true && item.version && paths.has(inside(folder, "index.js") ?? "")) yield { file: inside(folder, "index.js")!, way: "library", text: `Code that uses the package "${name}" loads this file.`, at: manifest.path, line: lineIn(manifest.content, "name"), says: `names no main file for ${name}, so Node loads index.js` };
      const scripts = item.scripts && typeof item.scripts === "object" ? item.scripts as Record<string, unknown> : {};
      for (const script of ["start", "dev"]) { const text = scripts[script], target = typeof text === "string" && /(?:^|[\s/])(?:node|nodemon|tsx|ts-node|bun)\s+(?:(?:run|watch|-\S+)\s+)*([\w./-]+)/.exec(text)?.[1], file = target && source(target); if (file) { yield { file, way: "app", text: `"npm ${script === "start" ? "start" : "run dev"}" starts this file.`, at: manifest.path, line: lineIn(manifest.content, script), says: `starts it with the script ${script}` }; break; } }
      const page = inside(folder, "index.html"), content = page && sources.get(page), script = content ? /<script\b[^>]*\btype=["']module["'][^>]*>/i.exec(content) : null;
      if (page && script) yield { file: page, way: "app", text: "The browser opens this page first.", at: page, line: lineOf(content!, script.index), says: "loads the code of the page" };
    } else if (kind === "pyproject.toml") {
      for (const name of ["project.scripts", "project.gui-scripts", "tool.poetry.scripts"]) for (const [command, { value, line }] of sections(manifest.content, name).flatMap(item => [...item])) {
        const module = value.split(":")[0].trim().replace(/\./g, "/"), file = ["", "src"].flatMap(root => [`${module}.py`, `${module}/__init__.py`].map(item => inside(folder, path.posix.join(root, item)))).find(item => item && paths.has(item));
        if (file) yield { file, way: "command", text: `The command "${command}" starts here.`, at: manifest.path, line, says: `names the command ${command}` };
      }
      for (const name of ["project", "tool.poetry"]) {
        const about = sections(manifest.content, name)[0]?.get("name"), folderName = about?.value.replace(/[-.]/g, "_").toLowerCase();
        const file = folderName && ["", "src"].map(root => inside(folder, path.posix.join(root, folderName, "__init__.py"))).find(item => item && paths.has(item));
        if (about && file) { yield { file, way: "library", text: `Code that uses the package "${about.value}" loads this file.`, at: manifest.path, line: about.line, says: `names the package ${about.value}, and Python loads this file for it` }; break; }
      }
    } else if (kind === "Cargo.toml") {
      const about = sections(manifest.content, "package")[0]?.get("name");
      if (!about) continue;
      const named = new Set<string>();
      for (const item of sections(manifest.content, "bin")) { const name = item.get("name"), file = inside(folder, item.get("path")?.value ?? `src/bin/${name?.value}.rs`); if (name && file && paths.has(file)) { named.add(file); yield { file, way: "command", text: `The command "${name.value}" starts here.`, at: manifest.path, line: (item.get("path") ?? name).line, says: `names the command ${name.value}` }; } }
      // Cargo builds src/main.rs, each file in src/bin, and each folder there with a main.rs.
      const bin = `${inside(folder, "src/bin")}/`, built = (file: string) => file === inside(folder, "src/main.rs") ? about.value : file.startsWith(bin) ? /^([^/]+?)(?:\.rs|\/main\.rs)$/.exec(file.slice(bin.length))?.[1] : undefined;
      for (const file of paths) if (!named.has(file) && built(file)) yield { file, way: "command", text: `The command "${built(file)}" starts here.`, at: manifest.path, line: about.line, says: `describes the package ${about.value}, and Cargo builds a command from this path` };
      const library = inside(folder, sections(manifest.content, "lib")[0]?.get("path")?.value ?? "src/lib.rs");
      if (library && paths.has(library)) yield { file: library, way: "library", text: `Code that uses the crate "${about.value}" loads this file.`, at: manifest.path, line: about.line, says: `describes the crate ${about.value}` };
    }
  }
  for (const [file, content] of sources) {
    const main = MAIN.find(([name]) => name.test(file))?.[1].exec(content);
    if (main && (!file.endsWith(".go") || /^package[ \t]+(\w+)/m.exec(content)?.[1] === "main")) yield { file, way: "command", text: "A program starts here, in its main function.", at: file, line: lineOf(content, main.index + (main[0].length - main[0].trimStart().length)), says: "defines the main function" };
    if (!file.endsWith(".py")) continue;
    const app = /^\w+(?:\s*:\s*\w+)?\s*=\s*(?:\w+\.)?(FastAPI|Flask)\(/m.exec(content), direct = /^if __name__ == ["']__main__["']/m.exec(content);
    if (nameIn(file) === "__main__.py") yield { file, way: "command", text: `"python -m ${path.posix.dirname(file).replace(/^(?:.*\/)?src\//, "").replace(/\//g, ".")}" starts here.`, at: file, line: 1, says: "is what Python runs for a package" };
    else if (app) yield { file, way: "app", text: `The ${app[1]} web application is made here.`, at: file, line: lineOf(content, app.index), says: `creates the ${app[1]} application` };
    else if (direct) yield { file, way: "script", text: "This file can be run by itself.", at: file, line: lineOf(content, direct.index), says: "has code for when it is run" };
  }
}

/** Adds where the project starts to the files it starts in. */
export function addStarts(sources: Map<string, string>, manifests: SourceInput[], nodes: Map<string, RevimNode>, evidence: Map<string, RevimEvidence>): void {
  const seen = new Set<string>();
  for (const { file, way, text, at, line, says } of startsOf(sources, manifests)) {
    const node = nodes.get(`file:${file}`), key = `${file}\n${text}`;
    if (!node || seen.has(key)) continue;
    seen.add(key);
    const id = `start-site:${way}:${at}:${line}:${file}`;
    evidence.set(id, { id, kind: "source", summary: says, source: { path: at, line } });
    (node.claims ??= []).push({ plane: "detected", certainty: "confirmed", text, evidenceRefs: [id] } satisfies RevimClaim);
  }
}

/** Keeps the project's purpose in its own words: from a manifest at the top, or else from the opening of its README. */
export function addPurpose(manifests: SourceInput[], evidence: Map<string, RevimEvidence>): void {
  const top = (name: string) => manifests.find(file => file.path.toLowerCase() === name), put = (text: string, file: SourceInput, line: number) => evidence.set(PURPOSE, { id: PURPOSE, kind: "source", summary: text.slice(0, 400), source: { path: file.path, line } });
  const settings = top("package.json"), described = settings && json(settings)?.description;
  if (settings && typeof described === "string" && purposeSentence(described)) { put(described.trim(), settings, lineIn(settings.content, "description")); return; }
  for (const [name, section] of [["pyproject.toml", "project"], ["pyproject.toml", "tool.poetry"], ["cargo.toml", "package"]]) {
    const file = top(name), found = file && sections(file.content, section)[0]?.get("description");
    if (file && found && purposeSentence(found.value)) { put(found.value.trim(), file, found.line); return; }
  }
  const readme = top("readme.md");
  // Below the first subheading a README is about installing and using, not about what the project is.
  const intro = readme && readmeIntro(readme.content.split(/^##\s/m)[0]);
  // "See the documentation" points elsewhere and says nothing by itself.
  if (readme && intro && !/^(?:see|read|visit|check|click|note|please|welcome|for more|this (?:repo(?:sitory)?|project) (?:has )?moved)\b/i.test(intro.text)) put(intro.text, readme, intro.line);
}
