// Compares two versions of one file piece by piece: which value, condition or step is different. Nothing is executed.
import { redact, type CodeByPath, type CodeChange, type CodeChangeKind } from "@revim/core";
import ts from "typescript";
import { weakerChecks } from "./checks.js";
import { codeOnly, digest, type LanguageAdapter, type Masking, type SourceFacts, type SourceInput } from "./facts.js";
import { languageSet, type LanguageSet } from "./languages.js";
import type { UseGraph } from "./uses.js";

/** Many are collected so that the weightiest can be kept. */
const MAX_FOUND = 400, MAX_CHANGES = 40, MAX_USERS_LISTED = 12, MAX_TEXT = 160, MAX_ALIGN = 250_000;
const DEFAULT_SET = languageSet();
type Piece = Omit<CodeChange, "read" | "users" | "moreUsers">;

const SECRET_NAME = /pass(?:word|wd|phrase)?$|secret|token|credential|api[-_]?key|private[-_]?key|access[-_]?key|signing[-_]?key|encryption[-_]?key/i;
/** A long run of letters and digits without words is more likely a key than text. */
const secretText = (text: string) => redact(text).count > 0 || /^[\w+/=-]{24,}$/.test(text) && /\d/.test(text) && /[a-z]/i.test(text);
const lastWord = (name: string | undefined) => name?.split(".").at(-1) ?? "";
const flatten = (text: string) => text.replace(/\s+/g, " ").trim();
const cut = (text: string) => { const flat = flatten(text); return flat.length > MAX_TEXT ? `${flat.slice(0, MAX_TEXT - 1)}…` : flat; };
/** Two texts, each short enough to read, around the place where they differ. */
function focus(before: string, after: string): [string, string] {
  if (before.length <= MAX_TEXT && after.length <= MAX_TEXT) return [before, after];
  const around = 40, shortest = Math.min(before.length, after.length);
  let start = 0, end = 0;
  while (start < shortest && before[start] === after[start]) start += 1;
  while (end < shortest - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  const from = Math.max(0, start - around), part = (text: string) => { const to = Math.min(text.length, text.length - end + around, from + MAX_TEXT); return `${from ? "…" : ""}${text.slice(from, to)}${to < text.length ? "…" : ""}`; };
  return [part(before), part(after)];
}

const round = (value: number) => Number(value.toPrecision(3)).toString();
function span(milliseconds: number): string {
  const units: Array<[number, string]> = [[86_400_000 * 2, "day"], [3_600_000, "hour"], [60_000, "minute"], [1000, "second"]];
  for (const [size, name] of units) { const one = name === "day" ? 86_400_000 : size; if (milliseconds >= size) { const count = round(milliseconds / one); return `${count} ${name}${count === "1" ? "" : "s"}`; } }
  return `${round(milliseconds)} milliseconds`;
}
/** What two numbers say by themselves. A unit is only read from the end of the name. */
function numberNote(name: string | undefined, before: number, after: number, shown: boolean): string | undefined {
  const notes: string[] = [];
  if (!shown) notes.push(`${before}, now ${after}`);
  if (before > 0 && after > 0) notes.push(after > before ? `${round(after / before)} times as much` : `${round(after / before * 100)}% of what it was`);
  const last = lastWord(name), unit = /(?:_ms|Ms|_millis|Millis|Milliseconds|_MS|_MILLISECONDS|_milliseconds)$/.test(last) ? 1 : /(?:_seconds|Seconds|_secs?|Secs?|_SECONDS|_SECS?|^seconds)$/.test(last) ? 1000 : /(?:Minutes|_minutes|_MINUTES|^minutes)$/.test(last) ? 60_000 : 0;
  if (unit && before > 0 && after > 0) notes.push(`${span(before * unit)}, now ${span(after * unit)}, going by the name`);
  return notes.length ? notes.join(". ") : undefined;
}

// ---- JavaScript and TypeScript, by their syntax tree --------------------------------------------
class Tree {
  readonly source: ts.SourceFile;
  private readonly keys = new WeakMap<ts.Node, string>();
  private readonly lists = new WeakMap<ts.Node, ts.Node[]>();
  private readonly printer = ts.createPrinter({ removeComments: true });
  constructor(file: string, readonly content: string) {
    const kind = /\.jsx$/.test(file) ? ts.ScriptKind.JSX : /\.tsx$/.test(file) ? ts.ScriptKind.TSX : /\.[cm]?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
    this.source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, kind);
  }
  get broken(): boolean { return ((this.source as ts.SourceFile & { parseDiagnostics?: readonly unknown[] }).parseDiagnostics ?? []).length > 0; }
  children(node: ts.Node): ts.Node[] {
    let list = this.lists.get(node);
    if (!list) { list = []; const add = (child: ts.Node) => { if (child.kind !== ts.SyntaxKind.EmptyStatement && child.kind !== ts.SyntaxKind.EndOfFileToken) list!.push(plain(child)); }; ts.forEachChild(node, add); this.lists.set(node, list); }
    return list;
  }
  /** Equal for code that differs only in comments, spacing, quotes or brackets. */
  key(node: ts.Node): string {
    let key = this.keys.get(node);
    if (key === undefined) {
      const extra = ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node) || ts.isTypeOperatorNode(node) ? node.operator : ts.isVariableDeclarationList(node) ? node.flags & ts.NodeFlags.BlockScoped : ts.isHeritageClause(node) ? node.token : ts.isMetaProperty(node) ? node.keywordToken : "";
      const text = ts.isStringLiteralLike(node) ? `"${node.text}` : ts.isJsxText(node) ? node.text.replace(/\s+/g, " ") : ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isLiteralExpression(node) || node.kind >= ts.SyntaxKind.TemplateHead && node.kind <= ts.SyntaxKind.TemplateTail ? (node as ts.LiteralLikeNode).text : "";
      key = `${ts.isStringLiteralLike(node) ? "s" : node.kind}:${extra}:${text}(${this.children(node).map(child => this.key(child)).join(",")})`;
      if (key.length > 120) key = digest(key);
      this.keys.set(node, key);
    }
    return key;
  }
  /** Source text for a reader, without comments and without anything that looks secret. */
  show(node: ts.Node): string {
    const hidden: string[] = [];
    const look = (item: ts.Node): void => { if (ts.isStringLiteralLike(item) && item.text && (secretText(item.text) || SECRET_NAME.test(ownName(item) ?? ""))) hidden.push(item.getText(this.source)); if (item.kind >= ts.SyntaxKind.TemplateHead && item.kind <= ts.SyntaxKind.TemplateTail) hidden.push(...(item as ts.LiteralLikeNode).text.split(/[^\w+/=-]+/).filter(secretText)); ts.forEachChild(item, look); };
    look(node);
    let text = this.printer.printNode(ts.EmitHint.Unspecified, node, this.source);
    for (const item of hidden) text = text.split(item).join('"[hidden]"');
    return flatten(redact(text).text);
  }
  line(node: ts.Node): number { return this.source.getLineAndCharacterOfPosition(node.getStart(this.source)).line + 1; }
}
const bare = (node: ts.Node): ts.Node => { while (ts.isParenthesizedExpression(node) || ts.isParenthesizedTypeNode(node)) node = ts.isParenthesizedExpression(node) ? node.expression : node.type; return node; };
/** The same without brackets, without braces around a single step, and without a block that only returns. */
function plain(node: ts.Node): ts.Node {
  if (ts.isBlock(node) && node.statements.length === 1) {
    const [only] = node.statements, { parent } = node;
    if (ts.isArrowFunction(parent)) return ts.isReturnStatement(only) && only.expression ? bare(only.expression) : node;
    const declares = ts.isVariableStatement(only) || ts.isDeclarationStatement(only);
    if (!declares && (ts.isIfStatement(parent) || ts.isIterationStatement(parent, false))) return plain(only);
  }
  return bare(node);
}
/** Pieces that mean the same wherever they stand among the others. */
const isOrderFree = (node: ts.Node): boolean => (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.body !== undefined || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isImportDeclaration(node) || ts.isPropertySignature(node);
const propertyName = (name: ts.Node | undefined): string | undefined => name && (ts.isIdentifier(name) || ts.isPrivateIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) ? name.text : undefined;
/** The name right in front of a value: `password` in `password: "x"`, `password = "x"` and `a.password === "x"`. */
function ownName(node: ts.Node): string | undefined {
  let { parent } = node;
  while (parent && (ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent) || ts.isBinaryExpression(parent) && parent.right !== node && ts.isStringLiteralLike(node) || ts.isTemplateExpression(parent) || ts.isConditionalExpression(parent))) parent = parent.parent;
  if (!parent) return undefined;
  if (ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent) || ts.isParameter(parent) || ts.isBindingElement(parent) || ts.isEnumMember(parent) || ts.isJsxAttribute(parent)) return propertyName(parent.name);
  if (ts.isBinaryExpression(parent)) return ts.isPropertyAccessExpression(parent.left) ? parent.left.name.text : propertyName(parent.left);
  if (ts.isCallExpression(parent)) return ts.isPropertyAccessExpression(parent.expression) ? parent.expression.name.text : propertyName(parent.expression);
  return undefined;
}

