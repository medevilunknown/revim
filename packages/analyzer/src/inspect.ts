// What Revim can say about code from its own reading: what nothing uses, what needs itself to load, what exists twice.
// It parses again on request, so that a save never waits for it. Nothing is executed.
import ts from "typescript";
import type { Finding } from "@revim/core";
import { digest, unlessTooDeep, type SourceInput } from "./facts.js";
import type { UseGraph } from "./uses.js";

export type InspectionFinding = Omit<Finding, "id" | "fingerprint">;
const READ = /\.[cm]?[jt]sx?$/, TEST = /(?:^|\/)(?:tests?|__tests__|specs?|e2e)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/;
/** Shorter functions are alike by nature. */
const SAME_LENGTH = 160;
const MAX_CIRCLE = 8;

interface Local { name: string; node: ts.Node; exported: boolean; type: boolean }
const has = (node: ts.Node, kind: ts.SyntaxKind) => ts.canHaveModifiers(node) && (ts.getModifiers(node)?.some(modifier => modifier.kind === kind) ?? false);
/** Definitions at the top level that have a name of their own. Parts of a destructured value are left out: taking one often means naming the others. */
function definitionsOf(source: ts.SourceFile): Local[] {
  const passedOn = new Set(source.statements.flatMap(statement => ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause && ts.isNamedExports(statement.exportClause) ? statement.exportClause.elements.map(item => (item.propertyName ?? item.name).text)
    : ts.isExportAssignment(statement) && ts.isIdentifier(statement.expression) ? [statement.expression.text] : []));
  return source.statements.flatMap(statement => {
    if (has(statement, ts.SyntaxKind.DeclareKeyword)) return [];
    const exported = has(statement, ts.SyntaxKind.ExportKeyword), local = (name: string, node: ts.Node, type = false): Local => ({ name, node, exported: exported || passedOn.has(name), type });
    if (ts.isVariableStatement(statement)) return statement.declarationList.declarations.flatMap(item => ts.isIdentifier(item.name) ? [local(item.name.text, item)] : []);
    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) return [local(statement.name.text, statement, true)];
    return (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) && statement.name ? [local(statement.name.text, statement)] : [];
  });
}
/** Modules that must load before this one, each with the names taken from it. `import type` disappears when the code is built. */
function loadsOf(source: ts.SourceFile): Array<{ specifier: string; line: number; names: string[] }> {
  return source.statements.flatMap(statement => {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement) || !statement.moduleSpecifier || !ts.isStringLiteralLike(statement.moduleSpecifier)) return [];
    const load = { specifier: statement.moduleSpecifier.text, line: source.getLineAndCharacterOfPosition(statement.moduleSpecifier.getStart(source)).line + 1 };
    if (ts.isExportDeclaration(statement)) {
      if (statement.isTypeOnly) return [];
      const clause = statement.exportClause;
      return [{ ...load, names: clause && ts.isNamedExports(clause) ? clause.elements.filter(item => !item.isTypeOnly).map(item => (item.propertyName ?? item.name).text) : ["*"] }].filter(item => item.names.length);
    }
    const clause = statement.importClause;
    if (!clause) return [{ ...load, names: [""] }];
    if (clause.isTypeOnly) return [];
    const names = [...(clause.name ? ["default"] : []), ...(!clause.namedBindings ? [] : ts.isNamespaceImport(clause.namedBindings) ? ["*"] : clause.namedBindings.elements.filter(item => !item.isTypeOnly).map(item => (item.propertyName ?? item.name).text))];
    return names.length ? [{ ...load, names }] : [];
  });
}
/** Functions and methods with their name and their code without comments and layout. */
function functionsOf(source: ts.SourceFile): Array<{ name: string; line: number; code: string }> {
  const printer = ts.createPrinter({ removeComments: true }), found: Array<{ name: string; line: number; code: string }> = [];
  const add = (name: string, node: ts.FunctionLikeDeclaration) => {
    if (!node.body || !ts.isBlock(node.body) || node.body.end - node.body.pos < SAME_LENGTH) return;
    const print = (part: ts.Node) => printer.printNode(ts.EmitHint.Unspecified, part, source).replace(/\s+/g, " ");
    const body = print(node.body);
    if (body.length >= SAME_LENGTH) found.push({ name, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, code: digest(`${has(node, ts.SyntaxKind.AsyncKeyword) ? "async " : ""}${node.asteriskToken ? "*" : ""}(${node.parameters.map(print).join(", ")}) ${body}`) });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) && node.name) add(node.name.text, node);
    else if (ts.isMethodDeclaration(node) && ts.isClassLike(node.parent)) add(`${node.parent.name?.text ?? "a class"}.${node.name.getText(source)}`, node);
    else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) add(node.name.text, node.initializer);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Groups of files that can all reach each other. */
