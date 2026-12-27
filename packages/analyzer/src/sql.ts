// SQL schema files: tables, columns, foreign keys and row-level security, read from the text of the statements.
import { codeOnly, digest, lineCounter, mask, purposeSentence, type DataAccessReference, type LanguageAdapter, type SourceFacts, type TableReference } from "./facts.js";

const NAME = String.raw`(?:"[^"\n]+"|\x60[^\x60\n]+\x60|\[[^\]\n]+\]|[\p{L}_][\p{L}\p{N}_$]*)`;
const QUALIFIED = String.raw`${NAME}(?:\s*\.\s*${NAME})*`;
const unquote = (name: string) => name.replace(/^["`[]|["`\]]$/g, "");
/** `public.Users` and `users` are the same table unless a name is quoted differently on purpose, which is rare. */
export const tableName = (qualified: string): string => {
  const parts = qualified.match(new RegExp(NAME, "gu"))!.map(unquote);
  if (parts.length > 1 && /^(?:public|dbo|main)$/i.test(parts[0])) parts.shift();
  return parts.join(".").toLowerCase();
};
const STYLE = { line: ["--"], block: ["/*", "*/"] as [string, string], quotes: ["'"] };
/** Splits at commas that are not inside parentheses or a quoted name. */
function topLevel(text: string): Array<{ text: string; offset: number }> {
  const parts: Array<{ text: string; offset: number }> = [];
  let depth = 0, start = 0;
  for (let index = 0; index <= text.length; index += 1) {
    if (text[index] === '"') { const close = text.indexOf('"', index + 1); if (close > 0) { index = close; continue; } }
    if (text[index] === "(") depth += 1; else if (text[index] === ")") depth -= 1;
    if (index === text.length || text[index] === "," && depth === 0) { parts.push({ text: text.slice(start, index), offset: start }); start = index + 1; }
  }
  return parts;
}

function inspect(_path: string, content: string): SourceFacts {
  // Function bodies are programs, not schema.
  const text = mask(content, STYLE).replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, body => body.replace(/[^\n]/g, " "));
  const lineAt = lineCounter(content);
  const tables = new Map<string, TableReference>();
  const table = (name: string, line: number, created = false): TableReference => {
    const known = tables.get(name) ?? { name, line, columns: [], references: [], policies: [], created };
    if (created && !known.created) { known.created = true; known.line = line; }
    tables.set(name, known);
    return known;
  };
  const referencesIn = (part: string, offset: number, owner: TableReference) => {
    for (const match of part.matchAll(new RegExp(String.raw`\breferences\s+(${QUALIFIED})`, "giu"))) owner.references.push({ table: tableName(match[1]), line: lineAt(offset + match.index) });
  };
  for (const match of text.matchAll(new RegExp(String.raw`\bcreate\s+(?:(?:global|local)\s+)?(?:(?:temp|temporary|unlogged)\s+)?table\s+(?:if\s+not\s+exists\s+)?(${QUALIFIED})\s*\(`, "giu"))) {
    if (/\btemp(?:orary)?\b/i.test(match[0])) continue;
    const start = match.index + match[0].length;
    let end = start, depth = 1;
    while (end < text.length && depth) { if (text[end] === "(") depth += 1; if (text[end] === ")") depth -= 1; end += 1; }
    const owner = table(tableName(match[1]), lineAt(match.index), true);
    for (const part of topLevel(text.slice(start, end - 1))) {
      const first = new RegExp(String.raw`^\s*(${NAME})`, "u").exec(part.text)?.[1];
      if (first && !/^(?:constraint|primary|foreign|unique|check|exclude|like|key|index|fulltext)$/i.test(first)) owner.columns.push(unquote(first));
      referencesIn(part.text, start + part.offset, owner);
    }
  }
  for (const match of text.matchAll(new RegExp(String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(${QUALIFIED})([^;]*)`, "giu"))) {
    const owner = table(tableName(match[1]), lineAt(match.index));
    const body = match[2], offset = match.index + match[0].length - body.length;
    for (const column of body.matchAll(new RegExp(String.raw`\badd\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?(?!column\b|constraint\b|primary\b|foreign\b|unique\b|check\b|index\b)(${NAME})`, "giu"))) owner.columns.push(unquote(column[1]));
    referencesIn(body, offset, owner);
    if (/\benable\s+row\s+level\s+security\b/i.test(body)) owner.rowSecurity = lineAt(match.index);
  }
  for (const match of text.matchAll(new RegExp(String.raw`\bcreate\s+policy\s+(${NAME})\s+on\s+(${QUALIFIED})`, "giu"))) table(tableName(match[2]), lineAt(match.index)).policies.push({ name: unquote(match[1]), line: lineAt(match.index) });
  const comment = /^\s*((?:--[^\n]*\n?)+|\/\*[\s\S]*?\*\/)/.exec(content);
  const purpose = comment && purposeSentence(comment[1].replace(/^--/gm, "//"));
  return {
    imports: [], reexports: [], tables: [...tables.values()], symbols: [...tables.values()].filter(item => item.created).map(({ name, line }) => ({ name, line })),
    ...(purpose ? { documentation: { text: purpose, line: lineAt(comment.index + comment[0].search(/\S/)) } } : {}),
    fingerprint: digest(codeOnly(content, STYLE))
  };
}

const query = (pattern: string) => new RegExp(String.raw`\b${pattern}\s+(${QUALIFIED})`, "giu");
const QUERY_PATTERNS: Array<[RegExp, DataAccessReference["access"]]> = [
  [query(String.raw`(?:insert\s+into|merge\s+into|replace\s+into|delete\s+from)`), "writes"],
  [query(String.raw`update(?!\s+set\b)`), "writes"],
  [query(String.raw`(?<!\bdelete\s)from`), "reads"],
  [query("join"), "reads"]
];
/** Tables named by a SQL statement written as a string inside other code. */
export function tablesInQuery(query: string): Array<Omit<DataAccessReference, "line">> {
  if (!/^\s*(?:with|select|insert|update|delete|merge|replace)\b/i.test(query)) return [];
  const text = mask(query, STYLE);
  const found = new Map<string, Omit<DataAccessReference, "line">>();
  for (const [pattern, access] of QUERY_PATTERNS) for (const match of text.matchAll(pattern)) { const table = tableName(match[1]); found.set(`${access}:${table}`, { table, access }); }
  return [...found.values()];
}

export const sql: LanguageAdapter = { id: "sql", name: "SQL", extensions: [".sql", ".pgsql", ".psql"], inspect, prepare: () => () => [] };
