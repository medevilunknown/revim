// Reads the cells of a Python notebook and the names they share. Nothing is run, and outputs are never opened.
import { codeOnly, digest, mask, purposeSentence, type Masking } from "./facts.js";

/** A name that an import statement creates, with what it stands for. */
export interface CellImport { name?: string; specifier: string; names?: string[]; line: number }
export interface NotebookCell {
  /** The id that the notebook gives the cell. Older notebooks have none, so there the code stands for the cell. */
  key: string;
  /** Position among the cells that hold code, from 1. */
  number: number;
  /** Line of the file. Missing when the notebook is saved without line breaks. */
  line?: number;
  title?: string;
  documentation?: { text: string; line: number };
  fingerprint: string;
  imports: CellImport[];
  defines: Map<string, number>;
  /** Names whose contents the cell sets a part of, such as a column of a table. */
  changes: Map<string, number>;
  /** Names taken from elsewhere. `later` means only inside a function, so not needed until someone calls it. */
  uses: Map<string, { line: number; later: boolean }>;
  /** Written in another language, which was not read. */
  language?: string;
  /** Runs or loads something that can create names Revim cannot see. */
  opaque: boolean;
}

const STYLE: Masking = { line: ["#"], quotes: ['"', "'"], triple: ['"""', "'''"] };
const WORD = String.raw`[\p{L}_][\p{L}\p{N}_]*`;
const KEYWORDS = new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "));
/** Never missing, so a later cell that reuses one of these names says nothing about the order. */
export const BUILTINS = new Set("abs all any ascii bin bool breakpoint bytearray bytes callable chr classmethod compile complex copyright credits delattr dict dir display divmod enumerate eval exec exit filter float format frozenset get_ipython getattr globals hasattr hash help hex id input int isinstance issubclass iter len license list locals map max memoryview min next object oct open ord pow print property quit range repr reversed round set setattr slice sorted staticmethod str sum super tuple type vars zip In Out exit __name__ __file__ __doc__ __builtins__ _".split(" "));
const isError = (name: string) => /^(?:[A-Z]\w*(?:Error|Exception|Warning|Interrupt|Exit)|StopIteration|StopAsyncIteration|NotImplemented|Ellipsis|ExceptionGroup)$/.test(name);
export const alwaysThere = (name: string) => BUILTINS.has(name) || isError(name);

interface RawCell { cell_type?: unknown; source?: unknown; id?: unknown }
interface Line { code: string; at?: number }
const textOf = (cell: RawCell) => Array.isArray(cell.source) ? cell.source.filter(item => typeof item === "string").join("") : typeof cell.source === "string" ? cell.source : "";

/** Commands of the notebook itself are not Python. What `%time` measures is. */
const pythonLine = (line: string) => /^\s*[%!?]/.test(line) ? /^\s*%time\s/.test(line) ? line.replace(/^(\s*)%time\s+/, "$1") : "" : line;

/** Every cell's lines with their place in the file, or without places when the file does not hold one line of code on each of its own. */
function linesOf(content: string, cells: RawCell[]): Line[][] {
  const plain = () => cells.map(cell => textOf(cell).split("\n").map(code => ({ code })));
  const lines = content.split("\n"), starts = lines.flatMap((line, at) => { const found = /^(\s*)"source"\s*:/.exec(line); return found ? [{ at, indent: found[1].length }] : []; });
  const indent = Math.min(...starts.map(item => item.indent)), blocks = starts.filter(item => item.indent === indent);
  if (blocks.length !== cells.length) return plain();
  const result: Line[][] = [];
  for (const [index, cell] of cells.entries()) {
    const placed: Line[] = [];
    for (const [offset, item] of (Array.isArray(cell.source) ? cell.source : textOf(cell) ? [undefined] : []).entries()) {
      const at = blocks[index].at + 1 + offset, text = typeof item === "string" ? item.replace(/\n$/, "") : undefined;
      if (text === undefined || text.includes("\n")) return plain();
      try { if (JSON.parse(lines[at].trim().replace(/,$/, "")) !== item) return plain(); } catch { return plain(); }
      placed.push({ code: text, at: at + 1 });
    }
    result.push(placed);
  }
  return result;
}

