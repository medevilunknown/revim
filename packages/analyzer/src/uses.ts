// Which definition uses which other one, inside a file and across files. Read from syntax; nothing is executed.
import type { CodeOutlet, CodeUser } from "@revim/core";
import ts from "typescript";
import { ClassIndex, type ClassFacts } from "./classes.js";
import type { CsFacts } from "./csflow.js";
import type { GoFacts } from "./goflow.js";
import { DartIndex } from "./dartindex.js";
import { RustIndex } from "./rustindex.js";
import type { DartFacts } from "./dartflow.js";
import type { RustFacts } from "./rustflow.js";
import type { KtFacts } from "./ktflow.js";
import { KtIndex, toJava } from "./ktindex.js";
import { GoIndex } from "./goindex.js";
import { CsIndex } from "./csindex.js";
import { digest, type SourceFacts } from "./facts.js";
import { definitionAt, hungOn, names, registration, standsAbove, type Ways } from "./outlets.js";

/** One top-level definition, or a method as `Class.method`. The empty name stands for code that runs when the file loads. */
export interface Definition { name: string; line: number; fingerprint: string; uses: string[] }
/** Where a name that a file uses comes from. `*` is the module as a whole. */
export interface Binding { specifier: string; line: number; name: string; /** It may come from here, or be something Revim does not know. */ maybe?: true }
export interface Flow {
  definitions: Definition[];
  bindings: Record<string, Binding>;
  /** Exported names whose definition has another name, and names passed on from another file. */
  exports: Record<string, string | Binding>;
  /** Files whose exports are all passed on. */
  stars: Array<{ specifier: string; line: number }>;
  /** An unknown name may be a module in the same folder, as in Python. */
  modules?: true;
  /** Further imports of the same name, as in the branches of an `if`. */
  others?: Record<string, Binding[]>;
  /** For a language of classes: what they contain, and what each part asks of others. An empty use stands for these. */
  classes?: ClassFacts | CsFacts | GoFacts | KtFacts | DartFacts | RustFacts;
}

const MAX_DEFINITIONS = 2000;
/** `a.b.c.d` is followed this far. Modules inside modules are rarely deeper. */
const MAX_CHAIN = 4;
const has = (node: ts.Node, kind: ts.SyntaxKind) => ts.canHaveModifiers(node) && (ts.getModifiers(node)?.some(modifier => modifier.kind === kind) ?? false);
const requireOf = (node: ts.Expression | undefined): string | undefined => {
  if (!node) return undefined;
  const value = ts.isAwaitExpression(node) ? node.expression : node;
  return ts.isCallExpression(value) && value.arguments.length === 1 && ts.isStringLiteralLike(value.arguments[0]) && (value.expression.kind === ts.SyntaxKind.ImportKeyword || ts.isIdentifier(value.expression) && value.expression.text === "require") ? value.arguments[0].text : undefined;
};
/** `{ a, b: c }` as pairs of the name here and the name there, or nothing when it is written in another way. */
function partsOf(name: ts.BindingName): Array<[string, string]> | undefined {
  if (!ts.isObjectBindingPattern(name) || !name.elements.every(part => !part.dotDotDotToken && !part.initializer && ts.isIdentifier(part.name) && (!part.propertyName || ts.isIdentifier(part.propertyName)))) return undefined;
  return name.elements.map(part => [(part.name as ts.Identifier).text, ((part.propertyName ?? part.name) as ts.Identifier).text]);
}
function namesIn(name: ts.BindingName, into: Set<string>): void {
  if (ts.isIdentifier(name)) into.add(name.text);
  else for (const item of name.elements) if (!ts.isOmittedExpression(item)) namesIn(item.name, into);
}

