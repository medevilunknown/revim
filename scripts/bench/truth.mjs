// What uses what in a TypeScript project, according to TypeScript's own type checker. Revim's analyzer is not involved.
import ts from "typescript";
import * as fs from "node:fs";
import * as path from "node:path";

const SKIPPED = /^(?:node_modules|out|dist|build|coverage|\.git)$/;
/** The code of a project, and the settings that decide what an import means. */
export function readProject(root) {
  const sources = [], configs = [];
  const walk = folder => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(folder, entry.name), file = path.relative(root, full).split(path.sep).join("/");
      if (entry.isDirectory()) { if (!SKIPPED.test(entry.name)) walk(full); }
      else if (/\.(?:ts|tsx|mts|cts)$/.test(entry.name) && !/\.d\.[cm]?ts$/.test(entry.name)) sources.push({ path: file, content: fs.readFileSync(full, "utf8") });
      else if (/^(?:package|tsconfig[^/]*)\.json$/.test(entry.name)) configs.push({ path: file, content: fs.readFileSync(full, "utf8") });
    }
  };
  walk(root);
  return { sources, configs };
}

export const key = (file, name) => `${file}#${name}`;
/** Definitions at the top level of a file. A class counts as one, with everything inside it. */
const isTop = node => ts.isBindingElement(node) ? (() => { let at = node; while (ts.isBindingElement(at) || ts.isObjectBindingPattern(at) || ts.isArrayBindingPattern(at)) at = at.parent; return isTop(at); })() : ts.isVariableDeclaration(node) ? ts.isVariableStatement(node.parent.parent) && ts.isSourceFile(node.parent.parent.parent)
  : (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node)) && ts.isSourceFile(node.parent);
function bound(name) { return ts.isIdentifier(name) ? [name.text] : name.elements.flatMap(item => ts.isOmittedExpression(item) ? [] : bound(item.name)); }
/** The definitions a piece of code is part of. `const { a, b } = f()` is part of two. */
function ownersOf(node) {
  for (let at = node; at?.parent; at = at.parent) {
    if (ts.isVariableDeclaration(at) && isTop(at)) return bound(at.name);
    if (isTop(at) && !ts.isBindingElement(at) && at.name) return [at.name.text];
    if (ts.isSourceFile(at.parent) && ts.isModuleDeclaration(at)) return [at.name.text];
    if (ts.isSourceFile(at.parent) && (ts.isExportAssignment(at) || ts.isFunctionDeclaration(at) || ts.isClassDeclaration(at))) return ["default"];
  }
  return [""];
}
/**
 * Finds imports as TypeScript does, with the settings nearest to each file. A package of the same repository normally
 * needs its built files. Its manifest says which source they come from, or else src/index is taken.
 */
function resolver(root, known, configs) {
  const packages = configs.filter(file => path.posix.basename(file.path) === "package.json").flatMap(file => {
    try { const { name, exports } = JSON.parse(file.content); return name ? [{ name, exports, folder: path.posix.dirname(file.path) }] : []; } catch { return []; }
  });
  const settings = new Map(), inside = file => path.relative(root, file).split(path.sep).join("/");
  const optionsFor = folder => {
    if (!settings.has(folder)) {
      const own = path.join(folder, "tsconfig.json"), parent = path.dirname(folder);
      const read = ts.sys.fileExists(own) ? ts.parseJsonConfigFileContent(ts.readConfigFile(own, ts.sys.readFile).config, { ...ts.sys, readDirectory: () => [] }, folder).options : folder === root || parent === folder ? {} : optionsFor(parent);
      settings.set(folder, { ...read, moduleResolution: 100, module: 99, allowImportingTsExtensions: true, jsx: 1 });
    }
    return settings.get(folder);
  };
  const strings = value => typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
  const first = (folder, ways) => ways.map(way => path.posix.join(folder, way)).find(file => known.has(file));
  const sibling = specifier => {
    const own = packages.find(item => specifier === item.name || specifier.startsWith(`${item.name}/`));
    if (!own) return undefined;
    const rest = specifier.slice(own.name.length + 1), stated = own.exports?.[rest ? `./${rest}` : "."];
    return { found: first(own.folder, [...strings(stated), ...(rest ? [`src/${rest}.ts`, `src/${rest}/index.ts`] : ["src/index.ts"])]) };
  };
  return (specifier, file) => {
    const { resolvedModule } = ts.resolveModuleName(specifier, file, optionsFor(path.dirname(file)), ts.sys);
    if (resolvedModule && known.has(inside(resolvedModule.resolvedFileName))) return { resolvedModule };
    const own = sibling(specifier);
    if (!own) return { resolvedModule };
    return own.found ? { resolvedModule: { resolvedFileName: path.join(root, own.found), extension: path.extname(own.found), isExternalLibraryImport: false } } : { resolvedModule: undefined, unread: true };
  };
}

