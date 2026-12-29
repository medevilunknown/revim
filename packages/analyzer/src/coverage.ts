// What a scan left out and why some files stand alone. A map that looks complete but is not would mislead.
import type { RevimCoverage } from "@revim/core";
import type { LanguageAdapter, RevimNode, SourceFacts } from "./facts.js";
import { supportOf, unreadLanguage } from "./languages.js";

const DATA_FILE = /\.(?:css|s[ac]ss|less|json5?|svg|png|jpe?g|gif|webp|avif|ico|mp[34]|wav|woff2?|ttf|otf|html?|md|mdx|txt|ya?ml|toml|graphql|gql|wasm|csv|xml|pdf|glsl)(?:\?.*)?$/i;
/** Styles, pictures and data are not code, so an import of them is not a missing link. */
export const isCodeImport = (specifier: string): boolean => !DATA_FILE.test(specifier);

export function coverageOf(languages: Iterable<LanguageAdapter>, others: string[], generated: number, limit?: number): RevimCoverage {
  const count = (names: string[]) => [...names.reduce((all, name) => all.set(name, (all.get(name) ?? 0) + 1), new Map<string, number>())].map(([language, files]) => ({ language, files })).sort((a, b) => b.files - a.files || a.language.localeCompare(b.language));
  const all = [...languages], separate = new Set(all.filter(language => supportOf(language).levels.links === "no" && language.id !== "sql").map(language => language.name));
  return {
    read: count(all.map(language => language.name)).map(item => separate.has(item.language) ? { ...item, links: false } : item),
    notRead: count(others.flatMap(file => unreadLanguage(file) ?? [])),
    ...(generated ? { generated } : {}), ...(limit ? { limit } : {})
  };
}

type Reason = "expected" | "unresolved" | "unclear";
/** Why nothing on the map touches this file. Says "unclear" rather than calling code unused. */
export function standsAlone(file: string, adapter: LanguageAdapter, node: RevimNode, fact: SourceFacts, unresolved: string[], tables: Set<string>): { reason: Reason; text: string } {
  const language = adapter.id;
  if (unresolved.length) return { reason: "unresolved", text: "It imports files that Revim could not find, so links are missing here." };
  if (language === "sql") {
    const missing = [...new Set((fact.tables ?? []).map(table => table.name).filter(name => !tables.has(name)))];
    if (missing.length) return { reason: "unresolved", text: `It changes ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` and ${missing.length - 5} more` : ""}, which no SQL file here creates.` };
    return { reason: "expected", text: "It creates or changes no table. Revim does not link functions, views, triggers or plain data changes." };
  }
  if (node.kind === "software:test") return { reason: "expected", text: "Test runners find tests by name, so nothing imports them." };
  if (language === "swift") return { reason: "expected", text: "Swift files of one app use each other without importing, and Revim does not follow that." };
  if (adapter.pack?.implicit) return { reason: "expected", text: adapter.pack.implicit };
  if (adapter.pack && supportOf(adapter).levels.links === "no") return { reason: "expected", text: `Revim lists what ${adapter.name} files define and does not follow links between them.` };
  if (/\.gradle(?:\.kts)?$|\.d\.[cm]?ts$/i.test(file)) return { reason: "expected", text: "The build tool or compiler picks it up by its name." };
  if (language === "csharp" && !fact.flow || language === "php") return { reason: "unclear", text: "Files of one namespace use each other without importing, and Revim does not follow that. It may also be unused." };
  if (language === "ruby") return { reason: "unclear", text: "Rails and similar frameworks load Ruby files by name, and Revim does not follow that. It may also be unused." };
  if ((language === "jvm" || language === "go") && !fact.flow) return { reason: "unclear", text: "Files of one package use each other without importing, and Revim does not follow that. It may also be unused." };
  if (node.tags.some(tag => tag.startsWith("route:"))) return { reason: "expected", text: "The framework or server opens it by its address." };
  if (node.kind === "software:config" || node.kind === "software:command" || /(?:^|\/)(?:main|index|app|setup|manage|__init__|_\w+)\.\w+$/i.test(file)) return { reason: "expected", text: "Files like this are usually started by a tool or a person, not imported." };
  return { reason: "unclear", text: "No file that Revim read uses it, and it uses none. It may be unused, or be loaded in a way Revim cannot see, such as by name while the program runs." };
}
