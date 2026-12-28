// Which definition uses which other one, inside a file and across files. Read from syntax; nothing is executed.
import type { CodeUser } from "@revim/core";
import ts from "typescript";
import { digest, type SourceFacts } from "./facts.js";

/** One top-level definition, or a method as `Class.method`. The empty name stands for code that runs when the file loads. */
export interface Definition { name: string; line: number; fingerprint: string; uses: string[] }
/** Where a name that a file uses comes from. `*` is the module as a whole. */
export interface Binding { specifier: string; line: number; name: string }
export interface Flow {
  definitions: Definition[];
  bindings: Record<string, Binding>;
  /** Exported names whose definition has another name, and names passed on from another file. */
  exports: Record<string, string | Binding>;
  /** Files whose exports are all passed on. */
  stars: Array<{ specifier: string; line: number }>;
}

const MAX_DEFINITIONS = 2000;
const has = (node: ts.Node, kind: ts.SyntaxKind) => ts.canHaveModifiers(node) && (ts.getModifiers(node)?.some(modifier => modifier.kind === kind) ?? false);
const requireOf = (node: ts.Expression | undefined): string | undefined => {
  if (!node) return undefined;
  const value = ts.isAwaitExpression(node) ? node.expression : node;
  return ts.isCallExpression(value) && value.arguments.length === 1 && ts.isStringLiteralLike(value.arguments[0]) && (value.expression.kind === ts.SyntaxKind.ImportKeyword || ts.isIdentifier(value.expression) && value.expression.text === "require") ? value.arguments[0].text : undefined;
};
function namesIn(name: ts.BindingName, into: Set<string>): void {
  if (ts.isIdentifier(name)) into.add(name.text);
  else for (const item of name.elements) if (!ts.isOmittedExpression(item)) namesIn(item.name, into);
}

/** Names declared directly in a function or block. They hide a definition of the same name outside it. */
function declaredIn(scope: ts.Node): Set<string> | undefined {
  const names = new Set<string>();
  if (ts.isFunctionLike(scope)) {
    scope.parameters.forEach(item => namesIn(item.name, names));
    if (ts.isFunctionExpression(scope) && scope.name) names.add(scope.name.text);
    const body = "body" in scope ? scope.body as ts.Node | undefined : undefined;
    // A `var` belongs to the whole function, however deep it is written.
    const vars = (node: ts.Node): void => { if (ts.isFunctionLike(node) || ts.isClassLike(node)) return; if (ts.isVariableDeclarationList(node) && !(node.flags & ts.NodeFlags.BlockScoped)) node.declarations.forEach(item => namesIn(item.name, names)); ts.forEachChild(node, vars); };
    if (body) vars(body);
  } else if (ts.isBlock(scope) || ts.isCaseBlock(scope)) {
    const statements = ts.isBlock(scope) ? scope.statements : scope.clauses.flatMap(clause => [...clause.statements]);
    for (const statement of statements) {
      if (ts.isVariableStatement(statement)) statement.declarationList.declarations.forEach(item => namesIn(item.name, names));
      else if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name) names.add(statement.name.text);
    }
  } else if (ts.isForStatement(scope) || ts.isForOfStatement(scope) || ts.isForInStatement(scope)) {
    if (scope.initializer && ts.isVariableDeclarationList(scope.initializer)) scope.initializer.declarations.forEach(item => namesIn(item.name, names));
  } else if (ts.isCatchClause(scope)) { if (scope.variableDeclaration) namesIn(scope.variableDeclaration.name, names); }
  else return undefined;
  return names.size ? names : undefined;
}

