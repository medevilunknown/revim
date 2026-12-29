// Runs the bundled command line on a real Git repository.
require("./support/home.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const cli = path.join(__dirname, "..", "out", "revim.cjs");
const run = (cwd, ...args) => { const result = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" }); return { ...result, all: result.stdout + result.stderr }; };

function project(t) {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-git-")));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true }); fs.writeFileSync(path.join(folder, file), text); };
  const git = (...args) => { const result = spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd: folder, encoding: "utf8" }); assert.equal(result.status, 0, result.stderr); };
  write("src/pay.ts", "export function pay(total: number) { return total; }\n");
  write("src/shop é.ts", 'import { pay } from "./pay";\nexport const buy = () => pay(1);\n');
  git("init", "-q"); git("add", "-A"); git("commit", "-qm", "First");
  return { folder, write, git };
}

test("changes compares files on disk with a commit and leaves the repository alone", t => {
  const { folder, write, git } = project(t);
  assert.match(run(folder, "changes").stdout, /Nothing changed that Revim can see/);
  write("src/pay.ts", "export function pay(total: number) { return total * 2; }\n");
  const found = run(folder, "changes");
  assert.match(found.stdout, /Since [\da-f]{9} \(First\)/);
  assert.match(found.stdout, /src\/pay\.ts: Code changed inside pay/);
  assert.match(found.stdout, /shop é\.ts/);
  assert.deepEqual(fs.readdirSync(folder).sort(), [".git", "src"]);
  git("commit", "-qam", "Second");
  const json = JSON.parse(run(folder, "changes", "--since", "HEAD~1", "--until", "HEAD", "--json").stdout);
  assert.equal(json.to.subject, "Second");
  assert.equal(json.changeset.counts.logic, 1);
});
test("changes show old and new values and who uses them, and an AI question gets no code", t => {
  const { folder, write } = project(t);
  write("src/pay.ts", "export function pay(total: number) { if (total > 5) return 0; return total * 1.2; }\n");
  const found = run(folder, "changes").stdout;
  assert.match(found, /pay, .*total \* 1\.2/); assert.match(found, /Used by buy in src\/shop é\.ts/);
  const asked = spawnSync(process.execPath, [cli, "bridge", folder, "changes"], { encoding: "utf8", input: "{}" });
  assert.match(asked.stdout, /Code changed inside pay/); assert.doesNotMatch(asked.stdout, /1\.2|total/);
});
test("a review names what a change took away, and --strict ends with an error", t => {
  const { folder, write, git } = project(t);
  write("src/order.ts", 'export function cancel(user: { isAdmin: boolean }, order: { drop(): void }) {\n  if (!user.isAdmin) throw new Error("no");\n  order.drop();\n}\n'); git("add", "-A"); git("commit", "-qm", "Orders");
  assert.match(run(folder, "review").stdout, /Nothing stood out\.[\s\S]*does not mean that the change is right/); assert.equal(run(folder, "review", "--strict").status, 0);
  write("src/order.ts", "export function cancel(user: { isAdmin: boolean }, order: { drop(): void }) {\n  order.drop();\n}\n");
  const found = run(folder, "review"); assert.equal(found.status, 0); assert.match(found.stdout, /Look at this first:[\s\S]*A check was taken out \(src\/order\.ts, line 2 before the change\)[\s\S]*Before: if \(!user\.isAdmin\)/);
  assert.equal(run(folder, "review", "--strict").status, 1);
  assert.deepEqual(JSON.parse(run(folder, "review", "--json").stdout).findings.map(item => [item.rule, item.nodeId]), [["guard-removed", "file:src/order.ts"]]);
});
test("a revision cannot smuggle in an option, and a project's Git settings cannot start a program", t => {
  const { folder, git } = project(t);
  assert.match(run(folder, "changes", "--since", "--output=stolen").all, /Not a revision name/);
  assert.match(run(folder, "changes", "--since", "nowhere").all, /does not know the revision/);
  const marker = path.join(folder, "ran");
  git("config", "core.fsmonitor", `touch ${marker}; false`);
  assert.equal(run(folder, "changes").status, 0);
  assert.equal(fs.existsSync(marker), false);
});
test("a folder without Git says so", t => {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-nogit-")));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.writeFileSync(path.join(folder, "a.ts"), "export const a = 1;\n");
  assert.match(run(folder, "changes").all, /not in a Git repository/);
});
test("a report is placed on the map, reaches the agent context, and stays out of Git", t => {
  const { folder, write } = project(t);
  assert.equal(run(folder).status, 0);
  write("crash.log", `TypeError: no total\n    at pay (${folder}/src/pay.ts:1:50)\n    at Module._compile (node:internal/modules:1:1)\n`);
  assert.match(run(folder, "import", "crash.log").stdout, /Stack trace: 1 results, 1 placed on the map/);
  assert.equal(fs.readFileSync(path.join(folder, ".revim", ".gitignore"), "utf8"), "*\n");
  const context = run(folder, "context", "pay", "--intent", "fix");
  assert.match(context.stdout, /Known problems\n- src\/pay\.ts:1: Stack trace: TypeError/);
  assert.match(context.stderr, /characters/);
  assert.match(run(folder, "context", "src/none.ts").all, /not on the map/);
});
test("the editor's requests are answered as JSON and refused with a reason", t => {
  const { folder, write } = project(t);
  const ask = (action, input = {}) => { const result = spawnSync(process.execPath, [cli, "bridge", folder, action], { input: JSON.stringify({ map: "architecture.revim", ...input }), encoding: "utf8" }); return { status: result.status, error: result.stderr, value: result.status === 0 ? JSON.parse(result.stdout) : undefined }; };
  assert.equal(run(folder).status, 0);
  assert.deepEqual(ask("records").value, { tasks: [], missingTasks: 0, findings: [], runs: [] });
  write("src/new.ts", "export const fresh = 1;\n");
  const baseline = ask("baseline").value;
  assert.match(baseline.label, /^[\da-f]{7} First$/);
  assert.ok(baseline.nodes.some(node => node.id === "file:src/pay.ts") && !baseline.nodes.some(node => node.id === "file:src/new.ts"));
  assert.match(ask("baseline", { since: "--upload-pack=x" }).error, /Not a revision name/);
  const tools = ask("tools").value;
  assert.ok(tools.statuses.length > 40 && tools.presets.some(preset => preset.id === "checks-only"));
  ask("select", { references: ["revim:part/file:src/pay.ts"], objective: "Explain" });
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder, ".revim/selection.json"), "utf8")).objective, "Explain");
  assert.match(ask("select", { references: [] }).error, /Select 1 to 50 parts/);
  assert.match(ask("harness", { preset: "nope" }).error, /Choose from/);
  assert.match(ask("anything").error, /Unknown request/);
});
test("the tool registry that ships is complete and up to date", () => {
  const checked = spawnSync(process.execPath, [path.join(__dirname, "../../../scripts/registry.mjs"), "--check"], { encoding: "utf8" });
  assert.equal(checked.status, 0, checked.stderr);
});
test("work in the chat is recorded with what it changed, without writing the map", t => {
  const { folder, write } = project(t);
  const ask = (action, input = {}) => { const result = spawnSync(process.execPath, [cli, "bridge", folder, action], { input: JSON.stringify({ map: "architecture.revim", ...input }), encoding: "utf8" }); assert.equal(result.status, 0, result.stderr); return JSON.parse(result.stdout); };
  assert.equal(run(folder).status, 0);
  const report = { agent: "Claude Code", models: ["m"], mode: "manual", state: "finished", startedAt: "2026-12-28T12:00:00.000Z", seconds: 3, tools: { Edit: 1 }, read: [], edited: ["src/pay.ts"], commands: [], failed: 0, helperSteps: 0, permissions: { asked: 1, allowed: 1, refused: 0 } };
  const { id } = ask("work-start", { request: "Charge\ntwice" });
  const map = fs.readFileSync(path.join(folder, "architecture.revim"), "utf8");
  write("src/pay.ts", "export function pay(total: number) { return total * 2; }\n");
  const { lines } = ask("work-finish", { id, report, nodeId: "file:src/shop é.ts" });
  assert.match(lines[0], /^src\/pay\.ts: .*pay/); assert.match(lines.at(-1), /^Nothing changed in shop é\.ts, which you selected/);
  assert.equal(fs.readFileSync(path.join(folder, "architecture.revim"), "utf8"), map);
  const [task] = ask("records").tasks;
  assert.deepEqual([task.title, task.request, task.author, task.report.tools], ["Charge twice", "Charge\ntwice", "Claude Code", { Edit: 1 }]);
  assert.equal(task.changeset.files, 1);
  const never = ask("work-start", { request: "Never began" });
  ask("work-drop", { id: never.id });
  assert.deepEqual(ask("records").tasks.map(item => item.title), ["Charge twice"]);
  assert.deepEqual(fs.readdirSync(path.join(folder, ".revim")).filter(name => name.startsWith("before-")), []);
  const second = ask("work-start", { request: "What is this?" });
  assert.deepEqual(ask("work-finish", { id: second.id, report: { ...report, edited: [], tools: { Read: 1 } } }).lines, ["The code is the same as before."]);
});
test("changes name values in plain settings files, without putting them on the map", t => {
  const { folder, write, git } = project(t);
  write("config/app.json", '{ "limits": { "retries": 3 }, "db": { "password": "hunter2" } }\n'); write("deploy.yaml", "spec:\n  replicas: 3\n"); write("old.json", '{ "a": 1 }\n');
  write(".gitignore", "local.json\n"); git("add", "-A"); git("commit", "-qm", "Settings");
  assert.match(run(folder, "changes").stdout, /Nothing changed that Revim can see/);
  write("config/app.json", '{\n  "db": { "password": "hunter3" },\n  "limits": { "retries": 9 }\n}\n'); write("deploy.yaml", "spec:\n  replicas: 1\n"); write("new.yml", "a: 1\n"); write("local.json", '{ "mine": 1 }\n');
  fs.rmSync(path.join(folder, "old.json")); write("package-lock.json", "{}\n");
  const found = run(folder, "changes").stdout;
  assert.match(found, /Settings and data files: /);
  assert.match(found, /config\/app\.json: .*2 values changed: .*limits\.retries/);
  assert.match(found, /limits\.retries: 3 → 9 \(3 times as much\)/);
  assert.match(found, /spec\.replicas: 3 → 1/);
  assert.match(found, /new\.yml: New file/); assert.match(found, /old\.json: File removed/);
  assert.doesNotMatch(found, /hunter|local\.json|package-lock/);
  const json = JSON.parse(run(folder, "changes", "--json").stdout);
  assert.equal(json.changeset.files, 4);
  git("add", "-A"); git("commit", "-qm", "Next");
  assert.match(run(folder, "changes", "--since", "HEAD~1", "--until", "HEAD").stdout, /spec\.replicas: 3 → 1/);
  assert.equal(run(folder).status, 0);
  assert.doesNotMatch(fs.readFileSync(path.join(folder, "architecture.revim"), "utf8"), /app\.json|deploy\.yaml/);
});
test("an agent's task shows the settings it changed, and not those changed before it", t => {
  const { folder, write, git } = project(t);
  write("a.json", '{ "x": 1 }\n'); write("b.json", '{ "y": 1 }\n'); git("add", "-A"); git("commit", "-qm", "Settings");
  assert.equal(run(folder).status, 0);
  const ask = (action, input = {}) => JSON.parse(spawnSync(process.execPath, [cli, "bridge", folder, action], { input: JSON.stringify({ map: "architecture.revim", ...input }), encoding: "utf8" }).stdout);
  write("a.json", '{ "x": 2 }\n');
  const { id } = ask("work-start", { request: "More y" });
  write("b.json", '{ "y": 5 }\n');
  ask("work-finish", { id, report: { summary: "Done", tools: [], files: [], commands: [], denied: [] } });
  const text = JSON.stringify(ask("records").tasks.at(-1).changeset);
  assert.match(text, /"name":"y","before":"1","after":"5"/); assert.doesNotMatch(text, /a\.json/);
});
test("a coverage report made by Node says which changed lines ran, until the code changes again", t => {
  const { folder, write, git } = project(t);
  write("src/price.js", "exports.price = total => {\n  return total;\n};\n"); write("src/tax.js", "exports.tax = total => total;\n");
  // It has no name or folder of a test, so Revim cannot know that it is one.
  write("check/start.js", "const { price } = require('../src/price.js');\nif (price(1) !== 1) process.exit(1);\n");
  git("add", "-A"); git("commit", "-qm", "Prices");
  write("src/price.js", "exports.price = total => {\n  if (total > 100) {\n    return total * 0.9;\n  }\n  return total;\n};\nexports.other = 1;\n"); write("src/tax.js", "exports.tax = total => total * 2;\n");
  assert.match(run(folder, "changes").stdout, /No test found for: .*src\/price\.js/);
  assert.equal(run(folder, "scan").status, 0);
  const made = spawnSync(process.execPath, ["--test", "--experimental-test-coverage", "--test-reporter=lcov", "--test-reporter-destination=lcov.info", "check/start.js"], { cwd: folder, encoding: "utf8", env: Object.fromEntries(Object.entries(process.env).filter(([name]) => name !== "NODE_TEST_CONTEXT")) });
  assert.match(fs.readFileSync(path.join(folder, "lcov.info"), "utf8"), /SF:.*price\.js/, made.stdout + made.stderr);
  const imported = run(folder, "import", "lcov.info");
  assert.match(imported.stdout, /LCOV coverage: \d files? placed/, imported.all); assert.doesNotMatch(imported.stdout, /Out of date/);
  const said = run(folder, "changes").stdout;
  assert.match(said, /Changed lines that ran in the imported test run: 2 of 3\. Not run:\n {2}src\/price\.js, line 3/, said);
  assert.match(said, /No test found for: src\/tax\.js/); assert.match(said, /does not mean that a test checks it/);
  const { ran } = JSON.parse(run(folder, "changes", "--json").stdout).changeset;
  assert.deepEqual([ran.files, ran.outdated], [[{ nodeId: "file:src/price.js", lines: 3, missed: [[3, 3]] }], []]);
  // A comment moves the lines, although it changes no code.
  write("src/price.js", `// New\n${fs.readFileSync(path.join(folder, "src/price.js"), "utf8")}`);
  const later = run(folder, "changes").stdout;
  assert.match(later, /out of date for src\/price\.js/); assert.doesNotMatch(later, /Changed lines that ran/); assert.match(later, /No test found for: .*src\/price\.js/);
  fs.utimesSync(path.join(folder, "lcov.info"), new Date(2020, 1, 1), new Date(2020, 1, 1));
  assert.match(run(folder, "import", "lcov.info").stdout, /Out of date, because they changed after the report was written: .*src\/price\.js/);
  assert.match(run(folder, "changes").stdout, /out of date for src\/price\.js/, "an old report is not taken for the new text");
  fs.writeFileSync(path.join(folder, ".revim", "coverage.json"), '[null, 1, {"path": "src/price.js", "lines": "x"}]');
  assert.equal(run(folder, "changes").status, 0, "a damaged record is left out");
});