/** A number that can be worked out from the text alone, such as `60 * 60`. */
function numberOf(node: ts.Node): number | undefined {
  node = bare(node);
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) { const value = numberOf(node.operand); return value === undefined ? undefined : -value; }
  if (!ts.isBinaryExpression(node)) return undefined;
  const left = numberOf(node.left), right = numberOf(node.right);
  if (left === undefined || right === undefined) return undefined;
  switch (node.operatorToken.kind) {
    case ts.SyntaxKind.AsteriskToken: return left * right;
    case ts.SyntaxKind.PlusToken: return left + right;
    case ts.SyntaxKind.MinusToken: return left - right;
    case ts.SyntaxKind.SlashToken: return right ? left / right : undefined;
    case ts.SyntaxKind.AsteriskAsteriskToken: { const value = left ** right; return Number.isFinite(value) ? value : undefined; }
    default: return undefined;
  }
}
const isValue = (node: ts.Node): boolean => ts.isStringLiteralLike(node) || ts.isNumericLiteral(node) || ts.isBigIntLiteral(node) || ts.isRegularExpressionLiteral(node) || node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword || node.kind === ts.SyntaxKind.NullKeyword || numberOf(node) !== undefined;
const isLogic = (node: ts.Node): node is ts.BinaryExpression => ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || node.operatorToken.kind === ts.SyntaxKind.BarBarToken);
const isTest = (node: ts.Node): boolean => isLogic(node) || ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken || ts.isBinaryExpression(node) && (node.operatorToken.kind >= ts.SyntaxKind.LessThanToken && node.operatorToken.kind <= ts.SyntaxKind.ExclamationEqualsEqualsToken || node.operatorToken.kind === ts.SyntaxKind.InKeyword || node.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword);
/** The question an `if`, a loop or `? :` asks. */
const isAsked = (node: ts.Node): boolean => { let { parent } = node, child = node; while (parent && ts.isParenthesizedExpression(parent)) { child = parent; parent = parent.parent; } return Boolean(parent) && ((ts.isIfStatement(parent) || ts.isWhileStatement(parent) || ts.isDoStatement(parent)) && parent.expression === child || (ts.isForStatement(parent) || ts.isConditionalExpression(parent)) && parent.condition === child); };
const terms = (node: ts.Node, operator: ts.SyntaxKind): ts.Node[] => { node = bare(node); return ts.isBinaryExpression(node) && node.operatorToken.kind === operator ? [...terms(node.left, operator), ...terms(node.right, operator)] : [node]; };