/** Definitions that TypeScript's own `noUnusedLocals` reports, and files that load each other in the JavaScript it writes. */
export function checkerProblems(root, sources, configs = []) {
  const files = sources.map(source => path.join(root, source.path)), known = new Set(sources.map(source => source.path)), resolve = resolver(root, known, configs), inside = file => path.relative(root, file).split(path.sep).join("/");
  const options = { target: 99, module: 99, moduleResolution: 100, jsx: 1, noLib: true, types: [], skipLibCheck: true, noUnusedLocals: true, outDir: path.join(root, "__out__"), rootDir: root };
  const host = { ...ts.createCompilerHost(options, true), resolveModuleNameLiterals: (names, file) => names.map(name => resolve(name.text, file)) };
  const program = ts.createProgram(files, options, host), unused = new Set(), loads = new Map();
  for (const { path: file } of sources) {
    const source = program.getSourceFile(path.join(root, file));
    for (const item of program.getSemanticDiagnostics(source)) if ([6133, 6196].includes(item.code)) {
      let node = source; for (let next = node; next; next = ts.forEachChild(node, child => child.pos <= item.start && item.start < child.end ? child : undefined)) node = next;
      const owner = ts.isIdentifier(node) ? node.parent : ts.isVariableStatement(node) ? node.declarationList.declarations[0] : node;
      if (isTop(owner) && !ts.isBindingElement(owner) && owner.name && ts.isIdentifier(owner.name)) unused.add(key(file, owner.name.text));
    }
    const targets = new Set();
    program.emit(source, (name, text) => {
      if (!/\.[cm]?jsx?$/.test(name)) return;
      for (const statement of ts.createSourceFile(name, text, 99).statements) if ((ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) && statement.moduleSpecifier) {
        const { resolvedModule } = resolve(statement.moduleSpecifier.text, path.join(root, file)), target = resolvedModule && inside(resolvedModule.resolvedFileName);
        if (known.has(target) && target !== file) targets.add(target);
      }
    });
    loads.set(file, targets);
  }
  const reach = start => { const seen = new Set(), queue = [start]; for (const at of queue) for (const target of loads.get(at) ?? []) if (!seen.has(target)) { seen.add(target); queue.push(target); } return seen; };
  const reached = new Map([...loads.keys()].map(file => [file, reach(file)]));
  const knots = new Set([...reached].filter(([file, all]) => all.has(file)).map(([file, all]) => [...all].filter(other => reached.get(other).has(file)).sort().join(", ")));
  return { unused, knots };
}