interface Book { cells: RawCell[]; lines: Line[][] }
/** Nothing when the text is no notebook, and no cells when its language is not Python. */
function openBook(content: string): Book | undefined {
  try {
    const book = JSON.parse(content);
    if (!book || typeof book !== "object") return undefined;
    const language = String(book.metadata?.kernelspec?.language ?? book.metadata?.language_info?.name ?? "python");
    const cells: RawCell[] = /python/i.test(language) && Array.isArray(book.cells) ? book.cells.filter((cell: unknown) => cell && typeof cell === "object") : [];
    return { cells, lines: linesOf(content, cells) };
  } catch { return undefined; }
}
export const isBrokenNotebook = (content: string): boolean => Boolean(content.trim()) && !openBook(content);

/** `%%bash` and the like hand the whole cell to something else. */
const otherLanguage = (lines: Line[]) => /^\s*%%(?!time|capture|prun)(\w+)/.exec(lines.find(line => line.code.trim())?.code ?? "")?.[1];

/** Code cells of a notebook, one line of code on the line of the file that holds it. */
export function notebookCode(content: string): string {
  const book = openBook(content);
  if (!book) return "";
  const wanted = book.lines.filter((lines, index) => book.cells[index].cell_type === "code" && !otherLanguage(lines)).flat();
  if (!wanted.length) return "";
  // A notebook saved on one line has no lines to point at.
  if (wanted.some(line => line.at === undefined)) return wanted.map(line => pythonLine(line.code)).filter(code => code.trim()).join("\n");
  const result = content.split("\n").map(() => "");
  for (const line of wanted) result[line.at! - 1] = pythonLine(line.code);
  return result.join("\n");
}