/** Pairs the items of two lists. Equal ones first; what is left between them is paired in order when it is the same kind of thing. */
function align<T>(left: T[], right: T[], equal: (a: T, b: T) => boolean, alike: (a: T, b: T) => boolean): Array<[T | undefined, T | undefined]> | undefined {
  let start = 0, end = 0;
  while (start < left.length && start < right.length && equal(left[start], right[start])) start += 1;
  while (end < left.length - start && end < right.length - start && equal(left[left.length - 1 - end], right[right.length - 1 - end])) end += 1;
  const a = left.slice(start, left.length - end), b = right.slice(start, right.length - end);
  if (a.length * b.length > MAX_ALIGN) return a.length === b.length ? a.map((item, at) => [item, b[at]]) : undefined;
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) lengths[i][j] = equal(a[i], b[j]) ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
  const pairs: Array<[T | undefined, T | undefined]> = [];
  let gone: T[] = [], come: T[] = [];
  const flush = () => {
    for (const item of gone) { const at = come.findIndex(other => alike(item, other)); if (at < 0) pairs.push([item, undefined]); else { for (const extra of come.splice(0, at)) pairs.push([undefined, extra]); pairs.push([item, come.shift()]); } }
    for (const item of come) pairs.push([undefined, item]);
    gone = []; come = [];
  };
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && equal(a[i], b[j])) { flush(); i += 1; j += 1; }
    else if (j >= b.length || i < a.length && lengths[i + 1][j] >= lengths[i][j + 1]) { gone.push(a[i]); i += 1; }
    else { come.push(b[j]); j += 1; }
  }
  flush();
  return pairs;
}