/** The name a class member can be asked for by. A quoted or computed name has none, and counts for the class as a whole. */
const memberName = (member: ts.ClassElement) => ts.isConstructorDeclaration(member) ? "constructor" : member.name && (ts.isIdentifier(member.name) || ts.isPrivateIdentifier(member.name)) ? member.name.text : undefined;
/** Names declared directly in a function or block. They hide a definition of the same name outside it. */
function declaredIn(scope: ts.Node): Set<string> | undefined {
  const names = new Set<string>();
  if ("typeParameters" in scope) (scope.typeParameters as ts.NodeArray<ts.TypeParameterDeclaration> | undefined)?.forEach(item => names.add(item.name.text));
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
      else if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isEnumDeclaration(statement)) && statement.name) names.add(statement.name.text);
    }
  } else if (ts.isForStatement(scope) || ts.isForOfStatement(scope) || ts.isForInStatement(scope)) {
    if (scope.initializer && ts.isVariableDeclarationList(scope.initializer)) scope.initializer.declarations.forEach(item => namesIn(item.name, names));
  } else if (ts.isCatchClause(scope)) { if (scope.variableDeclaration) namesIn(scope.variableDeclaration.name, names); }
  else if (ts.isMappedTypeNode(scope)) names.add(scope.typeParameter.name.text);
  else if (ts.isConditionalTypeNode(scope)) {
    const inferred = (node: ts.Node): void => { if (ts.isInferTypeNode(node)) names.add(node.typeParameter.name.text); ts.forEachChild(node, inferred); };
    inferred(scope.extendsType);
  }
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
        const specifier = requireOf(item.initializer), line = lineOf(item), parts = specifier === undefined ? undefined : partsOf(item.name);
        if (specifier !== undefined && ts.isIdentifier(item.name)) flow.bindings[item.name.text] = { specifier, line, name: "*" };
        else if (parts) for (const [here, there] of parts) flow.bindings[here] = { specifier: specifier!, line, name: there };
        else { const names = new Set<string>(); namesIn(item.name, names); for (const name of names) define(name, item); }
      }
    } else if (ts.isClassDeclaration(statement)) {
      const name = statement.name?.text ?? "default", members: string[] = [];
      for (const member of statement.members) {
        const own = memberName(member);
        if (own) { define(`${name}.${own}`, member, undefined, name); if (!members.includes(`${name}.${own}`)) members.push(`${name}.${own}`); }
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

  const usesOf = (root: ts.Node, owner?: string, within?: ts.Node): string[] => {
    const found = new Set<string>();
    const visit = (node: ts.Node, hidden: ReadonlySet<string>): void => {
      if (ts.isIdentifier(node)) { if (!hidden.has(node.text) && (known.has(node.text) || node.text in flow.bindings)) found.add(node.text); return; }
      const take = (specifier: string, name: string) => { const key = `import ${specifier} ${name}`; flow.bindings[key] = { specifier, line: lineOf(node), name }; found.add(key); };
      const loaded = ts.isCallExpression(node) ? requireOf(node) : undefined;
      if (loaded !== undefined) { take(loaded, "*"); return; }
      if (ts.isVariableDeclaration(node)) {
        const from = requireOf(node.initializer), parts = from === undefined ? undefined : partsOf(node.name);
        if (parts) { parts.forEach(([, name]) => take(from!, name)); return; }
      }
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
        let first = node.qualifier; while (first && ts.isQualifiedName(first)) first = first.left;
        take(node.argument.literal.text, first?.text ?? "*"); node.typeArguments?.forEach(item => visit(item, hidden)); return;
      }
      if (ts.isPropertyAccessExpression(node) || ts.isQualifiedName(node)) {
        const [whole, part] = ts.isPropertyAccessExpression(node) ? [node.expression, node.name.text] : [node.left, node.right.text];
        const from = ts.isParenthesizedExpression(whole) ? requireOf(whole.expression) : ts.isCallExpression(whole) ? requireOf(whole) : undefined;
        if (from !== undefined && !(ts.isCallExpression(whole) && whole.expression.kind === ts.SyntaxKind.ImportKeyword)) { take(from, part); return; }
        // `m.one` of an imported module `m` says more than `m`. What `m` is shows only when the files are put together.
        const chain = [part];
        let first: ts.Node = whole;
        while (ts.isPropertyAccessExpression(first) || ts.isQualifiedName(first)) { const inner: ts.PropertyAccessExpression | ts.QualifiedName = first; chain.unshift(ts.isPropertyAccessExpression(inner) ? inner.name.text : inner.right.text); first = ts.isPropertyAccessExpression(inner) ? inner.expression : inner.left; }
        const binding = ts.isIdentifier(first) && !hidden.has(first.text) && !known.has(first.text) ? flow.bindings[first.text] : undefined;
        if (binding?.name) {
          const rest = chain.slice(0, MAX_CHAIN).join("."), key = `${(first as ts.Identifier).text}.${rest}`;
          flow.bindings[key] = { ...binding, name: binding.name === "*" ? rest : `${binding.name}.${rest}` }; found.add(key); return;
        }
      }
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
    visit(root, within && declaredIn(within) || new Set());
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
  const adds = (node: ts.Node): string[] => {
    if (!ts.isModuleDeclaration(node) || !ts.isStringLiteral(node.name) || !node.body || !ts.isModuleBlock(node.body)) return [];
    const specifier = node.name.text;
    return node.body.statements.flatMap(item => {
      if (!ts.isInterfaceDeclaration(item)) return [];
      const key = `import ${specifier} ${item.name.text}`;
      flow.bindings[key] = { specifier, line: lineOf(item), name: item.name.text };
      return [key];
    });
  };
  const merged = new Map<string, Definition & { prints: string[] }>();
  for (const { name, node, also, owner } of pieces.slice(0, MAX_DEFINITIONS)) {
    // The parts of a class speak for themselves, so the class only relies on them and on what its head names.
    const uses = also && ts.isClassDeclaration(node) ? [...also, ...[...(node.modifiers ?? []), ...(node.typeParameters ?? []), ...(node.heritageClauses ?? [])].flatMap(part => usesOf(part, undefined, node)), ...node.members.filter(member => !memberName(member)).flatMap(member => [...usesOf(member, name, node), ...(member.name && ts.isComputedPropertyName(member.name) ? usesOf(member.name, name, node) : [])])] : [...usesOf(node, owner, owner ? node.parent : undefined), ...adds(node)];
    const kept = [...uses, ...(altered.has(name) ? [""] : [])].filter(use => use !== name && (use === "" || known.has(use) || members.has(use) || use in flow.bindings));
    const earlier = merged.get(name), fingerprint = print(node.getStart(source), node.end);
    // The signatures of an overloaded function and the parts of a merged type are one definition.
    if (earlier) { earlier.uses.push(...kept); earlier.prints.push(fingerprint); } else merged.set(name, { name, line: lineOf(node), fingerprint, uses: kept, prints: [fingerprint] });
  }
  for (const { prints, uses, ...item } of merged.values()) flow.definitions.push({ ...item, fingerprint: prints.length > 1 ? digest(prints.join("\n")) : item.fingerprint, uses: [...new Set(uses)] });
  const sideEffects = Object.keys(flow.bindings).filter(name => flow.bindings[name].name === "");
  if (loading.length || sideEffects.length) flow.definitions.push({ name: "", line: loading[0] ? lineOf(loading[0]) : 1, fingerprint: digest(loading.map(statement => print(statement.getStart(source), statement.end)).join("\n")), uses: [...new Set([...sideEffects, ...loading.flatMap(statement => usesOf(statement))])] });
  return flow;
}

const SEPARATOR = "\0";
export const MAX_USERS = 200;
type Definitions = { byName: Map<string, Flow["definitions"][number]>; busy: Flow["definitions"] };
const LOOKUPS = new WeakMap<Flow, Definitions>();
/** The definitions of one file by name, and those that use something. Kept as long as the file is unchanged. */
function lookup(flow: Flow): Definitions {
  let found = LOOKUPS.get(flow);
  if (!found) {
    const byName = new Map(flow.definitions.map(item => [item.name, item]));
    LOOKUPS.set(flow, found = { byName, busy: [...byName.values()].filter(item => item.uses.length) });
  }
  return found;
}
/** What uses what in the whole project, for files whose definitions Revim could read. */
export class UseGraph {
  /** Only definitions that use something. Most do not, and looking those up when needed keeps a save quick. */
  private readonly uses = new Map<string, string[]>();
  /** The same and what could be used as well, because a whole module is handed on or an imported name was not found. */
  private readonly reaches = new Map<string, string[]>();
  private readonly loose = new Map<string, Set<string>>();
  private readonly usedBy = new Map<string, string[]>();
  /** Filled while one name is looked up: definitions that stand for a whole file. */
  private guesses = new Set<string>();

  constructor(private readonly facts: Map<string, SourceFacts>, private readonly resolve: (file: string, reference: { specifier: string; line: number; whole?: true }) => string | undefined, private readonly ways?: Ways) {
    const java: Array<[string, ClassFacts]> = [], csharp: Array<[string, CsFacts]> = [], go: Array<[string, GoFacts]> = [], kotlin: Array<[string, KtFacts]> = [], dart: Array<[string, DartFacts]> = [], rust: Array<[string, RustFacts]> = [];
    for (const [file, { flow }] of facts) if (flow?.classes) { if (!("language" in flow.classes)) java.push([file, flow.classes]); else if (flow.classes.language === "go") go.push([file, flow.classes]); else if (flow.classes.language === "kotlin") kotlin.push([file, flow.classes]); else if (flow.classes.language === "dart") dart.push([file, flow.classes]); else if (flow.classes.language === "rust") rust.push([file, flow.classes]); else if (flow.classes.language === "csharp") csharp.push([file, flow.classes]); }
    const inJava = new ClassIndex(java.length ? [...java, ...kotlin.map(([file, facts]) => [file, toJava(file, facts)] as [string, ClassFacts])] : []), inCsharp = new CsIndex(csharp), inGo = new GoIndex(go, (file, reference) => resolve(file, { ...reference, whole: true })), inKotlin = new KtIndex(kotlin, java), inDart = new DartIndex(dart, resolve), inRust = new RustIndex(rust, resolve);
    for (const [file, fact] of facts) {
      if (!fact.flow) continue;
      const { byName, busy } = lookup(fact.flow);
      for (const item of busy) {
        const from = file + SEPARATOR + item.name, targets = new Set<string>(), sure = new Set<string>();
        if (fact.flow.classes) for (const id of (!("language" in fact.flow.classes) ? inJava : fact.flow.classes.language === "go" ? inGo : fact.flow.classes.language === "kotlin" ? inKotlin : fact.flow.classes.language === "dart" ? inDart : fact.flow.classes.language === "rust" ? inRust : inCsharp).uses(file, item.name)) { targets.add(id); sure.add(id); }
        for (const name of item.uses) {
          if (!name && fact.flow.classes) continue;
          const binding = Object.hasOwn(fact.flow.bindings, name) && !byName.has(name) ? fact.flow.bindings[name] : undefined;
          if (!binding) { targets.add(file + SEPARATOR + name); sure.add(file + SEPARATOR + name); continue; }
          this.guesses.clear();
          for (const id of this.behindBinding(file, binding, new Set())) { targets.add(id); if (!this.guesses.has(id)) sure.add(id); }
        }
        targets.delete(from); sure.delete(from);
        if (!targets.size) continue;
        const all = [...targets];
        this.reaches.set(from, all);
        if (sure.size) this.uses.set(from, sure.size === all.length ? all : [...sure]);
        if (sure.size !== all.length) this.loose.set(from, new Set(all.filter(id => !sure.has(id))));
      }
    }
    this.guesses.clear();
    for (const [from, targets] of this.reaches) for (const target of targets) { const list = this.usedBy.get(target); if (list) list.push(from); else this.usedBy.set(target, [from]); }
  }

  private definition(id: string) {
    const at = id.indexOf(SEPARATOR), flow = this.facts.get(id.slice(0, at))?.flow;
    return flow && lookup(flow).byName.get(id.slice(at + 1));
  }
  /** What a definition says itself. A file whose definitions Revim cannot read speaks as a whole. */
  private print(id: string): string {
    const item = this.definition(id);
    if (item) return `${item.name} ${item.fingerprint}`;
    const file = this.facts.get(id.slice(0, id.indexOf(SEPARATOR)));
    return file && !file.flow && id.endsWith(SEPARATOR) ? file.fingerprint ?? "" : "";
  }

  /** The definitions behind an import. In Python the imported name may be a module instead. */
  private behindBinding(file: string, binding: Binding, seen: Set<string>): string[] {
    const target = this.resolve(file, binding), python = this.facts.get(file)?.flow?.modules;
    if (binding.maybe && !(target && this.offers(target, binding.name, new Set()))) return [];
    if (target) return this.exported(target, binding.name, seen);
    if (!python) return [];
    // `import os.path`: `path` is a name in `os`, not a file.
    const cut = binding.specifier.lastIndexOf("."), above = cut > 0 && !/^\.*$/.test(binding.specifier.slice(0, cut)) ? { ...binding, specifier: binding.specifier.slice(0, cut), name: `${binding.specifier.slice(cut + 1)}${binding.name === "*" ? "" : `.${binding.name}`}` } : undefined;
    if (above && this.resolve(file, above)) return this.behindBinding(file, above, seen);
    if (binding.name === "*") return [];
    const [head, ...rest] = binding.name.split("."), inner = this.resolve(file, { ...binding, specifier: /\.$/.test(binding.specifier) ? binding.specifier + head : `${binding.specifier}.${head}` });
    return inner ? this.exported(inner, rest.join(".") || "*", seen) : [];
  }
  /** The definitions behind an exported name. Unknown names stand for the whole file, because missing a use is worse than naming one too many. */
  private exported(file: string, name: string, seen: Set<string>): string[] {
    const key = file + SEPARATOR + name, flow = this.facts.get(file)?.flow;
    if (seen.has(key)) return [];
    seen.add(key);
    if (!flow) return [file + SEPARATOR];
    if (name === "") return lookup(flow).byName.has("") ? [file + SEPARATOR] : [];
    const guess = (ids: string[]) => { for (const id of ids) this.guesses.add(id); return ids; };
    const everything = () => guess(flow.modules ? flow.definitions.filter(item => !item.name.includes(".")).map(item => file + SEPARATOR + item.name) : [...flow.definitions.filter(item => !item.name.includes(".")).map(item => file + SEPARATOR + item.name), ...Object.values(flow.exports).flatMap(item => typeof item === "string" ? [] : follow(item)), ...flow.stars.flatMap(star => follow({ ...star, name: "*" }))]);
    const follow = (item: Binding): string[] => { if (flow.modules) return this.behindBinding(file, item, seen); const target = this.resolve(file, item); return target ? this.exported(target, item.name, seen) : []; };
    if (name === "*") return everything();
    // `m.one`, where `m` is itself passed on as a whole module. Otherwise the part belongs to `m`.
    const dot = name.indexOf(".");
    if (dot > 0) { const head = this.wholeModule(file, name.slice(0, dot), new Set()), more = this.others(file, name.slice(0, dot)).flatMap(item => { const target = item.name === "*" ? this.resolve(file, item) : undefined; return target ? this.exported(target, name.slice(dot + 1), seen) : []; }); if (more.length) return [...more, ...this.exported(head ?? file, head ? name.slice(dot + 1) : name.slice(0, dot), seen)]; return this.exported(head ?? file, head ? name.slice(dot + 1) : name.slice(0, dot), seen); }
    const stated = Object.hasOwn(flow.exports, name) ? flow.exports[name] : undefined;
    const others = this.others(file, name).flatMap(follow);
    if (stated !== undefined && typeof stated !== "string") return [...follow(stated), ...others];
    const local = stated ?? name;
    if (lookup(flow).byName.has(local)) return [file + SEPARATOR + local, ...others];
    if (Object.hasOwn(flow.bindings, local) && stated !== undefined) return follow(flow.bindings[local]);
    const passed = flow.stars.flatMap(star => { const target = this.resolve(file, star); return target && this.offers(target, name, new Set()) ? this.exported(target, name, seen) : []; });
    if (passed.length || !flow.modules) return passed.length ? passed : everything();
    const inner = this.besides(file, name);
    if (inner) return this.exported(inner, "*", seen);
    // A name that no statement defines was made while the file loaded, or is asked for through `__getattr__`. Names such as `__file__` are always there.
    return /^__\w+__$/.test(name) ? [] : ["", "__getattr__"].filter(item => lookup(flow).byName.has(item)).map(item => file + SEPARATOR + item);
  }
  private others(file: string, name: string): Binding[] { const list = this.facts.get(file)?.flow?.others; return list && Object.hasOwn(list, name) ? list[name] : []; }
  /** `a.b` of a package `a` may be the module `b` in its folder. */
  private besides(file: string, name: string): string | undefined { return /(?:^|\/)__init__\.pyi?$/.test(file) ? this.resolve(file, { specifier: `.${name}`, line: 1 }) : undefined; }
  /** The file that a name stands for, when it stands for a module as a whole. */
  private wholeModule(file: string, name: string, seen: Set<string>): string | undefined {
    const flow = this.facts.get(file)?.flow;
    if (!flow || seen.has(file)) return undefined;
    seen.add(file);
    const stated = Object.hasOwn(flow.exports, name) ? flow.exports[name] : undefined, item = typeof stated === "string" ? Object.hasOwn(flow.bindings, stated) ? flow.bindings[stated] : undefined : stated;
    if (item) { const target = this.resolve(file, item) ?? (flow.modules && item.name !== "*" ? this.resolve(file, { ...item, specifier: /\.$/.test(item.specifier) ? item.specifier + item.name : `${item.specifier}.${item.name}` }) : undefined); if (flow.modules && target && target === this.resolve(file, { ...item, specifier: /\.$/.test(item.specifier) ? item.specifier + item.name : `${item.specifier}.${item.name}` })) return target; return !target ? undefined : item.name === "*" ? target : this.wholeModule(target, item.name, seen); }
    if (stated !== undefined || lookup(flow).byName.has(name)) return undefined;
    for (const star of flow.stars) { const target = this.resolve(file, star), found = target && this.wholeModule(target, name, seen); if (found) return found; }
    return flow.modules ? this.besides(file, name) : undefined;
  }
  private offers(file: string, name: string, seen: Set<string>): boolean {
    const flow = this.facts.get(file)?.flow;
    if (!flow || seen.has(file)) return false;
    seen.add(file);
    return Object.hasOwn(flow.exports, name) || flow.definitions.some(item => item.name === name) || flow.stars.some(star => { const target = this.resolve(file, star); return target !== undefined && this.offers(target, name, seen); });
  }

  /** Whether uses in this file are followed, and the file could be read completely. */
  follows(file: string): boolean { const fact = this.facts.get(file); return Boolean(fact?.flow) && !fact!.problem; }
  /** Whether the types in this file are known, so that a use names the part of a class and not only the class. */
  typed(file: string): boolean { return Boolean(this.facts.get(file)?.flow?.classes); }
  /** For a language of classes, where files of one package need no import: which parts of this file use a part of which other file. */
  across(file: string): Array<{ from: string; line: number; target: string; name: string }> {
    const flow = this.facts.get(file)?.flow;
    if (!flow?.classes) return [];
    return flow.definitions.flatMap(({ name: from, line }) => (this.uses.get(file + SEPARATOR + from) ?? []).flatMap(id => { const [target, name] = id.split(SEPARATOR); return target === file ? [] : [{ from, line, target, name }]; }));
  }
  /** The names of the definitions in a file. */
  definedIn(file: string): string[] { return (this.facts.get(file)?.flow?.definitions ?? []).map(item => item.name).filter(Boolean); }
  isUsed(file: string, name: string): boolean { return this.usedBy.has(file + SEPARATOR + name); }
  fileOf(file: string, reference: { specifier: string; line: number }): string | undefined { return this.resolve(file, reference); }
  /** The definitions that an exported name stands for, as `file\0name`. */
  behind(file: string, name: string): string[] { return this.exported(file, name, new Set()); }
  /** Files whose users may be out of sight: nothing here imports them, another file passes them on, or a file whose uses are not followed imports them. */
  openFiles(): Set<string> {
    const imported = new Set<string>(), open = new Set<string>();
    for (const [file, fact] of this.facts) {
      for (const reference of fact.imports) { const target = this.resolve(file, reference); if (target) (this.follows(file) ? imported : open).add(target); }
      if (fact.flow) for (const passed of [...fact.flow.stars, ...Object.values(fact.flow.exports).filter(item => typeof item !== "string")]) { const target = this.resolve(file, passed); if (target) open.add(target); }
    }
    for (const file of this.facts.keys()) if (!imported.has(file)) open.add(file);
    return open;
  }

  /** Every definition that uses this one, nearest first, and then those that only could. `distance` 1 names it directly. */
  usersOf(file: string, name: string, most = MAX_USERS): CodeUser[] {
    const start = file + SEPARATOR + name, distance = new Map([[start, 0]]), queue = [start], found: CodeUser[] = [];
    for (const maybe of [false, true]) for (let at = 0; at < queue.length && found.length < most; at += 1) for (const user of this.usedBy.get(queue[at]) ?? []) {
      if (distance.has(user) || !maybe && this.loose.get(user)?.has(queue[at])) continue;
      distance.set(user, distance.get(queue[at])! + 1); queue.push(user);
      const [path, symbol] = user.split(SEPARATOR);
      found.push({ path, symbol, line: this.definition(user)?.line ?? 1, distance: distance.get(user)!, ...(maybe ? { maybe } : {}) });
    }
    return found;
  }

  /** Kept for the changes of one comparison, which often lie in the same function. */
  private readonly found = new Map<string, { outlets: CodeOutlet[]; more: number }>();
  private answers?: Map<string, CodeOutlet[]>;
  /** What routes are hung on. Every route uses it, but what built it does not come out at each of them. */
  private readonly hooks = new Set<string>();
  /** The definitions that answer each route: the one below its decorator, or those named where it is registered. */
  private answering(): Map<string, CodeOutlet[]> {
    if (this.answers) return this.answers;
    const found = this.answers = new Map<string, CodeOutlet[]>();
    for (const { file, route } of this.ways?.served ?? []) {
      const flow = this.facts.get(file)?.flow;
      if (!flow) continue;
      const outlet: CodeOutlet = { method: route.method, route: route.path, path: file, line: route.line, through: [] };
      const inPart: CodeOutlet = { ...outlet, maybe: true }, put = (id: string, one = outlet) => { const list = found.get(id); if (!list) found.set(id, [one]); else if (!list.includes(one)) list.push(one); };
      const content = this.ways!.contentOf(file), hook = hungOn(content, route);
      if (hook) for (const id of lookup(flow).byName.has(hook) ? [file + SEPARATOR + hook] : Object.hasOwn(flow.bindings, hook) ? this.behindBinding(file, flow.bindings[hook], new Set()) : []) {
        const [place, name] = id.split(SEPARATOR), line = this.definition(id)?.line;
        // `APIRouter(dependencies=[…])` asks something of every route on it.
        if (name && line && !/^[^\n]*\([^)]*\bdependencies\s*=/.test(this.ways!.contentOf(place).split("\n").slice(line - 1, line + 9).join(" "))) this.hooks.add(id);
      }
      if (standsAbove(content, route.line)) {
        const below = flow.definitions.reduce<Definition | undefined>((best, item) => item.name && item.line >= route.line && (!best || item.line < best.line) ? item : best, undefined);
        if (below) put(file + SEPARATOR + below.name);
        continue;
      }
      // A framework that reads routes from the folders asks for the exported name, or for what the file offers by default.
      const own = lookup(flow).byName.has(route.method) ? [route.method] : [], text = route.names ? "" : registration(content, route), here = route.names ? new Set(route.names) : names(text);
      if (own.length || !text && !route.names && (route.method === "PAGE" || route.method === "ANY")) { for (const id of own.length ? own.map(name => file + SEPARATOR + name) : this.exported(file, "default", new Set())) put(id); this.guesses.clear(); continue; }
      const near = definitionAt(flow, route.line);
      for (const from of new Set(["", near?.name ?? ""])) {
        const item = lookup(flow).byName.get(from), sure = this.uses.get(file + SEPARATOR + from) ?? [];
        if (!item) continue;
        if (flow.classes) for (const id of sure) { const name = id.slice(id.indexOf(SEPARATOR) + 1); if (name && here.has(name.split(".").at(-1)!)) put(id); }
        for (const name of item.uses) if (name && (here.has(name) || name.startsWith("import ") && here.has("require"))) {
          const binding = Object.hasOwn(flow.bindings, name) && !lookup(flow).byName.has(name) ? flow.bindings[name] : undefined;
          for (const id of binding ? this.behindBinding(file, binding, new Set()) : [file + SEPARATOR + name]) if (sure.includes(id)) {
            // `rules.isOwner` asks for one part of `rules`. Where only the whole is known, the rest of it is not meant.
            const own = id.slice(id.indexOf(SEPARATOR) + 1).split(".").at(-1)!, part = binding ? binding.name.includes(".") && binding.name.split(".").at(-1) !== own : [...here].some(item => item.startsWith(`${name}.`));
            put(id, part ? inPart : outlet);
          }
        }
      }
    }
    this.guesses.clear();
    return found;
  }
  /**
   * The routes and pages where a definition comes out, nearest first, each with the shortest way there. Those that
   * are only possible come last and say so. From a route it goes on to the code that sends requests to it.
   */
  outletsOf(file: string, name: string, most = Infinity): { outlets: CodeOutlet[]; more: number } {
    if (!this.ways?.served.length) return { outlets: [], more: 0 };
    const start = file + SEPARATOR + name, known = most === Infinity ? undefined : this.found.get(`${most} ${start}`);
    if (known) return known;
    const from = new Map<string, { id: string; asks?: string } | undefined>([[start, undefined]]), queue = [start], outlets: CodeOutlet[] = [], seen = new Set<string>(), answering = this.answering();
    const wayTo = (id: string): CodeUser[] => { const way: CodeUser[] = []; for (let at = id; at !== start;) { const step = from.get(at)!, [path, symbol] = at.split(SEPARATOR); way.unshift({ path, symbol, line: this.definition(at)?.line ?? 1, distance: 0, ...(step.asks ? { asks: step.asks } : {}) }); at = step.id; } return way.map((step, at) => ({ ...step, distance: at + 1 })); };
    for (const maybe of [false, true]) for (let at = 0; at < queue.length; at += 1) {
      const id = queue[at], cut = id.indexOf(SEPARATOR), typed = this.typed(id.slice(0, cut));
      for (const outlet of answering.get(id) ?? []) {
        // `""` and `"/"` of one group, registered for the same code, are one address to a reader.
        const key = `${outlet.path} ${outlet.method} ${outlet.route} ${id}`;
        if (seen.has(key) || outlet.maybe && !maybe) continue;
        // Something that everything uses comes out everywhere. The way is worked out only for what will be shown.
        seen.add(key); if (outlets.length < most) outlets.push({ ...outlet, through: wayTo(id), ...(maybe ? { maybe } : {}) });
        for (const request of this.ways.asked) if (request.answers.some(item => item.file === outlet.path && item.route.line === outlet.line && item.route.path === outlet.route)) {
          const flow = this.facts.get(request.file)?.flow, asker = `${request.file}${SEPARATOR}${flow && definitionAt(flow, request.line)?.name || ""}`;
          if (flow && !from.has(asker)) { from.set(asker, { id, asks: `${outlet.method} ${outlet.route}` }); queue.push(asker); }
        }
      }
      for (const user of this.usedBy.get(id) ?? []) {
        // Where types are known, code that uses a class names the part it uses. The class as a whole says nothing about that part.
        const whole = id.startsWith(`${user}.`);
        if (from.has(user) || typed && whole || this.hooks.has(user)) continue;
        // Elsewhere, code that has the object may use another part of it, and what runs on load may set something else.
        if (!maybe && (whole || id.length === cut + 1 && user.startsWith(id) || this.loose.get(user)?.has(id))) continue;
        from.set(user, { id }); queue.push(user);
      }
    }
    const result = { outlets, more: seen.size - outlets.length };
    if (most !== Infinity) this.found.set(`${most} ${start}`, result);
    return result;
  }

  /**
   * One digest for each file, of all code in other files that it uses, directly or through others. Paths are left
   * out, so moving a definition changes nothing. Definitions that use each other in a circle share one digest.
   */
  relies(): Map<string, string> {
    const summary = new Map<string, string>(), order = new Map<string, number>(), low = new Map<string, number>(), stack: string[] = [], waiting = new Set<string>();
    for (const root of this.reaches.keys()) {
      if (order.has(root)) continue;
      const work: Array<{ id: string; next: number }> = [{ id: root, next: 0 }];
      while (work.length) {
        const top = work[work.length - 1], targets = this.reaches.get(top.id) ?? [];
        if (top.next === 0) { order.set(top.id, order.size); low.set(top.id, order.get(top.id)!); stack.push(top.id); waiting.add(top.id); }
        if (top.next < targets.length) {
          const target = targets[top.next]; top.next += 1;
          // A definition that uses nothing else is summed up by its own digest.
          if (!this.reaches.has(target)) continue;
          if (!order.has(target)) work.push({ id: target, next: 0 });
          else if (waiting.has(target)) low.set(top.id, Math.min(low.get(top.id)!, order.get(target)!));
          // The first visit is told by `next` being 0, so a node is only entered once.
          continue;
        }
        work.pop();
        const parent = work[work.length - 1];
        if (parent) low.set(parent.id, Math.min(low.get(parent.id)!, low.get(top.id)!));
        if (low.get(top.id) !== order.get(top.id)) continue;
        const circle = stack.splice(stack.lastIndexOf(top.id)), inside = new Set(circle);
        circle.forEach(id => waiting.delete(id));
        const outside = new Set(circle.flatMap(id => this.reaches.get(id) ?? []).filter(id => !inside.has(id)).map(id => summary.get(id) ?? this.print(id)));
        const value = digest([...circle.map(id => this.print(id)).sort(), ...[...outside].sort()].join("\n"));
        circle.forEach(id => summary.set(id, value));
      }
    }
    const result = new Map<string, string>();
    for (const [file, fact] of this.facts) {
      if (!fact.flow) continue;
      const own = file + SEPARATOR, used = new Set<string>();
      for (const item of lookup(fact.flow).busy) for (const id of this.reaches.get(own + item.name) ?? []) if (!id.startsWith(own)) used.add(summary.get(id) ?? this.print(id));
      if (used.size) result.set(file, digest([...used].sort().join("\n")));
    }
    return result;
  }
}