/** Comments and text blanked, except for the expressions inside an f-string, which are code. */
function readable(code: string): string {
  const result = mask(code, STYLE).split(""), masked = result.join("");
  for (const match of code.matchAll(/(?<![\p{L}\p{N}_])([rbuft]{1,2})("""|'''|"|')/giu)) {
    // The letter before a string is no name.
    if (masked[match.index] === " ") continue;
    for (let at = match.index; at < match.index + match[1].length; at += 1) result[at] = " ";
    if (!/[ft]/i.test(match[1])) continue;
    const quote = match[2];
    const start = match.index + match[0].length;
    let depth = 0, inner = 0, format = false, at = start;
    for (; at < code.length && (depth || !code.startsWith(quote, at)) && (quote.length > 1 || code[at] !== "\n"); at += 1) {
      const char = code[at];
      result[at] = char === "\n" ? char : " ";
      if (!depth && char === "\\") { at += 1; result[at] = " "; continue; }
      if (char === "{") { if (!depth && code[at + 1] === "{") { at += 1; result[at] = " "; continue; } depth += 1; inner = 0; format = false; result[at] = "("; continue; }
      if (!depth) continue;
      if (char === "}") { depth -= 1; result[at] = ")"; format = depth > 0; continue; }
      // Text inside the expression. Since Python 3.12 it may use the same quotes as the string around it.
      if (!format && /["']/.test(char)) { const end = code.indexOf(char, at + 1); if (end > at) { for (let text = at; text <= end; text += 1) if (code[text] !== "\n") result[text] = " "; at = end; } continue; }
      if (!format && "([".includes(char)) inner += 1; else if (!format && ")]".includes(char)) inner -= 1;
      // A colon inside brackets is a slice. Outside them it starts the format.
      if (!inner && (char === ":" || char === "!" && code[at + 1] !== "=")) format = true;
      if (!format) result[at] = char;
    }
    // A bracket that never closes would swallow the code after it.
    if (depth) for (let back = start; back < at; back += 1) if (result[back] !== "\n") result[back] = " ";
  }
  return result.join("").replace(/\\(\r?\n)/g, (_, end: string) => " ".repeat(end.length + 1));
}

interface Statement { text: string; at: number; indent: number }
const HEADER = /^(?:async\s+)?(?:if|elif|else|for|while|with|try|except|finally|def|class|(?:match|case)(?=\s+[^\s=:]))\b/;
/** Splits code where Python ends a statement. Brackets carry on over line breaks. */
function statements(code: string): Statement[] {
  const found: Statement[] = [];
  let depth = 0, from = 0, indent = 0, fresh = true;
  const push = (end: number, next: number, sameLine: boolean) => {
    const raw = code.slice(from, end), text = raw.trimStart();
    if (fresh) indent = /^[ \t]*/.exec(raw)![0].length;
    if (text.trim()) found.push({ text, at: from + raw.length - text.length, indent });
    from = next; fresh = !sameLine;
  };
  for (let at = 0; at <= code.length; at += 1) {
    const char = code[at];
    if (char === undefined) { push(at, at, false); break; }
    if ("([{".includes(char)) depth += 1;
    else if (")]}".includes(char)) depth = Math.max(0, depth - 1);
    else if (depth) continue;
    else if (char === "\n") push(at, at + 1, false);
    else if (char === ";") push(at, at + 1, true);
    else if (char === ":" && code[at + 1] !== "=" && HEADER.test(code.slice(from, at).trimStart()) && !/\blambda\b[^:]*$/.test(code.slice(from, at))) {
      push(at, at + 1, true);
      const end = /^[^\S\n]*(\n|$)/.exec(code.slice(at + 1));
      // What follows on the same line belongs one level further in.
      if (!end) indent += 1; else { at += end[0].length; from = at + 1; fresh = true; }
    }
  }
  return found;
}

const splitTop = (text: string, separator: string): Array<{ text: string; at: number }> => {
  const parts: Array<{ text: string; at: number }> = [];
  let depth = 0, from = 0;
  for (let at = 0; at <= text.length; at += 1) {
    if ("([{".includes(text[at] ?? "x")) depth += 1; else if (")]}".includes(text[at] ?? "x")) depth -= 1;
    if (at === text.length || !depth && text[at] === separator) { parts.push({ text: text.slice(from, at), at: from }); from = at + 1; }
  }
  return parts;
};

interface Scope { kind: "cell" | "def" | "class"; indent: number; bound: Set<string>; shared: Set<string>; pending: Array<{ name: string; at: number }> }
export interface CellNames { imports: Array<Omit<CellImport, "line"> & { at: number }>; defines: Map<string, number>; changes: Map<string, number>; uses: Map<string, { at: number; later: boolean }>; star: boolean }

/**
 * Names a piece of Python creates and needs, by offset. Works on statements rather than a full parse. When it is unsure
 * whether a name is local it leaves the name out, so it misses connections sooner than it invents them.
 */
export function namesIn(source: string): CellNames {
  const code = readable(source), result: CellNames = { imports: [], defines: new Map(), changes: new Map(), uses: new Map(), star: false };
  const scopes: Scope[] = [{ kind: "cell", indent: -1, bound: new Set(), shared: new Set(), pending: [] }];
  const hidden = new Set<string>(), deferred: Array<{ name: string; at: number }> = [];
  const top = () => scopes.at(-1)!;
  const close = () => {
    const scope = scopes.pop()!, open = scope.pending.filter(item => !scope.bound.has(item.name));
    // The names of a class are not visible inside its methods.
    const outer = scopes.filter(item => item.kind === "def").at(-1);
    if (outer) outer.pending.push(...open); else deferred.push(...open);
  };
  const need = (name: string, at: number) => {
    const scope = top();
    if (scope.kind === "class") { if (scope.bound.has(name)) return; const outer = scopes.filter(item => item.kind !== "class").at(-1)!; if (outer.kind === "def") { outer.pending.push({ name, at }); return; } }
    else if (scope.kind === "def") { scope.pending.push({ name, at }); return; }
    if (!result.defines.has(name) && !result.uses.has(name)) result.uses.set(name, { at, later: false });
  };
  const bind = (name: string, at: number) => {
    const scope = top();
    if (scope.kind === "cell" || scope.shared.has(name)) { if (!result.defines.has(name)) result.defines.set(name, at); }
    else scope.bound.add(name);
  };
  const change = (name: string, at: number) => {
    need(name, at);
    if (top().kind === "cell" && !result.defines.has(name) && !result.changes.has(name)) result.changes.set(name, at);
  };
  const words = new RegExp(`(?<![\\p{L}\\p{N}_])(?<!(?<!\\.)\\.\\s*)${WORD}`, "gu");
  const read = (text: string, at: number, skip: Iterable<string> = []) => {
    const local = new Set(skip);
    for (const match of text.matchAll(/\blambda\b([^:]*):/g)) for (const part of splitTop(match[1], ",")) { const name = new RegExp(`^[\\s*]*(${WORD})`, "u").exec(part.text)?.[1]; if (name) local.add(name); }
    for (const match of text.matchAll(/\bfor\s+([^=:]+?)\s+in\b/g)) for (const [name] of match[1].matchAll(new RegExp(WORD, "gu"))) local.add(name);
    for (const match of text.matchAll(new RegExp(`(${WORD})\\s*:=`, "gu"))) { bind(match[1], at + match.index); local.add(match[1]); }
    for (const match of text.matchAll(words)) {
      const name = match[0], after = text.slice(match.index + name.length);
      if (KEYWORDS.has(name) || local.has(name) || /^\s*=(?!=)/.test(after)) continue;
      need(name, at + match.index);
    }
  };
  const target = (text: string, at: number): void => {
    for (const part of splitTop(text, ",")) {
      const start = part.text.length - part.text.replace(/^[\s*]+/, "").length, piece = part.text.slice(start).trimEnd(), place = at + part.at + start;
      if (new RegExp(`^${WORD}$`, "u").test(piece)) { if (!KEYWORDS.has(piece)) bind(piece, place); }
      else if (/^[([]/.test(piece)) target(piece.slice(1, -1), place + 1);
      else { const owner = new RegExp(`^${WORD}`, "u").exec(piece)?.[0]; if (owner && !KEYWORDS.has(owner) && /^\s*[.[]/.test(piece.slice(owner.length))) { read(piece.slice(owner.length), place + owner.length); change(owner, place); } else read(piece, place); }
    }
  };
  const define = (text: string, at: number, indent: number) => {
    const head = new RegExp(`^(?:async\\s+)?(def|class)\\s+(${WORD})`, "u").exec(text);
    if (!head) return;
    const from = text.indexOf("(", head[0].length), to = text.lastIndexOf(")"), inside = from >= 0 && to > from ? text.slice(from + 1, to) : "", params: string[] = [];
    if (head[1] === "class") read(inside, at + from + 1);
    else {
      for (const part of splitTop(inside, ",")) {
        const name = new RegExp(`^[\\s*]*(${WORD})`, "u").exec(part.text);
        if (!name) continue;
        params.push(name[1]);
        read(part.text.slice(name[0].length), at + from + 1 + part.at + name[0].length);
      }
      if (to >= 0) read(text.slice(to + 1), at + to + 1);
    }
    bind(head[2], at + head[0].length - head[2].length);
    scopes.push({ kind: head[1] as "def" | "class", indent, bound: new Set(params), shared: new Set(), pending: [] });
  };
  const assign = (text: string, at: number) => {
    const cuts: number[] = [];
    let depth = 0, grown = false;
    for (let index = 0; index < text.length; index += 1) {
      if ("([{".includes(text[index])) depth += 1; else if (")]}".includes(text[index])) depth -= 1;
      if (depth || text[index] !== "=") continue;
      if (text[index + 1] === "=") { index += 1; continue; }
      if (/[=!:]/.test(text[index - 1] ?? "") || /[<>]/.test(text[index - 1] ?? "") && text[index - 1] !== text[index - 2]) continue;
      if (/\blambda\b/.test(text.slice(cuts.at(-1) ?? 0, index))) break;
      if (/[-+*/%&|^@<>]/.test(text[index - 1] ?? "")) grown = true;
      cuts.push(index);
      if (grown) break;
    }
    if (!cuts.length) { const bare = new RegExp(`^(${WORD})\\s*:(?!=)`, "u").exec(text); read(bare ? text.slice(bare[0].length) : text, bare ? at + bare[0].length : at); return; }
    read(text.slice(cuts.at(-1)! + 1), at + cuts.at(-1)! + 1);
    if (grown) { const left = text.slice(0, cuts[0]).replace(/[-+*/%&|^@<>]+$/, ""); read(left, at); target(left, at); return; }
    cuts.forEach((cut, index) => {
      const from = index ? cuts[index - 1] + 1 : 0, left = text.slice(from, cut), typed = /^\s*[^\s:[(]+\s*:/.exec(left);
      if (typed) { read(left.slice(typed[0].length), at + from + typed[0].length); target(typed[0].slice(0, -1), at + from); } else target(left, at + from);
    });
  };
  const imported = (text: string, at: number) => {
    const from = /^from\s+(\.*\s*[\w.]*)\s+import\s+([\s\S]*)$/u.exec(text);
    for (const item of (from ? from[2] : text.replace(/^import\s+/, "")).replace(/[()\\]/g, " ").split(",")) {
      const [path, alias] = item.trim().split(/\s+as\s+/).map(part => part.trim());
      if (!path) continue;
      if (path === "*") { result.star = true; result.imports.push({ specifier: from![1].replace(/\s/g, ""), at }); continue; }
      const name = alias || (from ? path : path.split(".")[0]);
      bind(name, at);
      // An import inside a function gives its name to that function only.
      result.imports.push({ ...(top().kind === "cell" ? { name } : {}), specifier: from ? from[1].replace(/\s/g, "") : path, ...(from ? { names: [path] } : {}), at });
    }
  };
  for (const { text, at, indent } of statements(code)) {
    while (scopes.length > 1 && indent <= top().indent) close();
    if (/^(?:async\s+)?(?:def|class)\b/.test(text)) define(text, at, indent);
    else if (/^(?:import|from)\s/.test(text)) imported(text, at);
    else if (/^(?:global|nonlocal)\s/.test(text)) { const scope = top(); for (const name of text.replace(/^\w+\s+/, "").split(",")) if (text.startsWith("global")) scope.shared.add(name.trim()); }
    else if (/^(?:async\s+)?for\s/.test(text)) {
      const parts = /^((?:async\s+)?for\s+)([\s\S]*?)(\s+in\b)([\s\S]*)$/.exec(text);
      if (parts) { read(parts[4], at + parts[1].length + parts[2].length + parts[3].length); target(parts[2], at + parts[1].length); }
    } else if (/^(?:async\s+)?with\s|^except\b/.test(text)) {
      const names: string[] = [], place = new RegExp(`\\bas\\s+(?:\\(([^)]*)\\)|(${WORD}))`, "gu");
      for (const match of text.matchAll(place)) names.push(...(match[1] ?? match[2]).split(",").map(name => name.trim()).filter(Boolean));
      read(text.replace(place, found => " ".repeat(found.length)), at);
      // Python removes the name of an exception again.
      for (const name of names) if (text.startsWith("except")) hidden.add(name); else bind(name, at);
    } else if (/^case\s+[^\s=]/.test(text)) { for (const [name] of text.matchAll(new RegExp(WORD, "gu"))) hidden.add(name); }
    else if (HEADER.test(text)) read(text.replace(/^match\b/, "     "), at);
    else assign(text, at);
  }
  while (scopes.length > 1) close();
  for (const { name, at } of deferred) if (!result.defines.has(name) && !result.uses.has(name)) result.uses.set(name, { at, later: true });
  for (const name of hidden) { result.uses.delete(name); }
  return result;
}

const short = (text: string) => text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text;
/** Words of a comment or heading. Code that someone commented out is no title. */
const heading = (raw: string): string | undefined => {
  const text = raw.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<[^>]*>/g, "").replace(/[*`]|(?<!\w)_|_(?!\w)/g, "").replace(/\s+/g, " ").replace(/[\s#:.–-]+$/, "").trim();
  return /\p{L}{2}/u.test(text) && !/[=(){}\[\];]|^(?:import|from|print|def|class|return|if|for)\s/.test(text) ? short(text) : undefined;
};

/** Cells that hold code, in the order of the file. */
export function notebookCells(content: string): NotebookCell[] {
  const book = openBook(content), cells: NotebookCell[] = [], keys = new Set<string>();
  if (!book) return cells;
  let above: Line[] = [];
  book.cells.forEach((raw, index) => {
    const lines = book.lines[index];
    if (raw.cell_type === "markdown") above = lines;
    if (raw.cell_type !== "code" || !lines.some(line => line.code.trim())) return;
    const language = otherLanguage(lines), code = language ? "" : lines.map(line => pythonLine(line.code)).join("\n"), names = namesIn(code);
    const starts = [0]; for (let at = code.indexOf("\n"); at >= 0; at = code.indexOf("\n", at + 1)) starts.push(at + 1);
    const place = (at: number) => { let row = starts.length - 1; while (starts[row] > at) row -= 1; return lines[row]?.at ?? 1; };
    const placed = <T>(map: Map<string, T>, read: (value: T) => number) => new Map([...map].map(([name, value]) => [name, place(read(value))]));
    const first = lines.findIndex(line => line.code.trim() && !/^\s*%/.test(line.code)), comments: Line[] = [];
    for (let row = first; row >= 0 && row < lines.length && /^\s*#/.test(lines[row].code); row += 1) comments.push(lines[row]);
    const said = comments.map(line => line.code.replace(/^\s*#+\s*(?:%%|@title)?\s*|\s*\{[^}]*\}\s*$/g, "")).find(Boolean), headings = above.filter(line => /^\s*#{1,6}\s/.test(line.code)), prose = above.filter(line => line.code.trim() && !/^\s*(?:#|[-*+>|]\s|\d+[.)]|```|<|!\[|\$\$)/.test(line.code));
    const purpose = [comments, prose].flatMap(block => { const text = block.length ? purposeSentence(block.map(line => line.code.replace(/^\s*#+\s?/, "")).join("\n")) : undefined; return text && !/[=(){}]/.test(text) ? [{ text, line: block[0].at ?? 1 }] : []; })[0];
    const title = (said && heading(said)) ?? (headings.length ? heading(headings.at(-1)!.code.replace(/^\s*#+\s*/, "")) : undefined);
    const fingerprint = digest(codeOnly(lines.map(line => line.code).join("\n"), STYLE));
    const own = typeof raw.id === "string" && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : `code-${fingerprint}`;
    let key = own; for (let copy = 2; keys.has(key); copy += 1) key = `${own}.${copy}`;
    keys.add(key); above = [];
    cells.push({
      key, number: cells.length + 1, ...(lines.find(line => line.code.trim())!.at ? { line: lines.find(line => line.code.trim())!.at } : {}), ...(title ? { title } : {}), ...(purpose ? { documentation: purpose } : {}), fingerprint,
      imports: names.imports.map(({ at, ...item }) => ({ ...item, line: place(at) })), defines: placed(names.defines, at => at), changes: placed(names.changes, at => at),
      uses: new Map([...names.uses].map(([name, { at, later }]) => [name, { line: place(at), later }])),
      ...(language ? { language } : {}), opaque: names.star || Boolean(language && !/^(?:bash|sh|cmd|script|system|sx|html|HTML|javascript|js|latex|markdown|svg|SVG|writefile|perl|ruby)$/.test(language)) || lines.some(line => /^\s*%(?:run|store|load|load_ext|pylab|reload_ext|sql)\b/.test(line.code)) || /\b(?:exec|globals|get_ipython)\s*\(/.test(code)
    });
  });
  return cells;
}