interface Place { in?: string; name?: string }
function compareTrees(old: Tree, now: Tree): Piece[] {
  const found: Piece[] = [];
  const add = (kind: CodeChangeKind, place: Place, before: ts.Node | undefined, after: ts.Node | undefined, note?: string) => {
    const at = (after ?? before)!, tree = after ? now : old;
    const secret = kind === "value" && [before, after].some(node => node && ts.isStringLiteralLike(node) && secretText(node.text)) || kind === "value" && SECRET_NAME.test(lastWord(place.name)) && [before, after].some(node => node && !["null", "true", "false"].includes(node.getText()));
    const [was, is] = before && after ? focus(old.show(before), now.show(after)) : [before && cut(old.show(before)), after && cut(now.show(after))];
    found.push({ kind, ...(place.in ? { in: place.in } : {}), ...(place.name ? { name: place.name } : {}), ...(secret ? { secret: true } : { ...(was === undefined ? {} : { before: was }), ...(is === undefined ? {} : { after: is }), ...(note ? { note } : {}) }), line: tree.line(at) });
  };
  const conditionNote = (a: ts.Node, b: ts.Node): string | undefined => {
    const opposite = (one: ts.Node, other: ts.Node, first: Tree, second: Tree) => ts.isPrefixUnaryExpression(one) && one.operator === ts.SyntaxKind.ExclamationToken && first.key(bare(one.operand)) === second.key(other);
    if (opposite(a, b, old, now) || opposite(b, a, now, old)) return "The opposite of before";
    const and = ts.SyntaxKind.AmpersandAmpersandToken, or = ts.SyntaxKind.BarBarToken, keys = (tree: Tree, items: ts.Node[]) => items.map(item => tree.key(item));
    const same = (one: string[], other: string[]) => one.length === other.length && one.every((item, at) => item === other[at]);
    if (isLogic(a) && isLogic(b) && a.operatorToken.kind !== b.operatorToken.kind && same(keys(old, terms(a, a.operatorToken.kind)), keys(now, terms(b, b.operatorToken.kind)))) return a.operatorToken.kind === and ? "Needed all of these, now needs any one" : "Needed any one of these, now needs all";
    for (const [operator, more, less] of [[and, "Now also needs", "No longer needs"], [or, "Now also accepts", "No longer accepts"]] as const) {
      const had = terms(a, operator), has = terms(b, operator);
      if (had.length === 1 && has.length === 1) continue;
      const hadKeys = new Set(keys(old, had)), hasKeys = new Set(keys(now, has)), plus = has.filter(item => !hadKeys.has(now.key(item))), minus = had.filter(item => !hasKeys.has(old.key(item)));
      if (plus.length && minus.length || !plus.length && !minus.length || plus.length === has.length || minus.length === had.length) continue;
      return plus.length ? cut(`${more} ${plus.map(item => now.show(item)).join(", ")}`) : cut(`${less} ${minus.map(item => old.show(item)).join(", ")}`);
    }
    return undefined;
  };
  /** Where a node puts what is inside it. */
  const placeOf = (node: ts.Node, place: Place): Place => {
    const nested = (name: string | undefined): Place => name === undefined ? place : { ...place, name: place.name ? `${place.name}.${name}` : name };
    if (ts.isClassLike(node)) return { in: node.name?.text ?? place.in ?? "default" };
    if (ts.isFunctionDeclaration(node)) return { in: place.in ? `${place.in}.${node.name?.text ?? "default"}` : node.name?.text ?? "default" };
    if (ts.isMethodDeclaration(node) || ts.isAccessor(node) || ts.isConstructorDeclaration(node)) { const name = ts.isConstructorDeclaration(node) ? "constructor" : propertyName(node.name), base = place.name ? `${place.in ? `${place.in}.` : ""}${place.name}` : place.in; return { in: [base, name].filter(Boolean).join(".") }; }
    if (ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node)) { const name = propertyName(node.name); return node.initializer && ts.isFunctionLike(node.initializer) && name ? { in: [place.in, name].filter(Boolean).join(".") } : { ...place, ...(name ? { name } : {}) }; }
    if (ts.isParameter(node) || ts.isPropertySignature(node) || ts.isEnumMember(node)) return nested(propertyName(node.name));
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node)) return { ...place, name: node.name.text };
    if (ts.isPropertyAssignment(node) || ts.isBindingElement(node) || ts.isJsxAttribute(node)) return nested(propertyName(node.name));
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) return { ...place, name: cut(old.show(node.left)) };
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) { const name = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : propertyName(node.expression); return name && !(place.name && !place.name.endsWith("(…)")) ? { ...place, name: `${name}(…)` } : place; }
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return place.in || !place.name ? { in: place.in } : { in: place.name };
    if (ts.isStatement(node) && !ts.isExpressionStatement(node) && !ts.isVariableStatement(node)) return { in: place.in };
    return place;
  };
  const isStep = (node: ts.Node) => ts.isStatement(node) || ts.isClassElement(node) || ts.isObjectLiteralElement(node) || ts.isTypeElement(node) || ts.isEnumMember(node) || ts.isCaseOrDefaultClause(node) || ts.isJsxChild(node) || ts.isJsxAttribute(node);
  const stepName = (node: ts.Node): string | undefined => { const name = "name" in node ? propertyName(node.name as ts.Node) : undefined; return name ?? (ts.isVariableStatement(node) ? propertyName(node.declarationList.declarations[0]?.name) : undefined); };
  const one = (kind: "added" | "removed", place: Place, node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isJsxText(node) && !node.text.trim()) return;
    const name = stepName(node), named = name && !ts.isVariableStatement(node) || name && !place.in ? { ...place, name: place.in ? `${place.in}.${name}` : name } : place;
    // A whole function is too long to read here, and its name says which one it is.
    const value = ts.isVariableStatement(node) ? node.declarationList.declarations[0]?.initializer : ts.isPropertyDeclaration(node) ? node.initializer : undefined;
    if (named.name && (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isMethodDeclaration(node) || value && ts.isFunctionLike(value))) { found.push({ kind, name: named.name, line: (kind === "added" ? now : old).line(node) }); return; }
    if (kind === "added") add(kind, place, undefined, node); else add(kind, place, node, undefined);
    const last = found[found.length - 1];
    if (name && SECRET_NAME.test(name)) { delete last.before; delete last.after; last.secret = true; last.name = name; }
  };

  const compare = (a: ts.Node, b: ts.Node, place: Place): void => {
    if (found.length >= MAX_FOUND || old.key(a) === now.key(b) || ts.isImportDeclaration(a) && ts.isImportDeclaration(b)) return;
    if (isValue(a) && isValue(b)) {
      const before = numberOf(a), after = numberOf(b);
      add("value", place, a, b, before !== undefined && after !== undefined && before !== after ? numberNote(place.name, before, after, ts.isNumericLiteral(a) && ts.isNumericLiteral(b) || ts.isPrefixUnaryExpression(a) || ts.isPrefixUnaryExpression(b)) : undefined);
      return;
    }
    if (isTest(a) && isTest(b) || isAsked(a) && isAsked(b) || isTest(a) && isExpression(b) && isAsked(a) === isAsked(b) || isTest(b) && isExpression(a) && isAsked(a) === isAsked(b)) { add("condition", place.name?.endsWith("(…)") ? { in: place.in } : place, a, b, conditionNote(a, b)); return; }
    if (ts.isTypeNode(a) && ts.isTypeNode(b) && ts.isUnionTypeNode(a) !== ts.isUnionTypeNode(b)) {
      const [had, has] = [a, b].map(node => ts.isUnionTypeNode(node) ? node.types.map(bare) : [node]), hadKeys = new Set(had.map(item => old.key(item))), hasKeys = new Set(has.map(item => now.key(item)));
      const less = had.filter(item => !hasKeys.has(old.key(item))), more = has.filter(item => !hadKeys.has(now.key(item)));
      // `string` that becomes `string | null` reads best as a whole; a list of names by what came or went.
      if (less.length + more.length > 0 && !(less.length && more.length) && [...had, ...has].every(item => ts.isLiteralTypeNode(item) && ts.isStringLiteral(item.literal))) { for (const item of less) add("removed", place, item, undefined); for (const item of more) add("added", place, undefined, item); return; }
      add("type", place, a, b); return;
    }
    if (ts.isTypeNode(a) && ts.isTypeNode(b) && !(ts.isUnionTypeNode(a) && ts.isUnionTypeNode(b) && Math.max(a.types.length, b.types.length) > 1 && a.types.length !== b.types.length || ts.isTypeLiteralNode(a) && ts.isTypeLiteralNode(b))) { add("type", place, a, b); return; }
    if (a.kind !== b.kind) { add(isExpression(a) && isExpression(b) ? "formula" : isStep(a) || isStep(b) ? "removed" : "type", place, a, b); const last = found[found.length - 1]; if (last.kind === "removed") last.kind = "formula"; return; }
    if (ts.isBinaryExpression(a) && ts.isBinaryExpression(b) && a.operatorToken.kind !== b.operatorToken.kind) { add("formula", place, a, b); return; }
    if (ts.isTemplateExpression(a) && ts.isTemplateExpression(b)) {
      const texts = (node: ts.TemplateExpression) => [node.head, ...node.templateSpans.map(span => span.literal)].map(item => item.text).join("\0");
      if (texts(a) !== texts(b)) { add("value", place, a, b); return; }
    }
    const own = old.children(a), other = now.children(b);
    if (!own.length || !other.length) { add(ts.isJsxText(a) ? "value" : "formula", place, a, b); return; }
    const inner = placeOf(a, place), before = found.length;
    const pairs = align(own, other, (x, y) => old.key(x) === now.key(y), (x, y) => {
      if (x.kind !== y.kind) return isExpression(x) && isExpression(y) && !isStep(x) && !isStep(y) || ts.isTypeNode(x) && ts.isTypeNode(y);
      const names = [stepName(x), stepName(y)];
      return !isStep(x) || names[0] === names[1] && (!ts.isExpressionStatement(x) || !ts.isExpressionStatement(y) || headOf(x.expression) === headOf(y.expression));
    });
    if (!pairs) { found.push({ kind: "formula", ...place, note: "Too much is different to list", line: now.line(b) }); return; }
    // The parts are the same, so the difference is in the piece itself: `a++` and `a--`, or `let` and `const`.
    if (pairs.every(([x, y]) => x && y && old.key(x) === now.key(y))) { add("formula", place, a, b); return; }
    const gone = pairs.filter(([x, y]) => x && !y).map(([x]) => x!), come = pairs.filter(([x, y]) => y && !x).map(([, y]) => y!);
    const comeKeys = new Set(come.map(item => now.key(item)));
    const moved = new Set(gone.map(item => old.key(item)).filter(key => comeKeys.has(key)));
    const shifted = come.find(item => moved.has(now.key(item)) && !isOrderFree(item));
    if (shifted) found.push({ kind: "order", ...(inner.in ? { in: inner.in } : {}), line: now.line(shifted) });
    for (const [x, y] of pairs) {
      if (found.length >= MAX_FOUND) return;
      if (x && y) { compare(x, y, inner); continue; }
      const item = (x ?? y)!;
      if (moved.has((x ? old : now).key(item))) continue;
      // One of several values or types: the item says more than the whole list.
      if (ts.isArrayLiteralExpression(a) || ts.isUnionTypeNode(a)) add(x ? "removed" : "added", inner, x, y);
      else if (isStep(item)) one(x ? "removed" : "added", inner, item);
      else {
        // A missing argument, type or branch is best read in the whole it belongs to.
        found.length = before;
        const whole = ts.isTypeNode(item) && !isExpression(a) ? "type" : "formula";
        if (whole === "formula" && isStep(a) && !ts.isExpressionStatement(a) && a.getText().length + b.getText().length > 600) { found.push({ kind: whole, ...inner, note: "Its shape is different", line: now.line(b) }); return; }
        add(whole, isStep(a) ? inner : place, a, b); return;
      }
    }
  };
  compare(old.source, now.source, {});
  return found;
}
const isExpression = (node: ts.Node): boolean => ts.isExpression(node) && !ts.isTypeNode(node);
const headOf = (node: ts.Expression): string => ts.isCallExpression(node) || ts.isAwaitExpression(node) ? headOf(node.expression as ts.Expression) : ts.isPropertyAccessExpression(node) ? `${headOf(node.expression)}.${node.name.text}` : ts.isIdentifier(node) ? node.text : ts.isBinaryExpression(node) ? headOf(node.left) : String(node.kind);

