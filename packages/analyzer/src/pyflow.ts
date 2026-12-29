// Which Python definition uses which other one. Reads Python's own tokens and scopes; nothing is executed.
import { digest } from "./facts.js";
import type { Binding, Definition, Flow } from "./uses.js";

interface Token { kind: "name" | "number" | "string" | "op" | "newline" | "indent" | "dedent"; text: string; line: number }
const NAME = /[\p{ID_Start}_][\p{ID_Continue}]*/uy, NUMBER = /(?:0[xXoObB][\da-fA-F_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?[jJ]?)/y;
const OPERATOR = /\*\*=|\/\/=|>>=|<<=|\.\.\.|:=|->|[=!<>+\-*/%&|^@]=|\*\*|\/\/|<<|>>|[^\s\w]/uy, PREFIX = /^(?:[rRbBuUfFtT]{1,2})$/;
const at = (rule: RegExp, content: string, index: number): string | undefined => { rule.lastIndex = index; return rule.exec(content)?.[0]; };

/** Python's tokens, with the expressions inside f-strings as tokens of their own. Undefined when brackets or quotes do not close. */
export function pythonTokens(content: string): Token[] | undefined {
  const tokens: Token[] = [], indents = [0];
  let index = content.charCodeAt(0) === 0xfeff ? 1 : 0, line = 1, depth = 0, fresh = true, broken = false;
  const push = (kind: Token["kind"], text: string) => { tokens.push({ kind, text, line }); };
  const string = (prefix: string): void => {
    const quote = content.startsWith(content[index].repeat(3), index) ? content[index].repeat(3) : content[index], raw = /r/i.test(prefix), filled = /[ft]/i.test(prefix);
    let start = index;
    index += quote.length;
    const text = (end: number) => { const piece = content.slice(start, end); push("string", start === index ? "" : piece); };
    const literal = (inFormat: boolean): void => {
      for (;;) {
        if (index >= content.length) { broken = true; return; }
        const char = content[index];
        if (!inFormat && content.startsWith(quote, index)) return;
        if (char === "\\" && !(raw && filled && /[{}]/.test(content[index + 1] ?? ""))) { if (!raw && filled && content.startsWith("N{", index + 1)) { const end = content.indexOf("}", index); index = end < 0 ? content.length : end + 1; continue; } if (content[index + 1] === "\n") line += 1; index += 2; continue; }
        if (char === "\n") { if (quote.length === 1 && !inFormat) { broken = true; return; } line += 1; index += 1; continue; }
        if (filled && char === "{" && content[index + 1] === "{" && !inFormat) { index += 2; continue; }
        if (inFormat && char === "}") return;
        if (filled && char === "{") {
          text(index); index += 1; push("op", "(");
          const closed = expression();
          if (tokens.at(-1)?.text === "=" && tokens.at(-1)?.kind === "op") tokens.pop();
          push("op", ")");
          if (!closed) { broken = true; return; }
          if (content[index] === "!") index += 2;
          while (content[index] === " ") index += 1;
          if (content[index] === ":") { index += 1; start = index; literal(true); if (broken) return; }
          if (content[index] !== "}") { broken = true; return; }
          index += 1; start = index; continue;
        }
        index += 1;
      }
    };
    literal(false);
    if (broken) return;
    index += quote.length; text(index);
  };
  /** Up to the `}`, `!r` or `:` that ends an expression in an f-string. */
  const expression = (): boolean => {
    let inner = 0;
    while (index < content.length && !broken) {
      const char = content[index];
      if (inner === 0 && (char === "}" || char === ":" && content[index + 1] !== "=" || char === ":" || char === "!" && content[index + 1] !== "=")) return true;
      if (/[([{]/.test(char)) inner += 1; else if (/[)\]}]/.test(char)) inner -= 1;
      one();
    }
    return false;
  };
  const one = (): void => {
    const char = content[index];
    if (char === "\n") { line += 1; index += 1; return; }
    if (/\s/.test(char)) { index += 1; return; }
    if (char === "\\") { index += 1; if (content[index] === "\r") index += 1; if (content[index] === "\n") { line += 1; index += 1; } return; }
    if (char === "#") { const end = content.indexOf("\n", index); index = end < 0 ? content.length : end; return; }
    if (char === '"' || char === "'") { string(""); return; }
    const name = at(NAME, content, index);
    if (name) { index += name.length; if (PREFIX.test(name) && /["']/.test(content[index] ?? "")) string(name); else push("name", name.normalize("NFKC")); return; }
    if (/\d/.test(char) || char === "." && /\d/.test(content[index + 1] ?? "")) { const number = at(NUMBER, content, index)!; index += number.length; push("number", number); return; }
    const operator = at(OPERATOR, content, index) ?? char;
    index += operator.length; push("op", operator);
  };
  while (index < content.length && !broken) {
    if (fresh && depth === 0) {
      let column = 0;
      for (; /[ \t\f\r]/.test(content[index] ?? ""); index += 1) column = content[index] === "\t" ? column + 8 - column % 8 : content[index] === "\f" ? 0 : column + 1;
      if (index >= content.length) break;
      if (content[index] === "\n") { index += 1; line += 1; continue; }
      if (content[index] === "#") { one(); continue; }
      if (column > indents.at(-1)!) { indents.push(column); push("indent", ""); }
      while (column < indents.at(-1)!) { indents.pop(); push("dedent", ""); }
      if (column !== indents.at(-1)) return undefined;
      fresh = false;
    }
    const char = content[index];
    if (char === "\n" && depth === 0) { push("newline", ""); line += 1; index += 1; fresh = true; continue; }
    if (/[([{]/.test(char)) depth += 1; else if (/[)\]}]/.test(char)) { depth -= 1; if (depth < 0) return undefined; }
    one();
  }
  if (broken || depth !== 0) return undefined;
  if (tokens.length && tokens.at(-1)!.kind !== "newline") push("newline", "");
  while (indents.pop()) push("dedent", "");
  return tokens;
}

/** One statement. `body` holds the statements of its block, and `head` everything before the colon that opens it. */
interface Statement { head: Token[]; body?: Statement[]; from: number; to: number }
const BLOCK = new Set("if elif else for while try except finally with def class async match case".split(" "));
const KEYWORDS = new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "));
const OPEN = new Set(["(", "[", "{"]), CLOSE = new Set([")", "]", "}"]);
const isOp = (token: Token | undefined, text: string) => token?.kind === "op" && token.text === text;
const isWord = (token: Token | undefined, text: string) => token?.kind === "name" && token.text === text;

/** Where one of these stands outside every bracket, or -1. */
function outside(tokens: Token[], from: number, wanted: (token: Token, index: number) => boolean): number {
  let depth = 0;
  for (let index = from; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (depth === 0 && wanted(token, index)) return index;
    if (token.kind === "op") { if (OPEN.has(token.text)) depth += 1; else if (CLOSE.has(token.text)) depth -= 1; }
  }
  return -1;
}
/** The colon that opens a block. The colon of a lambda is not one. */
function opener(tokens: Token[]): number {
  let lambdas = 0;
  return outside(tokens, 0, token => { if (isWord(token, "lambda")) lambdas += 1; else if (isOp(token, ":")) { if (!lambdas) return true; lambdas -= 1; } return false; });
}
function split(tokens: Token[], separator: string): Token[][] {
  const parts: Token[][] = [];
  for (let from = 0; from <= tokens.length;) { const end = outside(tokens, from, token => isOp(token, separator)); parts.push(tokens.slice(from, end < 0 ? undefined : end)); if (end < 0) break; from = end + 1; }
  return parts.filter(part => part.length);
}
function statements(tokens: Token[], start: number): { list: Statement[]; next: number } {
  const list: Statement[] = [];
  let index = start;
  while (index < tokens.length && tokens[index].kind !== "dedent") {
    if (tokens[index].kind === "newline" || tokens[index].kind === "indent") { index += 1; continue; }
    const from = index;
    while (tokens[index].kind !== "newline") index += 1;
    const words = tokens.slice(from, index), indented = tokens[index + 1]?.kind === "indent";
    index += 1;
    const colon = words[0].kind === "name" && BLOCK.has(words[0].text) && (indented || !["match", "case"].includes(words[0].text)) ? opener(words) : -1;
    if (colon < 0) { for (const head of split(words, ";")) list.push({ head, from, to: index }); continue; }
    const same = split(words.slice(colon + 1), ";").map(head => ({ head, from, to: index }));
    let body: Statement[] = same;
    if (!same.length && indented) { const inner = statements(tokens, index + 1); body = inner.list; index = inner.next + 1; }
    list.push({ head: words.slice(0, colon), body, from, to: index });
  }
  return { list, next: index };
}

const COMPARES = new Set(["=", "+=", "-=", "*=", "/=", "//=", "%=", "**=", ">>=", "<<=", "&=", "|=", "^=", "@="]);
/** Names that a target binds. `a.b` and `a[0]` change something that exists, so they bind nothing. */
function bound(tokens: Token[], into: Set<string>): void {
  for (const part of split(tokens, ",")) {
    const inner = isOp(part[0], "*") ? part.slice(1) : part;
    if (inner.length === 1 && inner[0].kind === "name") into.add(inner[0].text);
    else if (inner.length > 1 && (isOp(inner[0], "(") || isOp(inner[0], "[")) && outside(inner, 1, token => CLOSE.has(token.text) && token.kind === "op") === inner.length - 1) bound(inner.slice(1, -1), into);
  }
}
type Shape = { type: "def" | "class"; name: string; at: number } | { type: "import"; items: Array<{ here: string; binding: Omit<Binding, "line">; dotted?: string }>; stars: string[] } | { type: "decorator" | "global" } | { type: "assign"; names: Set<string>; alters?: string } | { type: "other"; names: Set<string> };
function shapeOf({ head, body }: Statement): Shape {
  const first = isWord(head[0], "async") ? 1 : 0, word = head[first]?.kind === "name" ? head[first].text : "";
  if (body && (word === "def" || word === "class") && head[first + 1]) return { type: word, name: head[first + 1].text, at: first + 1 };
  if (isOp(head[0], "@")) return { type: "decorator" };
  if (word === "global" || word === "nonlocal") return { type: "global" };
  if (word === "import") return { type: "import", stars: [], items: split(head.slice(1), ",").map(part => {
    const as = part.findIndex(token => isWord(token, "as")), dotted = part.slice(0, as < 0 ? undefined : as).map(token => token.text).join(""), top = dotted.split(".")[0];
    return as > 0 && part[as + 1] ? { here: part[as + 1].text, binding: { specifier: dotted, name: "*" } } : { here: top, binding: { specifier: top, name: "*" }, dotted };
  }) };
  if (word === "from") {
    const middle = head.findIndex((token, index) => index > 0 && isWord(token, "import"));
    if (middle > 0) {
      const specifier = head.slice(1, middle).map(token => token.text).join(""), list = head.slice(middle + 1).filter(token => !isOp(token, "(") && !isOp(token, ")"));
      if (isOp(list[0], "*")) return { type: "import", items: [], stars: [specifier] };
      return { type: "import", stars: [], items: split(list, ",").map(part => ({ here: part.at(-1)!.text, binding: { specifier, name: part[0].text } })) };
    }
  }
  const names = new Set<string>();
  if (word === "for") { const end = outside(head, first + 1, token => isWord(token, "in")); if (end > 0) bound(head.slice(first + 1, end), names); }
  else if (word === "with" || word === "except") head.forEach((token, index) => {
    if (!isWord(token, "as")) return;
    let end = index + 1, depth = 0;
    for (; end < head.length; end += 1) { const { kind, text } = head[end]; if (kind !== "op") { if (kind === "name" && depth === 0 && end > index + 1) break; continue; } if (OPEN.has(text)) depth += 1; else if (CLOSE.has(text)) { if (!depth) break; depth -= 1; } else if (text === "," && !depth) break; }
    bound(head.slice(index + 1, end), names);
  });
  else if (body && word === "case") head.forEach((token, index) => {
    const next = head[index + 1], before = head[index - 1];
    if (index > 0 && token.kind === "name" && !KEYWORDS.has(token.text) && token.text !== "_" && !isOp(before, ".") && !isOp(next, ".") && !isOp(next, "(") && !isOp(next, "=")) names.add(token.text);
  });
  else if (word === "type" && head[1]?.kind === "name" && head.length > 3) return { type: "assign", names: new Set([head[1].text]) };
  else if (!body && !KEYWORDS.has(word)) {
    const parts: number[] = [];
    let lambdas = 0;
    outside(head, 0, (token, index) => { if (isWord(token, "lambda")) lambdas += 1; if (!lambdas && token.kind === "op" && COMPARES.has(token.text)) parts.push(index); return false; });
    const colon = outside(head, 0, token => isOp(token, ":") || isWord(token, "lambda")), typed = colon > 0 && isOp(head[colon], ":") && (!parts.length || colon < parts[0]);
    if (typed) bound(head.slice(0, colon), names);
    else if (parts.length && isOp(head[parts[0]], "=")) { let from = 0; for (const end of parts) { bound(head.slice(from, end), names); from = end + 1; } }
    if (names.size) return { type: "assign", names };
    // `limit += 1`, `routes.append(…)` and `options["a"] = 1` change what a name is.
    if (head[0]?.kind === "name" && (parts.length || isOp(head[1], "."))) return { type: "assign", names, alters: head[0].text };
  }
  return { type: "other", names };
}

/** What a name means in a scope: an ordinary local, or something a local import brought in. */
type Scope = Map<string, string | null>;
const MAX_DEFINITIONS = 2000, MAX_CHAIN = 4;

export function readPythonFlow(content: string): Flow | undefined {
  const tokens = pythonTokens(content);
  if (!tokens) return undefined;
  const flow: Flow = { definitions: [], bindings: Object.create(null) as Flow["bindings"], exports: Object.create(null) as Flow["exports"], stars: [], modules: true };
  const known = new Set<string>(), dotted = new Set<string>(), shapes = new WeakMap<Statement, Shape>();
  const shape = (item: Statement) => { let found = shapes.get(item); if (!found) shapes.set(item, found = shapeOf(item)); return found; };
  type Piece = { name: string; items: Statement[]; whole: boolean; owner?: string; also?: string[] };
  const pieces: Piece[] = [], loading: Array<{ item: Statement; headOnly: boolean }> = [], altered = new Set<string>();
  const importAll = (found: Extract<Shape, { type: "import" }>, line: number, put: (here: string, binding: Binding) => void) => { for (const { here, binding, dotted: path } of found.items) { if (path) dotted.add(path); put(here, { ...binding, line }); } };

  const collect = (list: Statement[], owner?: string, members?: string[]): Statement[] => {
    let decorators: Statement[] = [];
    const rest: Statement[] = [];
    for (const item of list) {
      const found = shape(item);
      if (found.type === "decorator") { decorators.push(item); continue; }
      if (found.type === "def" || found.type === "class" && !owner) {
        const name = owner ? `${owner}.${found.name}` : found.name;
        if (members && !members.includes(name)) members.push(name);
        if (!owner) known.add(name);
        if (found.type === "class") {
          const own: string[] = [], left = collect(item.body!, name, own);
          pieces.push({ name, items: [...decorators, item, ...left], whole: false, also: own });
        } else pieces.push({ name, items: [...decorators, item], whole: true, ...(owner ? { owner } : {}) });
        decorators = []; continue;
      }
      rest.push(...decorators); decorators = [];
      // Blocks such as `if TYPE_CHECKING:` and `try:` do not open a scope of their own.
      if (item.body && found.type === "other") { rest.push({ ...item, body: undefined }); shapes.set(rest.at(-1)!, found); if (!owner) for (const name of found.names) known.add(name); rest.push(...collect(item.body, owner, members)); continue; }
      rest.push(item);
    }
    return [...rest, ...decorators];
  };
  const top = collect(statements(tokens, 0).list);
  for (const item of top) {
    const found = shape(item), line = item.head[0].line;
    if (found.type === "import") {
      importAll(found, line, (here, binding) => { flow.bindings[here] ??= binding; if (binding.name !== flow.bindings[here].name || binding.specifier !== flow.bindings[here].specifier) flow.bindings[`${here} or ${binding.specifier} ${binding.name}`] = binding; });
      flow.stars.push(...found.stars.map(specifier => ({ specifier, line })));
    } else if (found.type === "assign" && found.names.size) for (const name of found.names) { known.add(name); pieces.push({ name, items: [item], whole: true }); }
    else { if (found.type === "assign" && found.alters) altered.add(found.alters); loading.push({ item, headOnly: true }); }
  }
  // A name that is imported in one place and defined in another, as after `except ImportError`, stands for both.
  const doubles = new Map<string, string[]>();
  for (const key of Object.keys(flow.bindings)) {
    const here = key.split(" ")[0];
    if (here !== key) doubles.set(here, [...doubles.get(here) ?? [], key]);
    else if (known.has(here)) { const other = `${here} or import`; flow.bindings[other] = flow.bindings[here]; doubles.set(here, [...doubles.get(here) ?? [], other]); }
    if (here === key) flow.exports[here] = known.has(here) ? here : flow.bindings[here];
  }

  if (doubles.size) flow.others = Object.fromEntries([...doubles].map(([name, keys]) => [name, keys.map(key => flow.bindings[key])]));

  const usesIn = (piece: Piece): string[] => {
    const found = new Set<string>();
    const owner = piece.owner;
    const mean = (name: string, scopes: Scope[]): string | undefined => {
      for (let index = scopes.length - 1; index >= 0; index -= 1) if (scopes[index].has(name)) return scopes[index].get(name) ?? undefined;
      return known.has(name) || name in flow.bindings ? name : undefined;
    };
    const hidden = (name: string, scopes: Scope[]) => scopes.some(scope => scope.has(name));
    const read = (list: Token[], scopes: Scope[], self?: string): void => {
      // Comprehensions and lambdas hide names in a part of the expression.
      const local: Array<{ from: number; to: number; names: Set<string>; except?: [number, number] }> = [], opened: number[] = [];
      list.forEach((token, index) => {
        if (token.kind === "op" && OPEN.has(token.text)) opened.push(index); else if (token.kind === "op" && CLOSE.has(token.text)) opened.pop();
        else if (isWord(token, "for") && opened.length) {
          const from = opened.at(-1)!, inside = outside(list, index + 1, item => isWord(item, "in")), names = new Set<string>();
          let to = outside(list, from + 1, item => item.kind === "op" && CLOSE.has(item.text)); if (to < 0) to = list.length;
          if (inside < 0) return;
          bound(list.slice(index + 1, inside), names);
          // The first thing that is walked through is worked out before the names exist.
          const end = outside(list, inside + 1, item => isWord(item, "for") || isWord(item, "if") || isWord(item, "async") || item.kind === "op" && CLOSE.has(item.text)), first = !local.some(item => item.from === from);
          local.push({ from, to, names, ...(first ? { except: [inside + 1, end < 0 ? to : end] as [number, number] } : {}) });
        } else if (isWord(token, "lambda")) {
          const colon = outside(list, index + 1, item => isOp(item, ":")), names = new Set<string>();
          if (colon < 0) return;
          for (const part of split(list.slice(index + 1, colon), ",")) { const name = part.find(item => item.kind === "name"); if (name) names.add(name.text); }
          const end = outside(list, colon + 1, item => item.kind === "op" && (item.text === "," || CLOSE.has(item.text) || item.text === ":" ));
          local.push({ from: colon, to: end < 0 ? list.length : end, names });
        }
      });
      let depth = 0;
      for (let index = 0; index < list.length; index += 1) {
        const token = list[index];
        if (token.kind === "op") { if (OPEN.has(token.text)) depth += 1; else if (CLOSE.has(token.text)) depth -= 1; continue; }
        if (token.kind !== "name" || KEYWORDS.has(token.text) || isOp(list[index - 1], ".")) continue;
        // `f(name=…)` names a parameter of `f`.
        if (depth > 0 && isOp(list[index + 1], "=")) continue;
        if (local.some(item => index > item.from && index < item.to && item.names.has(token.text) && !(item.except && index >= item.except[0] && index < item.except[1]))) continue;
        const chain: string[] = [];
        for (let next = index + 1; isOp(list[next], ".") && list[next + 1]?.kind === "name"; next += 2) chain.push(list[next + 1].text);
        if (self === token.text && owner && chain.length) { found.add(`${owner}.${chain[0]}`); continue; }
        const key = mean(token.text, scopes);
        if (key === undefined) {
          // Only a name that nothing here explains can come from `from x import *`.
          if (!hidden(token.text, scopes) && !token.text.startsWith("_")) for (const star of flow.stars) { const from = `${token.text} from ${star.specifier}`; flow.bindings[from] = { ...star, name: token.text, maybe: true }; found.add(from); }
          continue;
        }
        const binding = known.has(key) ? undefined : flow.bindings[key];
        for (const other of key === token.text ? doubles.get(key) ?? [] : []) {
          const { name } = flow.bindings[other], rest = chain.slice(0, MAX_CHAIN).join("."), long = rest ? `${other}.${rest}` : other;
          if (rest) flow.bindings[long] = { ...flow.bindings[other], name: name === "*" ? rest : `${name}.${rest}` };
          found.add(long);
        }
        if (!binding || !chain.length) { found.add(key); continue; }
        // `import a.b` makes `a.b.c` the `c` of the module `a.b`.
        let base = binding, names = chain;
        if (binding.name === "*" && !binding.specifier.includes(".")) for (let length = chain.length; length > 0; length -= 1) { const path = [binding.specifier, ...chain.slice(0, length)].join("."); if (dotted.has(path)) { base = { ...binding, specifier: path }; names = chain.slice(length); break; } }
        const rest = names.slice(0, MAX_CHAIN).join("."), long = `${key}.${chain.slice(0, MAX_CHAIN + 1).join(".")}`;
        flow.bindings[long] = { ...base, name: !rest ? base.name : base.name === "*" ? rest : `${base.name}.${rest}` };
        found.add(long);
      }
    };
    const localNames = (list: Statement[], scope: Scope): void => {
      const free = new Set<string>();
      const put = (name: string) => { if (!scope.has(name)) scope.set(name, null); };
      const walk = (items: Statement[]) => { for (const item of items) {
        const seen = shape(item);
        if (seen.type === "global") item.head.slice(1).forEach(token => { if (token.kind === "name") free.add(token.text); });
        else if (seen.type === "def" || seen.type === "class") put(seen.name);
        else if (seen.type === "import") importAll(seen, item.head[0].line, (here, binding) => { const key = `import ${binding.specifier} ${binding.name}`; flow.bindings[key] = binding; scope.set(here, key); });
        else if ("names" in seen) seen.names.forEach(put);
        item.head.forEach((token, index) => { if (isOp(item.head[index + 1], ":=") && token.kind === "name") put(token.text); });
        if (item.body && seen.type !== "def" && seen.type !== "class") walk(item.body);
      } };
      walk(list);
      for (const name of free) scope.delete(name);
    };
    const run = (item: Statement, scopes: Scope[], self?: string, headOnly = false): void => {
      const seen = shape(item);
      if (seen.type === "import" || seen.type === "global") return;
      if (seen.type === "def") {
        const open = outside(item.head, seen.at + 1, token => isOp(token, "(")), names = item.head.slice(open + 1), scope: Scope = new Map();
        const end = outside(names, 0, token => isOp(token, ")")), given = split(names.slice(0, end), ","), generic = item.head.slice(seen.at + 1, open);
        const typed: Scope = new Map(split(generic.slice(1, -1), ",").flatMap(part => { const name = part.find(token => token.kind === "name"); return name ? [[name.text, null] as const] : []; }));
        const around = typed.size ? [...scopes, typed] : scopes;
        read(generic, around);
        let first: string | undefined;
        for (const part of given) {
          const spot = part.findIndex(token => token.kind === "name");
          if (spot < 0) continue;
          if (first === undefined && spot === 0) first = part[0].text;
          scope.set(part[spot].text, null); read(part.slice(spot + 1), around);
        }
        read(names.slice(end + 1), around);
        localNames(item.body!, scope);
        const next = piece.whole && owner && scopes.length === 1 && item === piece.items.at(-1) ? first : self !== undefined && !scope.has(self) ? self : undefined;
        item.body!.forEach(inner => run(inner, [...around.filter(entry => !classes.has(entry)), scope], next));
        return;
      }
      if (seen.type === "class") {
        const generic = isOp(item.head[seen.at + 1], "[") ? outside(item.head, seen.at + 2, token => isOp(token, "]")) : seen.at;
        const typed: Scope = new Map(split(item.head.slice(seen.at + 2, Math.max(seen.at + 2, generic)), ",").flatMap(part => { const name = part.find(token => token.kind === "name"); return name ? [[name.text, null] as const] : []; }));
        read(item.head.slice(seen.at + 1), [...scopes, typed]);
        if (headOnly) return;
        const scope: Scope = new Map(); classes.add(scope); localNames(item.body!, scope);
        item.body!.forEach(inner => run(inner, [...scopes, typed, scope], self));
        return;
      }
      if (seen.type === "assign" && seen.names.size) {
        // `limit: int = 5` and `a = b = c`: what is bound here is not a use.
        if (isWord(item.head[0], "type") && item.head[1]?.kind === "name") { read(item.head.slice(2), scopes, self); return; }
        const colon = outside(item.head, 0, token => isOp(token, ":") || isOp(token, "="));
        if (isOp(item.head[colon], ":")) { read(item.head.slice(colon), scopes, self); return; }
        const parts = split(item.head, "=");
        parts.forEach((part, index) => { const names = new Set<string>(); if (index < parts.length - 1) bound(part, names); if (!names.size) read(part, scopes, self); });
      } else read(item.head, scopes, self);
      if (!headOnly) item.body?.forEach(inner => run(inner, scopes, self));
    };
    const classes = new Set<Scope>();
    if (piece.owner || piece.also) {
      const scope: Scope = new Map(); classes.add(scope);
      if (piece.also) {
        const spot = piece.items.findIndex(item => shape(item).type === "class");
        piece.items.slice(0, spot).forEach(item => run(item, []));
        run(piece.items[spot], [], undefined, true);
        localNames(shape(piece.items[spot]).type === "class" ? piece.items[spot].body! : [], scope);
        piece.items.slice(spot + 1).forEach(item => run(item, [scope]));
      } else piece.items.forEach(item => run(item, [scope]));
    } else piece.items.forEach(item => run(item, [], undefined, !piece.whole));
    return [...found, ...(piece.also ?? [])];
  };

  const textOf = (item: Statement) => tokens.slice(item.from, item.to).map(token => token.kind === "indent" || token.kind === "dedent" || token.kind === "newline" ? token.kind : token.text).join(" ");
  const members = new Set(pieces.filter(piece => piece.owner).map(piece => piece.name)), merged = new Map<string, Definition & { prints: string[] }>();
  for (const piece of pieces.slice(0, MAX_DEFINITIONS)) {
    const uses = [...usesIn(piece), ...(piece.owner ? [] : doubles.get(piece.name) ?? []), ...(altered.has(piece.name) ? [""] : [])].filter(use => use !== piece.name && (use === "" || known.has(use) || members.has(use) || use in flow.bindings));
    const print = piece.items.map(textOf).join("\n"), before = merged.get(piece.name);
    if (before) { before.uses.push(...uses); before.prints.push(print); } else merged.set(piece.name, { name: piece.name, line: (piece.items.find(item => shape(item).type !== "decorator") ?? piece.items[0]).head[0].line, fingerprint: "", uses, prints: [print] });
  }
  for (const { prints, ...item } of merged.values()) flow.definitions.push({ ...item, fingerprint: digest(prints.join("\n")), uses: [...new Set(item.uses)] });
  // Names that a loop or a `with` at the top binds exist, although no statement defines them alone.
  for (const name of known) if (!merged.has(name)) flow.definitions.push({ name, line: 1, fingerprint: digest(name), uses: [""] });
  const quiet = (item: Statement) => item.head.length === 1 && item.head[0].kind === "string";
  const live = loading.filter(({ item }) => !quiet(item));
  if (live.length) flow.definitions.push({ name: "", line: live[0].item.head[0].line, fingerprint: digest(live.map(({ item }) => item.head.map(token => token.text).join(" ")).join("\n")), uses: usesIn({ name: "", items: live.map(({ item }) => item), whole: false }).filter(use => known.has(use) || use in flow.bindings) });
  return flow;
}
