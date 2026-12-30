// Where code comes out: which definition answers a route, and which code sends a request to it. Read from text; nothing is executed.
import type { RouteReference } from "./facts.js";
import type { Flow } from "./uses.js";

export interface Served { file: string; route: RouteReference }
/** A request in one file that only one file answers. */
export interface Asked { file: string; line: number; answers: Served[] }
export interface Ways { served: Served[]; asked: Asked[]; contentOf: (file: string) => string }

/** A longer registration was written by a program, or never ends. */
const MAX_REGISTRATION = 20_000;
/**
 * The rest of the call that registers a route, after its path. Text in quotes is blanked, so that a word in it is not
 * taken for a name. In a list such as `"/settings": (context) => …` it ends with the entry.
 */
export function registration(content: string, route: RouteReference): string {
  let start = 0;
  for (let line = 1; line < route.line; line += 1) { start = content.indexOf("\n", start) + 1; if (!start) return ""; }
  const near = content.slice(start, start + 2000), bare = route.path.replace(/^\//, "");
  // Revim writes some paths with a slash that the code leaves out.
  // An empty path or a lone slash is looked for with both its quotes: `/"` is also how a longer path can end.
  const own = [route.path, bare].flatMap(path => ["\"", "'", "`"].map(quote => { const text = `${path.length > 1 ? "" : quote}${path}${quote}`, index = near.indexOf(text); return index < 0 ? -1 : index + text.length; })).filter(end => end >= 0).sort((a, b) => a - b)[0];
  // `.route("/path").get(…)` closes the path before the code is named, or has it on an earlier line.
  const chained = own === undefined || /^\s*\)\s*\./.test(near.slice(own)) ? new RegExp(`\\.\\s*${route.method === "ANY" ? "all" : route.method}\\s*\\(`, "i").exec(near) : undefined;
  const at = chained ? chained.index + chained[0].length : own;
  if (at === undefined || route.method === "PAGE" && own === undefined) return "";
  let depth = 0, text = "", entry: boolean | undefined;
  for (let index = start + at; index < content.length && text.length < MAX_REGISTRATION; index += 1) {
    const char = content[index];
    if (entry === undefined && !/\s/.test(char)) entry = char === ":";
    if (content.startsWith("//", index) || content.startsWith("/*", index)) { const end = content.indexOf(content[index + 1] === "/" ? "\n" : "*/", index + 2); if (end < 0) break; index = content[index + 1] === "/" ? end - 1 : end + 1; text += " "; continue; }
    if (char === "\"" || char === "'" || char === "`") {
      let end = index + 1; while (end < content.length && content[end] !== char && (char === "`" || content[end] !== "\n")) end += content[end] === "\\" && char !== "`" ? 2 : 1;
      // A quote that does not close on its line is something else, such as a lifetime in Rust.
      if (content[end] === char) { text += " "; index = end; }
      continue;
    }
    if ("([{".includes(char)) depth += 1;
    else if (")]}".includes(char)) { depth -= 1; if (depth < 0) break; }
    else if (char === "," && entry && !depth) break;
    text += char;
  }
  return text;
}
/** A decorator, an annotation or an attribute stands above the definition that it is about. */
export const standsAbove = (content: string, line: number): boolean => { let start = 0; for (let at = 1; at < line; at += 1) start = content.indexOf("\n", start) + 1; return /^\s*(?:@|#?\[)/.test(content.slice(start, start + 200)); };
/** What a route is hung on: `app` in `app.get("/x", …)` and in `@app.get("/x")`. */
export function hungOn(content: string, route: RouteReference): string | undefined {
  let start = 0; for (let at = 1; at < route.line; at += 1) start = content.indexOf("\n", start) + 1;
  return /^\s*@?(?:[\w$.]+\s*=\s*)?([A-Za-z_$][\w$]*)\s*(?:\.|$)/.exec(content.slice(start, start + 200).split("\n")[0])?.[1];
}
/** The definition at a line: the last one that begins at or before it. */
export const definitionAt = (flow: Flow, line: number): Flow["definitions"][number] | undefined => flow.definitions.reduce<Flow["definitions"][number] | undefined>((best, item) => item.name && item.line <= line && (!best || item.line >= best.line) ? item : best, undefined);
export const names = (text: string): Set<string> => new Set(text.match(/[A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*/g)?.flatMap(chain => { const parts = chain.split(/\s*\.\s*/); return parts.map((_, at) => parts.slice(0, at + 1).join(".")).concat(parts); }) ?? []);