// ---- Every other language, line by line ---------------------------------------------------------
const TOKEN = /#[\da-fA-F]{3,8}\b|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?|[\p{L}_$][\p{L}\p{N}_$]*|===|!==|==|!=|<=|>=|&&|\|\||[^\s]/gu;
const COMPARISON = /^(?:==|!=|===|!==|<|>|<=|>=|&&|\|\||and|or|not|!|is|in|unless|if)$/;
const LITERAL = /^(?:["'`\d]|#[\da-f]{3,8}$|true$|false$|null$|nil$|none$)/i;
function compareText(before: string, after: string, style: Masking, symbols: SourceFacts["symbols"]): Piece[] {
  // Every comment keeps its line breaks, so that line numbers stay right.
  const lines = (content: string) => content.split("\n").flatMap((line, at) => { const text = codeOnly(line, { ...style, block: undefined }).trim(); return text ? [{ text, key: text.replace(/\s+/g, " "), line: at + 1, top: /^\S/.test(line) }] : []; });
  const old = lines(dropBlocks(before, style)), now = lines(dropBlocks(after, style)), found: Piece[] = [];
  const words = (text: string) => text.match(TOKEN) ?? [];
  const likeness = (a: string, b: string) => { const one = words(a), other = new Set(words(b)); return one.filter(item => other.has(item)).length / Math.max(one.length, other.size, 1); };
  const pairs = align(old, now, (a, b) => a.key === b.key, (a, b) => likeness(a.text, b.text) >= 0.5);
  if (!pairs) return [{ kind: "formula", note: "Too much is different to list", line: 1 }];
  const starts = symbols.map(item => item.line);
  const inside = (line: number, top: boolean) => { if (top) return undefined; let at = -1; for (let index = 0; index < starts.length; index += 1) if (starts[index] <= line && (at < 0 || starts[index] > starts[at])) at = index; return at < 0 ? undefined : symbols[at].name; };
  for (const [a, b] of pairs) {
    if (found.length >= MAX_FOUND) break;
    const at = (b ?? a)!, where = b ? inside(b.line, b.top) : undefined, place = where ? { in: where } : {};
    const hide = (text: string) => { const name = nameBefore(text); return SECRET_NAME.test(name ?? "") || words(text).some(word => /^["'`]/.test(word) && secretText(word.slice(1, -1))) || redact(text).count > 0; };
    const secret = [a, b].some(item => item && hide(item.text));
    if (!a || !b) { found.push({ kind: a ? "removed" : "added", ...place, ...(secret ? { secret: true } : a ? { before: cut(a.text) } : { after: cut(b!.text) }), line: at.line }); continue; }
    const one = words(a.text), other = words(b.text), different = one.length === other.length ? one.flatMap((word, index) => word === other[index] ? [] : [index]) : [];
    const [index] = different, name = nameBefore(b.text);
    if (different.length === 1 && LITERAL.test(one[index]) && LITERAL.test(other[index])) {
      const numbers = [one[index], other[index]].map(word => /^\d/.test(word) ? Number(word.replace(/_/g, "")) : NaN), note = numbers.every(Number.isFinite) ? numberNote(name, numbers[0], numbers[1], true) : undefined;
      found.push({ kind: "value", ...place, ...(name ? { name } : {}), ...(secret ? { secret: true } : { before: cut(one[index]), after: cut(other[index]), ...(note ? { note } : {}) }), line: b.line });
    } else {
      const asks = /^(?:\}?\s*(?:else\s+)?(?:if|elif|elsif|while|unless|guard|when|switch|until))\b\s*/, condition = asks.test(a.text) && asks.test(b.text) || different.length > 0 && different.every(item => COMPARISON.test(one[item]) && COMPARISON.test(other[item]));
      const clean = (text: string) => cut(condition ? text.replace(asks, "").replace(/\s*(?:[:{]|then|do)$/, "").replace(/^\((.*)\)$/, "$1") : text);
      found.push({ kind: condition ? "condition" : "formula", ...place, ...(secret ? { secret: true } : { before: clean(a.text), after: clean(b.text) }), line: b.line });
    }
  }
  return found;
}
const nameBefore = (text: string): string | undefined => /(?:^|[\s({,.@$])["']?((?:--)?[\p{L}_][\p{L}\p{N}_-]*)["']?\s*(?::[^=]{0,40})?(?:=(?!=)|:=|:|=>)\s*\S/u.exec(text)?.[1];
/** Block comments as blank space, with text in quotes left alone. */
function dropBlocks(content: string, style: Masking): string {
  if (!style.block) return content;
  const [open, close] = style.block;
  let result = "", at = 0;
  while (at < content.length) {
    if (content.startsWith(open, at)) { const end = content.indexOf(close, at + open.length), stop = end < 0 ? content.length : end + close.length; result += content.slice(at, stop).replace(/[^\n]/g, " "); at = stop; continue; }
    const line = style.line.find(token => content.startsWith(token, at));
    if (line) { const end = content.indexOf("\n", at), stop = end < 0 ? content.length : end; result += content.slice(at, stop); at = stop; continue; }
    const quote = style.quotes.find(token => content[at] === token);
    if (quote) { let end = at + 1; while (end < content.length && content[end] !== quote && (quote === "`" || content[end] !== "\n")) end += content[end] === "\\" ? 2 : 1; result += content.slice(at, end + 1); at = end + 1; continue; }
    result += content[at]; at += 1;
  }
  return result;
}

/** What is different between two versions of a file. Empty when Revim cannot tell: broken code, or a language without a reader. */
export function codeChanges(file: string, before: string, after: string, uses?: UseGraph, languages: LanguageSet = DEFAULT_SET): CodeChange[] {
  if (before === after) return [];
  const language = languages.of(file, after);
  if (!language) return [];
  const script = language.id === "typescript" || language.pack?.readAs?.id === "typescript";
  if (script) {
    const read = (content: string) => new Tree(language.id === "typescript" ? file : `${file}.ts`, language.pack?.extract ? language.pack.extract(content) : content), old = read(before), now = read(after);
    if (old.broken || now.broken) return [];
    return weightiest(compareTrees(old, now)).map(change => {
      // The longest name that is a definition of the file: `Shop.open`, then `Shop`.
      const names = [change.in, change.in?.split(".").slice(0, 2).join("."), change.in?.split(".")[0], change.in ? undefined : change.name?.split(".")[0]].filter((name): name is string => Boolean(name));
      const users = change.kind === "added" && !change.in ? [] : names.map(name => uses?.usersOf(file, name) ?? []).find(list => list.length) ?? [];
      return { ...change, read: "parser", ...(users.length ? { users: users.slice(0, MAX_USERS_LISTED), ...(users.length > MAX_USERS_LISTED ? { moreUsers: users.length - MAX_USERS_LISTED } : {}) } : {}) };
    });
  }
  const style = language.style ?? DEFAULT_STYLE[language.id];
  if (!style) return [];
  // The map already names what a style sheet or a build file contains, so only a changed value adds something.
  const format = language.pack?.type === "format", found = compareText(before, after, style, format ? [] : symbolsOf(language, file, after));
  return weightiest(format ? found.filter(change => change.kind === "value" && change.name) : found).map(change => ({ ...change, read: "text" }));
}
/** Small changes to a rule or a value often matter more than many new lines, so they come first. */
const WEIGHT: CodeChangeKind[] = ["condition", "value", "removed", "formula", "type", "added", "order"];
const weightiest = (changes: Piece[]): Piece[] => [...changes].sort((a, b) => WEIGHT.indexOf(a.kind) - WEIGHT.indexOf(b.kind) || a.line - b.line).slice(0, MAX_CHANGES);
const DEFAULT_STYLE: Record<string, Masking> = { sql: { line: ["--"], block: ["/*", "*/"], quotes: ["'", '"'] } };
const symbolsOf = (language: LanguageAdapter, file: string, content: string) => language.inspect(file, content).symbols;

function weakerIn(file: string, before: string, after: string, languages: LanguageSet = DEFAULT_SET): string[] {
  if (!/assert|expect|require|\btest|\bit\b/i.test(before)) return [];
  const language = languages.of(file, after), style = language?.style ?? DEFAULT_STYLE[language?.id ?? ""];
  return language?.id === "typescript" ? weakerChecks(before, after) : style && language?.pack?.type !== "format" ? weakerChecks(before, after, style) : [];
}
/** Differences in every file that is in both versions. `renames` leads from the earlier path to the later one. */
export function sourceChanges(before: SourceInput[], after: SourceInput[], fingerprintOf: (file: string) => string | undefined, options: { uses?: UseGraph; renames?: Map<string, string>; languages?: LanguageSet } = {}): CodeByPath {
  const origin = new Map([...options.renames ?? []].map(([from, to]) => [to.replace(/^file:/, ""), from.replace(/^file:/, "")]));
  const old = new Map(before.map(file => [file.path, file.content])), result: CodeByPath = Object.create(null) as CodeByPath;
  for (const { path, content } of after) {
    const earlier = old.get(path) ?? old.get(origin.get(path) ?? ""), fingerprint = fingerprintOf(path);
    if (earlier === undefined || earlier === content || fingerprint === undefined) continue;
    const changes = codeChanges(path, earlier, content, options.uses, options.languages), weaker = weakerIn(path, earlier, content, options.languages);
    if (changes.length || weaker.length) result[path] = { fingerprint, changes, ...(weaker.length ? { weaker } : {}) };
  }
  return result;
}
