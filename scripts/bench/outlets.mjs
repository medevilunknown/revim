// Does Revim know at which routes a definition comes out? Usage: node scripts/bench/outlets.mjs <project folder>...
// The judge follows the uses that TypeScript's checker, Python's own parser, the Java compiler or Go's type checker reports, from the code that answers each route. It never runs the project's code.
import * as fs from "node:fs"; import * as path from "node:path"; import { execFileSync } from "node:child_process";
import { checkerRoutes, checkerUses, readProject, score } from "./truth.mjs"; import { analyzeSources } from "../../packages/analyzer/out/index.js";
const TEST = /(?:^|\/)(?:tests?|__tests__|testing|migrations|alembic|docs?|scripts?)\/|[._](?:test|spec)\.|_test\.go$|(?:^|\/)(?:test_|conftest)/, SKIPPED = /(?:^|\/)(?:node_modules|\.git|vendor|dist|build|\.venv)\//;
const PYTHON = `
import ast, json, os, sys
root, out = sys.argv[1], []
for path in json.load(sys.stdin):
    try: tree = ast.parse(open(os.path.join(root, path), "rb").read())
    except Exception: continue
    for node in tree.body:
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)): continue
        for item in node.decorator_list:
            if isinstance(item, ast.Call) and isinstance(item.func, ast.Attribute) and item.func.attr in ("get", "post", "put", "patch", "delete", "route") and item.args or isinstance(item, ast.Call) and isinstance(item.func, ast.Attribute) and item.func.attr in ("get", "post", "put", "patch", "delete") and any(word.arg == "path" for word in item.keywords):
                out.append({"id": f"{path}:{item.lineno}", "handlers": [f"{path}#{node.name}"], "hook": ast.unparse(item.func.value).split(".")[0], "path": path})
print(json.dumps(out))
`;
const run = (command, args, input) => execFileSync(command, args, { ...(input === undefined ? {} : { input }), encoding: "utf8", maxBuffer: 1 << 30, stdio: ["pipe", "pipe", "ignore"] });
function judge(root, language, files) {
  if (language === "ts") { const { sources, configs } = readProject(root); return { uses: checkerUses(root, sources, configs).uses, routes: checkerRoutes(root, sources, configs) }; }
  if (language === "py") return { uses: new Set(JSON.parse(run("python3", ["-I", path.join(import.meta.dirname, "python_truth.py"), root], JSON.stringify(files))).uses), routes: JSON.parse(run("python3", ["-I", "-c", PYTHON, root], JSON.stringify(files))) };
  const text = language === "java" ? run(process.env.JAVA ?? "java", [path.join(import.meta.dirname, "JavaTruth.java"), root], files.join("\n")) : run(process.env.GO ?? "go", ["run", path.join(import.meta.dirname, "GoTruth.go"), root], files.join("\n"));
  const uses = new Set(text.split("\n").filter(line => line && !/^(?:read|def|off|half|head|blind)\t/.test(line)).map(line => { const [from, part, to, target] = line.split("\t"); return `${from}${part ? `.${part}` : ""} > ${to}${target ? `.${target}` : ""}`; })), routes = [];
  for (const file of files) {
    const lines = fs.readFileSync(path.join(root, file), "utf8").split("\n");
    lines.forEach((line, at) => {
      if (language === "java" && /^\s*@(?:Get|Post|Put|Patch|Delete)Mapping\b|^\s*@RequestMapping\(.*\bmethod\s*=/.test(line)) {
        const type = lines.map(item => /^(?:public )?(?:final )?class (\w+)/.exec(item)?.[1]).find(Boolean), method = lines.slice(at + 1).map(item => /^\s+(?:public |private |protected )?[\w<>?,.@[\] ]+ (\w+)\(/.exec(item)?.[1]).find(Boolean);
        routes.push({ id: `${file}:${at + 1}`, handlers: [`${file}#${type}.${method}`] });
      }
      const call = language === "go" && /\.(?:GET|POST|PUT|PATCH|DELETE|HandleFunc|Get|Post|Put|Delete)\("[^"]*",\s*(?:\w+\.)?(\w+)\)/.exec(line);
      if (call) { const found = [...new Set([...uses].flatMap(use => use.split(" > ")))].filter(id => id.endsWith(`#${call[1]}`) || id.endsWith(`.${call[1]}`)), near = found.filter(id => path.dirname(id.split("#")[0]) === path.dirname(file)); routes.push({ id: `${file}:${at + 1}`, handlers: near.length ? near : found }); }
    });
  }
  return { uses, routes };
}
export function compareOutlets(root) {
  const files = fs.readdirSync(root, { recursive: true }).map(item => item.replaceAll("\\", "/")).filter(item => !SKIPPED.test(item)), count = kind => files.filter(item => kind.test(item) && !TEST.test(item)).length;
  const [language, pattern] = [["ts", /\.tsx?$/], ["py", /\.py$/], ["java", /\.java$/], ["go", /\.go$/]].sort((a, b) => count(b[1]) - count(a[1]))[process.env.SECOND ? 1 : 0], own = files.filter(item => pattern.test(item) && !/\.d\.ts$/.test(item) && fs.statSync(path.join(root, item)).isFile());
  const { uses, routes } = judge(root, language, own), usedBy = new Map();
  for (const use of uses) { const [from, to] = use.split(" > "); if (!usedBy.has(to)) usedBy.set(to, []); usedBy.get(to).push(from); }
  const configs = files.filter(item => /(?:^|\/)(?:package\.json|tsconfig[^/]*\.json|go\.mod|pyproject\.toml)$/.test(item)), read = list => list.map(item => ({ path: item, content: fs.readFileSync(path.join(root, item), "utf8") }));
  let graph; const began = performance.now(); analyzeSources("Benchmark", read(own), read(configs), { uses: value => { graph = value; } }); const readMs = performance.now() - began;
  // `""` and `"/"` registered for the same code are one address, which counts once. Two groups can both have a `""`: those are two.
  const known = new Map(), first = new Map(), handled = new Map(routes.map(route => [route.id, route.handlers.join()])); for (const { file, route } of graph.ways?.served ?? []) { const address = `${file} ${route.method} ${route.path} ${handled.get(`${file}:${route.line}`) ?? route.line}`; if (!first.has(address)) first.set(address, `${file}:${route.line}`); known.set(`${file}:${route.line}`, first.get(address)); }
  const asked = routes.filter(route => known.has(route.id)), hooks = new Set(routes.filter(route => route.hook).map(route => `${route.path}#${route.hook}`));
  // Which definitions are behind a route: everything that its handler uses, directly or not. What a route is hung on is not part of it.
  const truth = new Set(), found = new Set(), possible = new Set(), forward = new Map(); for (const use of uses) { const [from, to] = use.split(" > "); if (!forward.has(from)) forward.set(from, []); forward.get(from).push(to); }
  for (const route of asked) { const seen = new Set(route.handlers), queue = [...seen]; for (const at of queue) for (const next of forward.get(at) ?? []) if (!seen.has(next) && !hooks.has(next) && !next.endsWith("#")) { seen.add(next); queue.push(next); } for (const id of seen) if (!TEST.test(id)) truth.add(`${id} @ ${known.get(route.id)}`); }
  const judged = new Set(asked.map(route => route.id)), sameDepth = name => language === "java" || language === "go" ? name : name.split(".")[0];
  let asks = 0, slowest = 0, total = 0;
  for (const file of own) if (!TEST.test(file)) for (const name of graph.definedIn(file)) { const at = performance.now(), list = graph.outletsOf(file, name).outlets, took = performance.now() - at; asks += 1; total += took; slowest = Math.max(slowest, took); if (hooks.has(`${file}#${name}`)) continue; for (const outlet of list) if (judged.has(`${outlet.path}:${outlet.line}`)) (outlet.maybe ? possible : found).add(`${file}#${sameDepth(name)} @ ${known.get(`${outlet.path}:${outlet.line}`)}`); }
  const isType = id => language === "java" && !id.split(" @ ")[0].split("#")[1].includes("."), strip = set => new Set([...set].filter(id => !isType(id)));
  const a = strip(truth), b = strip(found), could = strip(possible); for (const id of b) could.delete(id);
  return { language, routes: routes.length, routesRead: asked.length, ...score(a, b), possible: could.size, possibleRight: [...could].filter(id => a.has(id)).length, readMs: Math.round(readMs), slowestMs: Math.round(slowest), averageMs: +(total / Math.max(1, asks)).toFixed(2), missed: [...a].filter(id => !b.has(id)), extra: [...b].filter(id => !a.has(id)) };
}
if (import.meta.filename === process.argv[1]) for (const folder of process.argv.slice(2)) {
  const { missed, extra, ...result } = compareOutlets(path.resolve(folder)), show = Number(process.env.SHOW ?? 0), some = list => list.filter((_, at) => at % Math.max(1, Math.floor(list.length / show)) === 0).slice(0, show);
  console.log(path.basename(folder), JSON.stringify(result));
  if (show) { console.log("missed", some(missed)); console.log("extra", some(extra)); }
}