export function readFlow(source: ts.SourceFile, print: (from: number, to: number) => string): Flow {
  const flow: Flow = { definitions: [], bindings: Object.create(null) as Flow["bindings"], exports: Object.create(null) as Flow["exports"], stars: [] };
  const lineOf = (node: ts.Node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const pieces: Array<{ name: string; node: ts.Node; also?: string[]; owner?: string }> = [], loading: ts.Statement[] = [];
  const known = new Set<string>();
  const define = (name: string, node: ts.Node, also?: string[], owner?: string) => { pieces.push({ name, node, ...(also ? { also } : {}), ...(owner ? { owner } : {}) }); if (!owner) known.add(name); };

  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) || ts.isImportEqualsDeclaration(statement)) {
      if (ts.isImportEqualsDeclaration(statement)) { if (ts.isExternalModuleReference(statement.moduleReference) && ts.isStringLiteralLike(statement.moduleReference.expression)) flow.bindings[statement.name.text] = { specifier: statement.moduleReference.expression.text, line: lineOf(statement), name: "*" }; continue; }
      if (!ts.isStringLiteralLike(statement.moduleSpecifier)) continue;
      const specifier = statement.moduleSpecifier.text, line = lineOf(statement.moduleSpecifier), clause = statement.importClause;
      if (!clause) { flow.bindings[`import ${specifier}`] = { specifier, line, name: "" }; continue; }
      if (clause.name) flow.bindings[clause.name.text] = { specifier, line, name: "default" };
      if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) flow.bindings[clause.namedBindings.name.text] = { specifier, line, name: "*" };
      else if (clause.namedBindings) for (const item of clause.namedBindings.elements) flow.bindings[item.name.text] = { specifier, line, name: (item.propertyName ?? item.name).text };
    } else if (ts.isExportDeclaration(statement)) {
      const from = statement.moduleSpecifier && ts.isStringLiteralLike(statement.moduleSpecifier) ? { specifier: statement.moduleSpecifier.text, line: lineOf(statement.moduleSpecifier) } : undefined;
      if (!statement.exportClause) { if (from) flow.stars.push(from); }
      else if (ts.isNamespaceExport(statement.exportClause)) { if (from) flow.exports[statement.exportClause.name.text] = { ...from, name: "*" }; }
      else for (const item of statement.exportClause.elements) { const inner = (item.propertyName ?? item.name).text; flow.exports[item.name.text] = from ? { ...from, name: inner } : inner; }
    } else if (ts.isVariableStatement(statement)) {
      for (const item of statement.declarationList.declarations) {
        const specifier = requireOf(item.initializer), line = lineOf(item);
        if (specifier !== undefined && ts.isIdentifier(item.name)) flow.bindings[item.name.text] = { specifier, line, name: "*" };
        else if (specifier !== undefined && ts.isObjectBindingPattern(item.name) && item.name.elements.every(part => !part.dotDotDotToken && ts.isIdentifier(part.name) && (!part.propertyName || ts.isIdentifier(part.propertyName)))) for (const part of item.name.elements) flow.bindings[(part.name as ts.Identifier).text] = { specifier, line, name: ((part.propertyName ?? part.name) as ts.Identifier).text };
        else { const names = new Set<string>(); namesIn(item.name, names); for (const name of names) define(name, item); }
      }
    } else if (ts.isClassDeclaration(statement)) {
      const name = statement.name?.text ?? "default", members: string[] = [];
      for (const member of statement.members) {
        const own = ts.isConstructorDeclaration(member) ? "constructor" : member.name && (ts.isIdentifier(member.name) || ts.isPrivateIdentifier(member.name)) ? member.name.text : undefined;
        if (own && !members.includes(`${name}.${own}`)) { define(`${name}.${own}`, member, undefined, name); members.push(`${name}.${own}`); }
      }
      define(name, statement, members);
      if (has(statement, ts.SyntaxKind.DefaultKeyword)) flow.exports.default = name;
    } else if ((ts.isFunctionDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isEnumDeclaration(statement) || ts.isModuleDeclaration(statement)) && (statement.name || ts.isFunctionDeclaration(statement))) {
      const name = statement.name?.text ?? "default";
      define(name, statement);
      if (has(statement, ts.SyntaxKind.DefaultKeyword)) flow.exports.default = name;
    } else if (ts.isExportAssignment(statement)) {
      if (ts.isIdentifier(statement.expression)) flow.exports.default = statement.expression.text; else define("default", statement);
    } else loading.push(statement);
  }

  const usesOf = (root: ts.Node, owner?: string): string[] => {
    const found = new Set<string>();
    const visit = (node: ts.Node, hidden: ReadonlySet<string>): void => {
      if (ts.isIdentifier(node)) { if (!hidden.has(node.text) && (known.has(node.text) || node.text in flow.bindings)) found.add(node.text); return; }
      const loaded = ts.isCallExpression(node) ? requireOf(node) : undefined;
      if (loaded !== undefined) { const key = `import ${loaded} *`; flow.bindings[key] = { specifier: loaded, line: lineOf(node), name: "*" }; found.add(key); return; }
      if (ts.isPropertyAccessExpression(node)) {
        if (owner && node.expression.kind === ts.SyntaxKind.ThisKeyword) found.add(`${owner}.${node.name.text}`);
        visit(node.expression, hidden); return;
      }
      if (ts.isQualifiedName(node)) { visit(node.left, hidden); return; }
      const names = declaredIn(node), inner = names ? new Set([...hidden, ...names]) : hidden;
      ts.forEachChild(node, child => {
        // The name of a property, member, parameter or variable is not a use of something with that name.
        if ("name" in node && node.name === child && !ts.isShorthandPropertyAssignment(node) && !ts.isComputedPropertyName(child) && !ts.isObjectBindingPattern(child) && !ts.isArrayBindingPattern(child)) return;
        if ("propertyName" in node && node.propertyName === child && !ts.isComputedPropertyName(child)) return;
        if ("label" in node && node.label === child || "tagName" in node && node.tagName === child && ts.isIdentifier(child) && /^[a-z]/.test(child.text)) return;
        visit(child, inner);
      });
    };
    visit(root, new Set());
    return [...found];
  };
  /** `router.get(…)` and `config.limit = 5` change what `router` and `config` are. */
  const alters = (statement: ts.Statement): string | undefined => {
    if (!ts.isExpressionStatement(statement)) return undefined;
    const { expression } = statement;
    let at: ts.Expression = ts.isCallExpression(expression) ? expression.expression : ts.isBinaryExpression(expression) && expression.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && expression.operatorToken.kind <= ts.SyntaxKind.LastAssignment ? expression.left : expression;
    if (ts.isIdentifier(at) && ts.isCallExpression(expression)) return undefined;
    while (ts.isPropertyAccessExpression(at) || ts.isElementAccessExpression(at) || ts.isCallExpression(at)) at = at.expression;
    return ts.isIdentifier(at) && known.has(at.text) ? at.text : undefined;
  };
  const altered = new Set(loading.flatMap(statement => alters(statement) ?? []));
  const members = new Set(pieces.filter(piece => piece.owner).map(piece => piece.name));
  for (const { name, node, also, owner } of pieces.slice(0, MAX_DEFINITIONS)) {
    // The parts of a class speak for themselves, so the class only relies on them and on what its head names.
    const uses = also && ts.isClassDeclaration(node) ? [...also, ...(node.heritageClauses ?? []).flatMap(clause => usesOf(clause)), ...node.members.filter(member => !member.name && !ts.isConstructorDeclaration(member)).flatMap(member => usesOf(member, name))] : usesOf(node, owner);
    flow.definitions.push({ name, line: lineOf(node), fingerprint: print(node.getStart(source), node.end), uses: [...new Set([...uses, ...(altered.has(name) ? [""] : [])])].filter(use => use !== name && (use === "" || known.has(use) || members.has(use) || use in flow.bindings)) });
  }
  const sideEffects = Object.keys(flow.bindings).filter(name => flow.bindings[name].name === "");
  if (loading.length || sideEffects.length) flow.definitions.push({ name: "", line: loading[0] ? lineOf(loading[0]) : 1, fingerprint: digest(loading.map(statement => print(statement.getStart(source), statement.end)).join("\n")), uses: [...new Set([...sideEffects, ...loading.flatMap(statement => usesOf(statement))])] });
  return flow;
}

