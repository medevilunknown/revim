// Compares two versions of one file piece by piece: which value, condition or step is different. Nothing is executed.
import { NOT_COMPARED, redact, type CodeByPath, type CodeChange, type CodeChangeKind, type CodeSignal } from "@revim/core";
import { createHash } from "node:crypto";
import ts from "typescript";
import { countChecks, movedChecks, weakerChecks } from "./checks.js";
import { codeOnly, digest, unlessTooDeep, type LanguageAdapter, type Masking, type SourceFacts, type SourceInput } from "./facts.js";
import { isFormat, languageSet, type LanguageSet } from "./languages.js";
import { MAX_ALIGN, MAX_CHANGES, MAX_FOUND, MAX_OUTLETS_LISTED, MAX_STEPS, MAX_USERS_LISTED, SECRET_NAME, align, cut, flatten, focus, lastWord, numberNote, secretText, type Piece } from "./pieces.js";
import { signalsOf, type SignalInput } from "./signals.js";
import { compareSettings, isSettingsFile, readsAsSettings } from "./settings.js";
import type { UseGraph } from "./uses.js";

const DEFAULT_SET = languageSet();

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
    if (!list) { list = []; const add = (child: ts.Node) => { if (!(ts.isJsxExpression(child) && !child.expression) && child.kind !== ts.SyntaxKind.EmptyStatement && child.kind !== ts.SyntaxKind.EndOfFileToken) list!.push(plain(child)); }; ts.forEachChild(node, add); this.lists.set(node, list); }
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
    }, (x, y) => { const subject = subjectOf(old, x); return subject !== undefined && subject === subjectOf(now, y); });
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
/** What a step such as `assert.equal(fee(), 5)` or `expect(fee()).toBe(5)` is about, whichever method it calls. */
function subjectOf(tree: Tree, step: ts.Node): string | undefined {
  const call = ts.isExpressionStatement(step) ? ts.isAwaitExpression(step.expression) ? step.expression.expression : step.expression : undefined;
  if (!call || !ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression)) return undefined;
  let target: ts.Node = call.expression.expression;
  // `expect(x).not` and `expect(x).resolves` are about `x` too.
  while (ts.isPropertyAccessExpression(target)) target = target.expression;
  const about = ts.isCallExpression(target) ? target.arguments[0] : call.arguments[0];
  return about && `${tree.key(target)} ${tree.key(about)}`;
}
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
const nameBefore = (text: string): string | undefined => /\b(?:fun|def)\s+(?:<[^>]*>\s*)?(?:[\p{L}\p{N}_.<>?]+\.)?([\p{L}_][\p{L}\p{N}_]*)\s*\([^=]*\)\s*(?::[^=]+)?=(?!=)/u.exec(text)?.[1] ?? /(?:^|[\s({,.@$])["']?((?:--)?[\p{L}_][\p{L}\p{N}_-]*)["']?\s*(?::[^=]{0,40})?(?:=(?!=)|:=|:|=>)\s*\S/u.exec(text)?.[1];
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
function usersOfChange(file: string, change: Piece, uses: UseGraph | undefined): Pick<CodeChange, "users" | "moreUsers" | "outlets" | "moreOutlets"> {
  if (!uses || change.kind === "added" && !change.in) return {};
  // The longest name that is a definition of the file: `Shop.open`, then `Shop`.
  const names = [change.in && change.name && `${change.in}.${change.name}`, change.in, change.in?.split(".").slice(0, 2).join("."), change.in?.split(".")[0], change.in ? undefined : change.name?.split(".")[0]].filter((name): name is string => Boolean(name));
  const all = names.map(name => uses.usersOf(file, name)).find(list => list.length) ?? [], typed = uses.typed(file), idOf = (path: string, symbol: string) => `${path}\0${symbol}`;
  // A class contains its parts, which is no use of them. Its name says nothing beside theirs.
  const around = new Set([...names.map(name => ({ path: file, symbol: name })), ...all].flatMap(({ path, symbol }) => { const at = symbol.lastIndexOf("."); return at > 0 ? [idOf(path, symbol.slice(0, at))] : []; }));
  const users = typed ? all.filter(user => !around.has(idOf(user.path, user.symbol))) : all;
  return { ...(users.length ? { users: users.slice(0, MAX_USERS_LISTED), ...(users.length > MAX_USERS_LISTED ? { moreUsers: users.length - MAX_USERS_LISTED } : {}) } : {}), ...outletsOfNames(file, names, uses) };
}
/** The first name that the file defines counts. Only where types are not known, the class around it stands for it as well. */
function outletsOfNames(file: string, names: string[], uses: UseGraph): Pick<CodeChange, "outlets" | "moreOutlets"> {
  const defined = new Set(uses.definedIn(file)), known = names.filter(name => defined.has(name));
  const { outlets, more } = (uses.typed(file) ? known.slice(0, 1) : known).map(name => uses.outletsOf(file, name, MAX_OUTLETS_LISTED)).find(found => found.outlets.length) ?? { outlets: [], more: 0 };
  return outlets.length ? { outlets: outlets.map(outlet => ({ ...outlet, through: outlet.through.slice(-MAX_STEPS) })), ...(more ? { moreOutlets: more } : {}) } : {};
}
/** A check that was taken out is known by the name of the function around it. Two of that name in one file mean that Revim does not know which. */
function outletsOfSignal(file: string, signal: CodeSignal, uses: UseGraph | undefined): CodeSignal {
  if (!uses || !signal.in) return signal;
  const names = uses.definedIn(file).filter(name => name === signal.in || name.endsWith(`.${signal.in}`));
  return names.length === 1 ? { ...signal, ...outletsOfNames(file, names, uses) } : signal;
}
export function codeChanges(file: string, before: string, after: string, uses?: UseGraph, languages: LanguageSet = DEFAULT_SET): CodeChange[] {
  return unlessTooDeep(() => compareCode(file, before, after, uses, languages), () => [{ kind: "formula", note: NOT_COMPARED, line: 1, read: "text" }]);
}
function compareCode(file: string, before: string, after: string, uses: UseGraph | undefined, languages: LanguageSet): CodeChange[] {
  if (before === after) return [];
  const language = languages.of(file, after);
  if (readsAsSettings(file) && (language ? isFormat(language) : isSettingsFile(file))) {
    const found = compareSettings(file, before, after) ?? (/\.json$/i.test(file) ? [] : compareText(before, after, YAML, []));
    return weightiest(found).map(change => ({ ...change, read: "text" }));
  }
  if (!language) return [];
  const script = language.id === "typescript" || language.pack?.readAs?.id === "typescript";
  if (script) {
    const read = (content: string) => new Tree(language.id === "typescript" ? file : `${file}.ts`, language.pack?.extract ? language.pack.extract(content) : content), old = read(before), now = read(after);
    if (old.broken || now.broken) return [];
    return weightiest(compareTrees(old, now)).map(change => ({ ...change, read: "parser", ...usersOfChange(file, change, uses) }));
  }
  const style = language.style ?? DEFAULT_STYLE[language.id];
  if (!style) return [];
  // The map already names what a style sheet or a build file contains, so only a changed value adds something.
  const format = language.pack?.type === "format", found = compareText(before, after, style, format ? [] : symbolsOf(language, file, after));
  return weightiest(format ? found.filter(change => change.kind === "value" && change.name) : found).map(change => ({ ...change, read: "text", ...usersOfChange(file, change, uses) }));
}
/** Small changes to a rule or a value often matter more than many new lines, so they come first. */
const WEIGHT: CodeChangeKind[] = ["condition", "value", "removed", "formula", "type", "added", "order"];
const weightiest = (changes: Piece[]): Piece[] => [...changes].sort((a, b) => WEIGHT.indexOf(a.kind) - WEIGHT.indexOf(b.kind) || a.line - b.line).slice(0, MAX_CHANGES);
const YAML: Masking = { line: ["#"], quotes: ["'", '"'] };
const SCRIPT: Masking = { line: ["//"], block: ["/*", "*/"], quotes: ["'", '"', "`"] };
const DEFAULT_STYLE: Record<string, Masking> = { sql: { line: ["--"], block: ["/*", "*/"], quotes: ["'", '"'] } };
/** Python's and Java's own lists also name methods, as `Shop.open`. A constant of Python is a definition there, and holds no steps. */
function symbolsOf(language: LanguageAdapter, file: string, content: string): SourceFacts["symbols"] {
  const { symbols, flow } = language.inspect(file, content), lines = content.split("\n");
  if (flow?.classes) return flow.definitions.filter(item => item.name).map(({ name, line }) => ({ name, line }));
  return flow?.modules ? flow.definitions.filter(item => item.name && /^\s*(?:@|(?:async\s+)?def\b|class\b)/.test(lines[item.line - 1] ?? "")).map(({ name, line }) => ({ name, line })) : symbols;
}

function weakerIn(file: string, before: string, after: string, languages: LanguageSet = DEFAULT_SET): string[] {
  if (!/assert|expect|require|\btest|\bit\b/i.test(before)) return [];
  const language = languages.of(file, after), style = language?.style ?? DEFAULT_STYLE[language?.id ?? ""];
  return language?.id === "typescript" ? weakerChecks(before, after) : style && language?.pack?.type !== "format" ? weakerChecks(before, after, style) : [];
}
/** Both versions, since what was taken away is only in the earlier one. In full, because the author of a change could find two files that share a short digest. */
const versioned = (result: CodeByPath, after: SourceInput[], earlier: (path: string) => string | undefined): CodeByPath => {
  for (const { path, content } of after) if (result[path]) result[path].version = createHash("sha256").update(JSON.stringify([earlier(path) ?? null, content])).digest("hex");
  return result;
};
/** The same for settings files, which are compared but not drawn on the map. A file that says the same in another form is left out. */
export function settingsChanges(before: SourceInput[], after: SourceInput[]): CodeByPath {
  const old = new Map(before.map(file => [file.path, file.content])), here = new Set(after.map(file => file.path)), result: CodeByPath = Object.create(null) as CodeByPath;
  for (const { path, content } of after) {
    const earlier = old.get(path), changes = earlier === undefined ? [] : codeChanges(path, earlier, content);
    if (earlier === undefined || changes.length) result[path] = { fingerprint: "", settings: earlier === undefined ? "added" : "changed", changes };
  }
  for (const { path } of before) if (!here.has(path)) result[path] = { fingerprint: "", settings: "removed", changes: [] };
  const signals = signalsOf(after.map(({ path, content }) => ({ path, before: old.get(path), after: content, style: YAML })));
  for (const [path, found] of signals) if (result[path]) result[path].signals = found;
  return versioned(result, after, path => old.get(path));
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
  // Files that came or went take part too, so that code which only moved is not taken for new or removed.
  const now = new Map(after.map(file => [file.path, file.content])), files: SignalInput[] = [], styleOf = (path: string, content: string) => { const language = options.languages?.of(path, content) ?? DEFAULT_SET.of(path, content); return language && (language.id === "typescript" ? SCRIPT : language.style ?? DEFAULT_STYLE[language.id]); };
  const earlierPath = (path: string) => old.has(path) ? path : origin.get(path) ?? path, used = new Set(after.map(file => earlierPath(file.path)));
  for (const { path, content } of after) { const earlier = old.get(earlierPath(path)), style = earlier === content ? undefined : styleOf(path, content); if (style) files.push({ path, before: earlier, after: content, style }); }
  for (const { path, content } of before) if (!now.has(path) && !used.has(path)) { const style = styleOf(path, content); if (style) files.push({ path, before: content, style }); }
  if (Object.values(result).some(item => item.weaker)) {
    const holds = (text: string | undefined) => text !== undefined && /assert|expect|require|\btest|\bit\b/i.test(text), count = (text: string | undefined, style: Masking) => holds(text) ? countChecks(text!, style === SCRIPT ? undefined : style) : undefined;
    const moved = movedChecks(files.filter(file => /test|spec/i.test(file.path)).map(({ path, before: earlier, after: later, style }) => ({ path, before: count(earlier, style), after: count(later, style) })));
    for (const path of moved) if (result[path]?.weaker) { delete result[path].weaker; if (!result[path].changes.length) delete result[path]; }
  }
  for (const [path, signals] of signalsOf(files)) { const fingerprint = fingerprintOf(path); if (fingerprint !== undefined) result[path] = { ...result[path] ?? { fingerprint, changes: [] }, signals: signals.map(signal => outletsOfSignal(path, signal, options.uses)) }; }
  return versioned(result, after, path => old.get(path) ?? old.get(origin.get(path) ?? ""));
}