function circles(edges: Map<string, Map<string, number>>): string[][] {
  const order = new Map<string, number>(), low = new Map<string, number>(), stack: string[] = [], waiting = new Set<string>(), found: string[][] = [];
  for (const root of edges.keys()) {
    if (order.has(root)) continue;
    const work = [{ id: root, targets: [...edges.get(root)!.keys()], next: 0 }];
    const enter = (id: string) => { order.set(id, order.size); low.set(id, order.get(id)!); stack.push(id); waiting.add(id); };
    enter(root);
    while (work.length) {
      const top = work[work.length - 1], target = top.targets[top.next];
      if (target !== undefined) {
        top.next += 1;
        if (!order.has(target)) { enter(target); work.push({ id: target, targets: [...(edges.get(target)?.keys() ?? [])], next: 0 }); }
        else if (waiting.has(target)) low.set(top.id, Math.min(low.get(top.id)!, order.get(target)!));
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent) low.set(parent.id, Math.min(low.get(parent.id)!, low.get(top.id)!));
      if (low.get(top.id) !== order.get(top.id)) continue;
      const group = stack.splice(stack.indexOf(top.id));
      group.forEach(id => waiting.delete(id));
      if (group.length > 1) found.push(group.sort());
    }
  }
  return found;
}
/** The shortest way from a file back to itself. */
function shortest(start: string, edges: Map<string, Map<string, number>>, inside: Set<string>): string[] {
  const from = new Map<string, string>(), queue = [start];
  for (const at of queue) for (const target of edges.get(at)?.keys() ?? []) {
    if (target === start) { const way = [at]; while (way[0] !== start) way.unshift(from.get(way[0])!); return way; }
    if (inside.has(target) && !from.has(target)) { from.set(target, at); queue.push(target); }
  }
  return [start];
}

/** Everything found, in the order of the files. Each finding is something to look at, not a proven fault. */
export function inspectCode(sources: SourceInput[], uses: UseGraph): InspectionFinding[] {
  const parsed = new Map(sources.filter(source => READ.test(source.path) && !/\.d\.[cm]?ts$/.test(source.path) && uses.follows(source.path)).sort((a, b) => a.path.localeCompare(b.path))
    .flatMap(({ path: file, content }): Array<[string, ts.SourceFile]> => unlessTooDeep(() => {
      const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true), walk = (node: ts.Node): void => ts.forEachChild(node, child => walk(child));
      walk(source); return [[file, source]];
    }, () => [])));
  const locals = new Map([...parsed].map(([file, source]) => [file, definitionsOf(source)])), found: InspectionFinding[] = [];
  const lineOf = (file: string, node: ts.Node) => { const source = parsed.get(file)!; return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1; };
  const note = (name: string, file: string, line: number, text: string) => { found.push({ name, level: "note", path: file, line, text }); };

  const open = uses.openFiles();
  for (const [file, list] of locals) {
    // Every script on a page shares its names with the others.
    if (!ts.isExternalModule(parsed.get(file)!)) continue;
    for (const { name, node, exported } of list) {
      if (name.startsWith("_") || uses.isUsed(file, name)) continue;
      if (!exported) note("Not used", file, lineOf(file, node), `Nothing in this file uses ${name}, and it is not exported.`);
      else if (!open.has(file) && !TEST.test(file)) note("Export not used here", file, lineOf(file, node), `No file on the map uses ${name}. Another project could, if this code is published.`);
    }
  }

  const types = new Set([...locals].flatMap(([file, list]) => list.filter(item => item.type && !list.some(other => other.name === item.name && !other.type)).map(item => `${file}\0${item.name}`)));
  const edges = new Map<string, Map<string, number>>();
  for (const [file, source] of parsed) {
    const loads = new Map<string, number>();
    for (const { specifier, line, names } of loadsOf(source)) {
      const target = uses.fileOf(file, { specifier, line });
      if (!target || !parsed.has(target) || loads.has(target)) continue;
      if (names.every(name => { const behind = name === "" || name === "*" ? [] : uses.behind(target, name); return behind.length && behind.every(id => types.has(id)); })) continue;
      loads.set(target, line);
    }
    edges.set(file, loads);
  }
  for (const group of circles(edges)) {
    const way = shortest(group[0], edges, new Set(group)), shown = way.slice(0, MAX_CIRCLE), more = group.length - way.length;
    note("Circular import", way[0], edges.get(way[0])!.get(way[1])!, `These files need each other to load: ${shown.join(", ")}${way.length > shown.length ? ` and ${way.length - shown.length} more` : ""}. That works only while none of them uses the others during loading.${more > 0 ? ` ${more} more file${more === 1 ? " is" : "s are"} caught in the same knot.` : ""}`);
  }

  const alike = new Map<string, Array<{ file: string; name: string; line: number }>>();
  for (const [file, source] of parsed) if (!TEST.test(file)) for (const { name, line, code } of functionsOf(source)) alike.set(code, [...(alike.get(code) ?? []), { file, name, line }]);
  for (const [first, ...others] of alike.values()) for (const other of others) note("Same code twice", other.file, other.line, `${other.name} is the same code as ${first.name} in ${first.file === other.file ? "this file" : first.file}, line ${first.line}. A fix in one is easily forgotten in the other.`);
  return found.sort((a, b) => a.path!.localeCompare(b.path!) || a.line! - b.line!);
}
