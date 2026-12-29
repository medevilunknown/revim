// RB-06 on real projects: one small random change at a time, where the right answer is known because this script made it.
// Usage: node scripts/bench/mutations.mjs <folder>...   COUNT=200 changes of each sort and project, SHOW=5 misses of each sort.
import * as fs from "node:fs"; import * as path from "node:path"; import ts from "typescript";
import { codeChanges, isGeneratedCode, isIgnoredPath } from "../../packages/analyzer/out/index.js";
import { commitOf } from "./uses.mjs";

const LOCKS = /(?:^|\/)(?:package-lock|npm-shrinkwrap|deno|bun|composer|pnpm-lock|yarn)\b[^/]*\.(?:json|ya?ml|lock)$/;
function random(seed) { let state = seed; return () => { state = (state * 48271) % 2147483647; return state / 2147483647; }; }
const pick = (items, count, next) => items.map(item => [next(), item]).sort((a, b) => a[0] - b[0]).slice(0, count).map(([, item]) => item);

const FLIP = { "<": "<=", "<=": "<", ">": ">=", ">=": ">", "===": "!==", "!==": "===", "==": "!=", "!=": "==", "&&": "||", "||": "&&" };
/** Every place in a file that could be changed: what stands there, and what will. */
function places(file, content) {
  const found = [], json = file.endsWith(".json"), source = json ? ts.parseJsonText(file, content) : ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, /x$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  if (source.parseDiagnostics.length) return found;
  const add = (sort, node, after, before = node.getText(source)) => found.push({ sort, file, start: node.getStart(source), end: node.end, before, after });
  const visit = node => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (json && ts.isPropertyAssignment(node)) { visit(node.initializer); return; }
    const name = json ? "JSON " : "";
    if (!json && node.parent?.name === node && ts.isLiteralExpression(node)) return;
    if (ts.isNumericLiteral(node) && /^\d+$/.test(node.getText(source))) add(`${name}number`, node, String(Number(node.text) + 3));
    else if (ts.isStringLiteral(node) && node.text && (json || node.parent.name !== node)) add(`${name}text`, node, `${node.getText(source).slice(0, -1)}zq${node.getText(source).at(-1)}`);
    else if (node.kind === ts.SyntaxKind.TrueKeyword) add(`${name}switch`, node, "false");
    else if (node.kind === ts.SyntaxKind.FalseKeyword) add(`${name}switch`, node, "true");
    else if (ts.isBinaryExpression(node) && FLIP[node.operatorToken.getText(source)]) add("condition", node.operatorToken, FLIP[node.operatorToken.getText(source)]);
    else if (ts.isAwaitExpression(node)) add("await removed", node, node.expression.getText(source));
    // A test that checks an exact result, and then only that there is one.
    if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression) && ts.isPropertyAccessExpression(node.expression.expression)) {
      const call = node.expression, target = call.expression.expression.getText(source), method = call.expression.name.text;
      if (/^expect\(/.test(target) && /^(?:toBe|toEqual|toStrictEqual)$/.test(method) && call.arguments.length === 1) add("weaker test", call, `${target}.toBeDefined()`);
      if (/^assert/.test(target) && /^(?:equal|deepEqual|strictEqual)$/.test(method) && call.arguments.length >= 2) add("weaker test", call, `${target}.ok(${call.arguments[0].getText(source)})`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source); return found;
}
function yamlPlaces(file, content) {
  const found = []; let at = 0;
  for (const line of content.split("\n")) {
    const match = /^(\s*(?:- +)?["']?[\w./-]+["']?: +)([^\s#|>{}[\]&*!"',][^#"'{}[\],]*?)\s*$/.exec(line);
    if (match) { const value = match[2], start = at + match[1].length; found.push({ sort: `YAML ${/^\d+$/.test(value) ? "number" : /^(?:true|false)$/.test(value) ? "switch" : "text"}`, file, start, end: start + value.length, before: value, after: /^\d+$/.test(value) ? String(Number(value) + 3) : value === "true" ? "false" : value === "false" ? "true" : `${value}zq` }); }
    at += line.length + 1;
  }
  return found;
}
const bare = text => text.replace(/^["'`]|["'`]$/g, "");
export function compareMutations(root, count = 200, seed = 20261229) {
  const files = fs.readdirSync(root, { recursive: true }).map(item => item.replaceAll("\\", "/")).filter(item => !isIgnoredPath(item) && !LOCKS.test(item) && /\.(?:[cm]?[jt]sx?|json|ya?ml)$/.test(item) && !/\.d\.ts$/.test(item) && fs.statSync(path.join(root, item)).isFile()).sort();
  const texts = new Map(files.map(item => [item, fs.readFileSync(path.join(root, item), "utf8")]).filter(([item, text]) => text.length < 500_000 && !isGeneratedCode(item, text))), next = random(seed), bySort = new Map();
  for (const [file, content] of texts) for (const place of (/\.ya?ml$/.test(file) ? yamlPlaces : places)(file, content)) { const list = bySort.get(place.sort); if (list) list.push(place); else bySort.set(place.sort, [place]); }
  const sorts = {}, misses = [];
  for (const [sort, list] of [...bySort].sort()) {
    const result = sorts[sort] = { changes: 0, named: 0, alone: 0 };
    for (const place of pick(list, count, next)) {
      const content = texts.get(place.file), after = content.slice(0, place.start) + place.after + content.slice(place.end), said = codeChanges(place.file, content, after), line = content.slice(0, place.start).split("\n").length;
      // Old and new have to be shown together. For something that looks secret Revim only says that it changed.
      const has = (text, wanted) => text !== undefined && text.replace(/\s+/g, "").includes(bare(wanted).replace(/\\(?=")/g, "").replace(/\s+/g, "").slice(0, 60)), whole = sort === "weaker test" || sort === "await removed";
      const named = said.some(item => item.secret ? Math.abs(item.line - line) < 3 : whole ? item.before !== undefined && item.after !== undefined && item.before !== item.after : has(item.before, place.before) && has(item.after, place.after) || /…/.test(item.before ?? "") && item.after?.includes(bare(place.after).slice(-6)));
      result.changes += 1; if (named) result.named += 1; if (named && said.length === 1) result.alone += 1;
      if (!named) misses.push({ sort, file: place.file, line, before: place.before.slice(0, 80), after: place.after.slice(0, 80), said: said.slice(0, 2) });
    }
  }
  // Written again by TypeScript's own printer, or by JSON.stringify: other spacing and quotes, the same meaning.
  const same = { files: 0, falseAlarms: 0, wrong: [] };
  for (const file of pick([...texts.keys()].filter(item => /\.(?:tsx?|json)$/.test(item)), count, next)) {
    const content = texts.get(file); let again;
    if (file.endsWith(".json")) { try { again = JSON.stringify(JSON.parse(content), null, 7); } catch { continue; } }
    else { const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true); if (source.parseDiagnostics.length) continue; again = ts.createPrinter({ removeComments: true }).printFile(source); }
    same.files += 1; const said = codeChanges(file, content, again); if (said.length) { same.falseAlarms += 1; same.wrong.push({ file, said: said.slice(0, 2) }); }
  }
  return { sorts, same, misses };
}
if (import.meta.filename === process.argv[1]) {
  const total = {}, show = Number(process.env.SHOW ?? 0), projects = [];
  for (const folder of process.argv.slice(2)) {
    const root = path.resolve(folder), { sorts, same, misses } = compareMutations(root, Number(process.env.COUNT ?? 200));
    for (const [sort, item] of Object.entries(sorts)) { const sum = total[sort] ??= { changes: 0, named: 0, alone: 0 }; for (const key of Object.keys(sum)) sum[key] += item[key]; }
    projects.push({ project: path.basename(root), commit: commitOf(root), sorts, same: { files: same.files, falseAlarms: same.falseAlarms } });
    console.log(path.basename(root), "rewritten", same.files, "false alarms", same.falseAlarms);
    if (show) { for (const sort of Object.keys(sorts)) console.dir(misses.filter(item => item.sort === sort).slice(0, show), { depth: 5 }); console.dir(same.wrong.slice(0, show), { depth: 4 }); }
  }
  console.table(Object.fromEntries(Object.entries(total).sort().map(([sort, item]) => [sort, { ...item, percent: (item.named / item.changes * 100).toFixed(1) }])));
  const all = Object.values(total).reduce((sum, item) => ({ changes: sum.changes + item.changes, named: sum.named + item.named }), { changes: 0, named: 0 });
  console.log("all", all.named, "of", all.changes, (all.named / all.changes * 100).toFixed(2), "%");
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, `${JSON.stringify({ schemaVersion: 1, projects, total }, null, 2)}\n`);
}