const SEPARATOR = "\0";
export const MAX_USERS = 200;
/** What uses what in the whole project, for files whose definitions Revim could read. */
export class UseGraph {
  private readonly uses = new Map<string, string[]>();
  private readonly usedBy = new Map<string, string[]>();
  private readonly prints = new Map<string, string>();
  private readonly lines = new Map<string, number>();

  constructor(private readonly facts: Map<string, SourceFacts>, private readonly resolve: (file: string, reference: { specifier: string; line: number }) => string | undefined) {
    const byName = new Map([...facts].map(([file, fact]) => [file, new Set(fact.flow?.definitions.map(item => item.name))]));
    for (const [file, fact] of facts) {
      if (!fact.flow) { this.prints.set(file + SEPARATOR, fact.fingerprint ?? ""); continue; }
      for (const item of fact.flow.definitions) {
        const from = file + SEPARATOR + item.name;
        if (!item.uses.length) { this.prints.set(from, `${item.name} ${item.fingerprint}`); this.lines.set(from, item.line); this.uses.set(from, []); continue; }
        const targets = new Set<string>();
        for (const name of item.uses) {
          const binding = Object.hasOwn(fact.flow.bindings, name) && !byName.get(file)!.has(name) ? fact.flow.bindings[name] : undefined;
          if (!binding) targets.add(file + SEPARATOR + name);
          else { const target = resolve(file, binding); if (target) for (const id of this.exported(target, binding.name, byName, new Set())) targets.add(id); }
        }
        targets.delete(from);
        this.prints.set(from, `${item.name} ${item.fingerprint}`); this.lines.set(from, item.line); this.uses.set(from, [...targets]);
      }
    }
    for (const [from, targets] of this.uses) for (const target of targets) { const list = this.usedBy.get(target); if (list) list.push(from); else this.usedBy.set(target, [from]); }
  }