/** Direct uses between top-level definitions as `file#name > file#name`, and the place of every definition. */
export function checkerUses(root, sources, configs = []) {
  const files = sources.map(source => path.join(root, source.path)), known = new Set(sources.map(source => source.path)), resolve = resolver(root, known, configs);
  const options = { target: 99, module: 99, moduleResolution: 100, jsx: 1, allowImportingTsExtensions: true, noLib: true, types: [], skipLibCheck: true, noEmit: true }, unread = new Set();
  const host = { ...ts.createCompilerHost(options, true), resolveModuleNameLiterals: (names, file) => names.map(name => {
    const found = resolve(name.text, file);
    // The checker cannot tell what is used from here, so nobody is judged on it.
    if (found.unread) unread.add(path.relative(root, file).split(path.sep).join("/"));
    return found;
  }) };
  const program = ts.createProgram(files, options, host), checker = program.getTypeChecker(), uses = new Set(), definitions = new Map();
  for (const { path: file } of sources) {
    const source = program.getSourceFile(path.join(root, file));
    const visit = node => {
      if (ts.isExportDeclaration(node) || ts.isExportAssignment(node) && ts.isIdentifier(node.expression)) return;
      if (ts.isImportDeclaration(node)) return;
      if (isTop(node) && node.name && ts.isIdentifier(node.name)) { const id = key(file, node.name.text); if (!definitions.has(id)) definitions.set(id, { file, name: node.name.text, start: node.getStart(source), end: node.end, kind: ts.SyntaxKind[node.kind], line: source.getLineAndCharacterOfPosition(node.name.getStart(source)).line + 1 }); }
      if (ts.isIdentifier(node)) {
        let symbol = ts.isShorthandPropertyAssignment(node.parent) ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);
        if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
        for (const declared of symbol?.declarations ?? []) {
          const target = path.relative(root, declared.getSourceFile().fileName).split(path.sep).join("/");
          if (!known.has(target) || !isTop(declared) || !declared.name || !ts.isIdentifier(declared.name)) continue;
          const to = key(target, declared.name.text);
          for (const owner of ownersOf(node)) if (key(file, owner) !== to) uses.add(`${key(file, owner)} > ${to}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return { uses, definitions, unread };
}

/** Definitions that a file imports or passes on by name, used or not, as `file# > file#name`. */
export function mentions(root, sources, configs = []) {
  const known = new Set(sources.map(source => source.path)), resolve = resolver(root, known, configs), found = new Set();
  const options = { target: 99, module: 99, moduleResolution: 100, jsx: 1, allowImportingTsExtensions: true, noLib: true, types: [], skipLibCheck: true, noEmit: true };
  const host = { ...ts.createCompilerHost(options, true), resolveModuleNameLiterals: (names, file) => names.map(name => resolve(name.text, file)) };
  const program = ts.createProgram(sources.map(source => path.join(root, source.path)), options, host), checker = program.getTypeChecker();
  for (const { path: file } of sources) {
    const visit = node => {
      if (ts.isIdentifier(node) && (ts.isImportSpecifier(node.parent) || ts.isExportSpecifier(node.parent) || ts.isImportClause(node.parent) || ts.isExportAssignment(node.parent))) {
        let symbol = ts.isExportSpecifier(node.parent) ? checker.getExportSpecifierLocalTargetSymbol(node.parent) : checker.getSymbolAtLocation(node);
        if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
        for (const declared of symbol?.declarations ?? []) {
          const target = path.relative(root, declared.getSourceFile().fileName).split(path.sep).join("/");
          if (known.has(target) && target !== file && isTop(declared) && declared.name && ts.isIdentifier(declared.name)) found.add(`${key(file, "")} > ${key(target, declared.name.text)}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(program.getSourceFile(path.join(root, file)));
  }
  return found;
}

/** Everything that uses one definition, directly or through others. */
export function usersThrough(uses) {
  const usedBy = new Map();
  for (const use of uses) { const [from, to] = use.split(" > "); usedBy.set(to, [...(usedBy.get(to) ?? []), from]); }
  return start => {
    const found = new Set([start]), queue = [start];
    for (const at of queue) for (const user of usedBy.get(at) ?? []) if (!found.has(user)) { found.add(user); queue.push(user); }
    found.delete(start);
    return found;
  };
}

/** How two sets agree. Nothing to find gives no score instead of a perfect one. */
export function score(expected, found) {
  const right = [...found].filter(item => expected.has(item)).length;
  return { expected: expected.size, found: found.size, right, precision: found.size ? right / found.size : null, recall: expected.size ? right / expected.size : null };
}

/** Every `something.get("/path", …)` with the top-level definitions that its other arguments name, according to the checker. */
export function checkerRoutes(root, sources, configs = []) {
  const files = sources.map(source => path.join(root, source.path)), known = new Set(sources.map(source => source.path)), resolve = resolver(root, known, configs), inside = file => path.relative(root, file).split(path.sep).join("/");
  const options = { target: 99, module: 99, moduleResolution: 100, jsx: 1, allowImportingTsExtensions: true, noLib: true, types: [], skipLibCheck: true, noEmit: true };
  const program = ts.createProgram(files, options, { ...ts.createCompilerHost(options, true), resolveModuleNameLiterals: (names, file) => names.map(name => resolve(name.text, file)) }), checker = program.getTypeChecker(), routes = [];
  for (const { path: file } of sources) {
    const source = program.getSourceFile(path.join(root, file));
    const visit = node => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && /^(?:get|post|put|patch|delete)$/.test(node.expression.name.text) && node.arguments.length > 1 && ts.isStringLiteralLike(node.arguments[0]) && node.arguments[0].text.startsWith("/") && /^(?:app|router|route|server)$/i.test(node.expression.expression.getText(source))) {
        const handlers = new Set(), look = inner => {
          if (ts.isIdentifier(inner)) {
            let symbol = checker.getSymbolAtLocation(inner);
            if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
            for (const declared of symbol?.declarations ?? []) for (const name of ownersOf(declared) ?? []) if (name && isTop(declared)) handlers.add(key(inside(declared.getSourceFile().fileName), name));
          }
          ts.forEachChild(inner, look);
        };
        node.arguments.slice(1).forEach(look);
        routes.push({ id: `${file}:${source.getLineAndCharacterOfPosition(node.expression.getEnd()).line + 1}`, handlers: [...handlers] });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return routes;
}