  /** The definitions behind an exported name. Unknown names stand for the whole file, because missing a use is worse than naming one too many. */
  private exported(file: string, name: string, byName: Map<string, Set<string>>, seen: Set<string>): string[] {
    const key = file + SEPARATOR + name, flow = this.facts.get(file)?.flow;
    if (seen.has(key)) return [];
    seen.add(key);
    if (!flow) return [file + SEPARATOR];
    if (name === "") return byName.get(file)!.has("") ? [file + SEPARATOR] : [];
    const everything = () => [...flow.definitions.filter(item => !item.name.includes(".")).map(item => file + SEPARATOR + item.name), ...Object.values(flow.exports).flatMap(item => typeof item === "string" ? [] : follow(item)), ...flow.stars.flatMap(star => follow({ ...star, name: "*" }))];
    const follow = (item: Binding): string[] => { const target = this.resolve(file, item); return target ? this.exported(target, item.name, byName, seen) : []; };
    if (name === "*") return everything();
    const stated = Object.hasOwn(flow.exports, name) ? flow.exports[name] : undefined;
    if (stated !== undefined && typeof stated !== "string") return follow(stated);
    const local = stated ?? name;
    if (byName.get(file)!.has(local)) return [file + SEPARATOR + local];
    if (Object.hasOwn(flow.bindings, local) && stated !== undefined) return follow(flow.bindings[local]);
    const passed = flow.stars.flatMap(star => { const target = this.resolve(file, star); return target && this.offers(target, name, new Set()) ? this.exported(target, name, byName, seen) : []; });
    return passed.length ? passed : everything();
  }
  private offers(file: string, name: string, seen: Set<string>): boolean {
    const flow = this.facts.get(file)?.flow;
    if (!flow || seen.has(file)) return false;
    seen.add(file);
    return Object.hasOwn(flow.exports, name) || flow.definitions.some(item => item.name === name) || flow.stars.some(star => { const target = this.resolve(file, star); return target !== undefined && this.offers(target, name, seen); });
  }

  /** Every definition that uses this one, nearest first. `distance` 1 names it directly. */
  usersOf(file: string, name: string): CodeUser[] {
    const start = file + SEPARATOR + name, distance = new Map([[start, 0]]), queue = [start], found: CodeUser[] = [];
    for (let at = 0; at < queue.length && found.length < MAX_USERS; at += 1) for (const user of this.usedBy.get(queue[at]) ?? []) {
      if (distance.has(user)) continue;
      distance.set(user, distance.get(queue[at])! + 1); queue.push(user);
      const [path, symbol] = user.split(SEPARATOR);
      found.push({ path, symbol, line: this.lines.get(user) ?? 1, distance: distance.get(user)! });
    }
    return found;
  }

  /**
   * One digest for each file, of all code in other files that it uses, directly or through others. Paths are left
   * out, so moving a definition changes nothing. Definitions that use each other in a circle share one digest.
   */
  relies(): Map<string, string> {
    const summary = new Map<string, string>(), order = new Map<string, number>(), low = new Map<string, number>(), stack: string[] = [], waiting = new Set<string>();
    for (const root of this.uses.keys()) {
      if (order.has(root)) continue;
      // Most definitions use nothing else, and their own digest says it all.
      if (!this.uses.get(root)!.length) { order.set(root, order.size); summary.set(root, this.prints.get(root) ?? ""); continue; }
      const work: Array<{ id: string; next: number }> = [{ id: root, next: 0 }];
      while (work.length) {
        const top = work[work.length - 1], targets = this.uses.get(top.id) ?? [];
        if (top.next === 0) { order.set(top.id, order.size); low.set(top.id, order.get(top.id)!); stack.push(top.id); waiting.add(top.id); }
        if (top.next < targets.length) {
          const target = targets[top.next]; top.next += 1;
          if (!order.has(target)) work.push({ id: target, next: 0 });
          else if (waiting.has(target)) low.set(top.id, Math.min(low.get(top.id)!, order.get(target)!));
          // The first visit is told by `next` being 0, so a node is only entered once.
          continue;
        }
        work.pop();
        const parent = work[work.length - 1];
        if (parent) low.set(parent.id, Math.min(low.get(parent.id)!, low.get(top.id)!));
        if (low.get(top.id) !== order.get(top.id)) continue;
        const circle = stack.splice(stack.indexOf(top.id)), inside = new Set(circle);
        circle.forEach(id => waiting.delete(id));
        if (!targets.length) { summary.set(top.id, this.prints.get(top.id) ?? ""); continue; }
        const outside = new Set(circle.flatMap(id => this.uses.get(id) ?? []).filter(id => !inside.has(id)).map(id => summary.get(id) ?? this.prints.get(id) ?? ""));
        const value = digest([...circle.map(id => this.prints.get(id) ?? "").sort(), ...[...outside].sort()].join("\n"));
        circle.forEach(id => summary.set(id, value));
      }
    }
    const result = new Map<string, string>();
    for (const [file, fact] of this.facts) {
      if (!fact.flow) continue;
      const own = file + SEPARATOR, used = new Set<string>();
      for (const item of fact.flow.definitions) for (const id of this.uses.get(own + item.name) ?? []) if (!id.startsWith(own)) used.add(summary.get(id) ?? this.prints.get(id) ?? "");
      if (used.size) result.set(file, digest([...used].sort().join("\n")));
    }
    return result;
  }
}
