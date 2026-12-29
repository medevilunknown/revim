// Talks to the bundled server exactly as a coding agent does: a child process, JSON-RPC lines on stdin and stdout.
require("./support/home.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");
const { spawn, spawnSync } = require("node:child_process");
const { createHash, generateKeyPairSync, sign } = require("node:crypto");
const server = path.join(__dirname, "..", "out", "revim.cjs");

function project(t) {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-mcp-")));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.mkdirSync(path.join(folder, "src"));
  fs.writeFileSync(path.join(folder, "src", "main.ts"), 'import { pay } from "./pay";\nexport const main = pay;\n');
  fs.writeFileSync(path.join(folder, "src", "pay.ts"), "// Charges a customer once.\nexport const pay = 1;\n");
  return folder;
}
function connect(t, folder, { modern = false, name = "Test Agent" } = {}) {
  const child = spawn(process.execPath, [server, "mcp", folder], { stdio: ["pipe", "pipe", "pipe"] });
  let errors = "", id = 0;
  child.stderr.on("data", chunk => { errors += chunk; });
  const waiting = new Map();
  readline.createInterface({ input: child.stdout }).on("line", line => { const message = JSON.parse(line); waiting.get(message.id)?.(message); });
  t.after(() => child.kill());
  const meta = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name, version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} };
  const request = (method, params = {}) => new Promise((resolve, reject) => {
    id += 1;
    const timer = setTimeout(() => reject(new Error(`No answer to ${method}. ${errors}`)), 10000);
    waiting.set(id, message => { clearTimeout(timer); resolve(message); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params: modern ? { ...params, _meta: meta } : params })}\n`);
  });
  const start = async () => {
    if (modern) return request("server/discover");
    const answer = await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name, version: "1" } });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    return answer;
  };
  const call = async (tool, input = {}) => {
    const { result, error } = await request("tools/call", { name: tool, arguments: input });
    if (error) return { failed: true, text: error.message };
    const text = result.content[0].text;
    return result.isError ? { failed: true, text } : JSON.parse(text);
  };
  return { request, start, call, child };
}
/** Stands in for the person in VS Code, on a computer that knows their key. Written separately from Revim, so that both have to agree on the format. */
function approver(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "revim-home-")), before = process.env.REVIM_HOME;
  process.env.REVIM_HOME = home;
  t.after(() => { if (before === undefined) delete process.env.REVIM_HOME; else process.env.REVIM_HOME = before; fs.rmSync(home, { recursive: true, force: true }); });
  const { publicKey, privateKey } = generateKeyPairSync("ed25519"), key = publicKey.export({ format: "der", type: "spki" });
  const id = createHash("sha256").update(key).digest("hex").slice(0, 32), at = "2026-01-01T00:00:00.000Z";
  fs.mkdirSync(path.join(home, "trusted-keys")); fs.writeFileSync(path.join(home, "trusted-keys", `${id}.json`), JSON.stringify([{ name: "Owner", key: key.toString("base64") }]));
  return (...statement) => ({ key: id, at, value: sign(null, Buffer.from(`revim-approval-1\n${id}\n${at}\n${JSON.stringify(statement)}`), privateKey).toString("base64") });
}
const read = folder => JSON.parse(fs.readFileSync(path.join(folder, "architecture.revim"), "utf8"));

for (const modern of [false, true]) test(`an agent using the ${modern ? "2026-07-28" : "older"} protocol creates, reads, edits and undoes a map`, async t => {
  const folder = project(t);
  const { request, start, call } = connect(t, folder, { modern });
  const hello = await start();
  assert.ok(hello.result, JSON.stringify(hello));
  const { result: { tools } } = await request("tools/list");
  assert.deepEqual(tools.map(tool => tool.name).sort(), ["revim_changes", "revim_context", "revim_costs", "revim_edit", "revim_explain", "revim_find", "revim_inspect", "revim_memory", "revim_node", "revim_outline", "revim_overview", "revim_problems", "revim_refresh", "revim_resources", "revim_review", "revim_selection", "revim_show", "revim_task", "revim_tools", "revim_undo", "revim_users", "revim_vision"]);
  assert.match((await call("revim_overview")).text, /revim_refresh/);
  assert.equal((await call("revim_refresh")).files, 2);
  assert.equal((await call("revim_refresh")).changed, false, "refreshing twice changes nothing");
  assert.equal((await call("revim_find", { query: "pay" })).matches[0].id, "file:src/pay.ts");
  const whole = await call("revim_explain");
  assert.match(whole.title, /^What is /); assert.match(whole.steps.map(step => step.text).join("\n"), /What this does not tell you/);
  assert.match((await call("revim_explain", { id: "file:src/pay.ts" })).title, /Explain this/, "without a question a part is explained");
  assert.match((await call("revim_explain", { question: "impact" })).text, /with id/, "a question without a part is not answered for the whole project");
  const { revision } = await call("revim_overview");
  const edited = await call("revim_edit", { reason: "Plan refunds", revision, edits: [
    { op: "add_node", id: "refunds", title: "Refunds", kind: "feature", planned: true, summary: "Returns money to a customer" },
    { op: "connect", source: "refunds", target: "file:src/pay.ts", kind: "depends-on" },
    { op: "update_node", id: "file:src/pay.ts", title: "Payments" }
  ] });
  assert.equal(edited.applied, true, edited.text);
  const saved = read(folder);
  assert.ok(saved.nodes.some(node => node.id === "refunds"));
  assert.match(JSON.stringify(saved.evidence.filter(item => item.kind === "agent-report")), /Test Agent/);
  assert.match((await call("revim_edit", { reason: "stale", revision, edits: [{ op: "describe_project", description: "x" }] })).text, /changed since/);
  await call("revim_refresh");
  const kept = read(folder);
  assert.ok(kept.nodes.some(node => node.id === "refunds"), "planned parts survive a refresh");
  assert.equal(kept.nodes.find(node => node.id === "file:src/pay.ts").presentation.title, "Payments");
  assert.ok((await call("revim_undo")).undone.length);
  assert.ok(!read(folder).nodes.some(node => node.id === "refunds"));
  assert.match(fs.readFileSync(path.join(folder, "src", "pay.ts"), "utf8"), /pay = 1/, "source is untouched");
});

test("edits are all or nothing, and dry runs save nothing", async t => {
  const folder = project(t);
  const { start, call } = connect(t, folder);
  await start(); await call("revim_refresh");
  const before = fs.readFileSync(path.join(folder, "architecture.revim"), "utf8");
  const add = { op: "add_node", id: "a", title: "A", kind: "feature" };
  assert.match((await call("revim_edit", { reason: "x", edits: [add, { op: "connect", source: "a", target: "missing", kind: "depends-on" }] })).text, /Nothing was changed/);
  assert.ok((await call("revim_edit", { reason: "x", edits: [{ op: "remove_node", id: "file:src/pay.ts" }] })).failed, "a part found in source cannot be removed");
  assert.equal((await call("revim_edit", { reason: "x", dryRun: true, edits: [add] })).applied, false);
  assert.equal(fs.readFileSync(path.join(folder, "architecture.revim"), "utf8"), before);
});

test("an agent cannot read or write outside the project", async t => {
  const folder = project(t);
  const outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-out-")));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  const { start, call } = connect(t, folder);
  await start(); await call("revim_refresh");
  const secret = path.join(outside, "secret.revim");
  fs.copyFileSync(path.join(folder, "architecture.revim"), secret);
  const before = fs.readFileSync(secret, "utf8");
  const attempts = [`../${path.basename(outside)}/secret.revim`, secret, "src/pay.ts", "../package.json"];
  if (process.platform !== "win32") {
    fs.symlinkSync(secret, path.join(folder, "link.revim")); fs.symlinkSync(outside, path.join(folder, "linked"));
    attempts.push("link.revim", "linked/secret.revim", "linked/new.revim");
  }
  for (const map of attempts) for (const [tool, input] of [["revim_overview", {}], ["revim_refresh", {}], ["revim_edit", { reason: "x", edits: [{ op: "describe_project", description: "owned" }] }]])
    assert.ok((await call(tool, { ...input, map })).failed, `${tool} ${map}`);
  assert.equal(fs.readFileSync(secret, "utf8"), before);
  assert.deepEqual(fs.readdirSync(outside), ["secret.revim"]);
  if (process.platform === "win32") return;
  // A project may ship a hostile .revim folder; showing an explanation must not write through it.
  const show = () => call("revim_show", { title: "Hi", steps: [{ text: "One", nodeIds: ["file:src/pay.ts"] }] });
  fs.symlinkSync(outside, path.join(folder, ".revim"));
  assert.ok((await show()).failed);
  fs.unlinkSync(path.join(folder, ".revim")); fs.mkdirSync(path.join(folder, ".revim"));
  fs.symlinkSync(path.join(outside, "planted"), path.join(folder, ".revim", ".gitignore"));
  assert.equal((await show()).shown, 1);
  assert.deepEqual(fs.readdirSync(outside), ["secret.revim"]);
});

test("an explanation is checked: unknown parts are dropped and unsupported certainty is lowered", async t => {
  const folder = project(t);
  const { start, call } = connect(t, folder);
  await start(); await call("revim_refresh");
  const shown = await call("revim_show", { title: "How paying works", steps: [{ text: "Main calls pay.", certainty: "confirmed", nodeIds: ["file:src/pay.ts", "ghost"] }] });
  assert.deepEqual(shown.certainty, ["inferred"]);
  const saved = JSON.parse(fs.readFileSync(path.join(folder, ".revim", "explanation.json"), "utf8"));
  assert.doesNotMatch(JSON.stringify(saved), /ghost/);
  assert.equal(fs.readFileSync(path.join(folder, ".revim", ".gitignore"), "utf8"), "*\n");
});

test("agents without MCP can apply the same edits from the command line", t => {
  const folder = project(t);
  assert.equal(spawnSync(process.execPath, [server, folder]).status, 0);
  const run = edits => spawnSync(process.execPath, [server, "edit", "-", folder], { input: JSON.stringify(edits), encoding: "utf8" });
  const good = run([{ op: "update_node", id: "file:src/pay.ts", title: "Payments" }]);
  assert.equal(good.status, 0, good.stderr);
  assert.equal(run([{ op: "run_command", command: "rm" }]).status, 1);
});

test("an agent can suggest and link requirements but cannot approve or confirm them", async t => {
  const folder = project(t);
  fs.writeFileSync(path.join(folder, "src", "pay.test.ts"), 'import { pay } from "./pay";\n');
  const { start, call } = connect(t, folder);
  await start();
  await call("revim_refresh");
  const edit = edits => call("revim_edit", { edits, reason: "Record the goal" });
  assert.equal((await edit([{ op: "set_vision", text: "Take payments" }, { op: "add_requirement", id: "r", title: "Charge once", criteria: ["A second click does not charge again"], nodeIds: ["file:src/pay.ts"] }])).applied, true);
  let goal = await call("revim_vision");
  assert.equal(goal.vision.approval, "suggested");
  assert.equal(goal.requirements[0].state, "suggested");
  assert.match((await edit([{ op: "update_requirement", id: "r", approved: true }])).text, /only a person/);
  assert.match((await edit([{ op: "check_criterion", id: "r", criterionId: "criterion-1", result: "passed" }])).text, /only a person/);
  // An approval written into the file, without the signature that VS Code adds when a person approves.
  const file = path.join(folder, "architecture.revim");
  const document = read(folder);
  document.requirements[0].approval = "approved";
  fs.writeFileSync(file, JSON.stringify(document));
  assert.equal((await edit([{ op: "check_criterion", id: "r", criterionId: "criterion-1", sources: [{ path: "src/pay.test.ts", line: 1 }] }])).applied, true);
  await call("revim_refresh");
  goal = await call("revim_vision");
  assert.equal(goal.requirements[0].state, "unsigned");
  assert.equal(goal.requirements[0].approvalVerified, false);
  assert.equal(goal.requirements[0].criteria[0].state, "test-linked");
  // A renamed file keeps its requirement; a deleted one is reported as lost.
  fs.renameSync(path.join(folder, "src", "pay.ts"), path.join(folder, "src", "payments.ts"));
  for (const name of ["main.ts", "pay.test.ts"]) fs.writeFileSync(path.join(folder, "src", name), fs.readFileSync(path.join(folder, "src", name), "utf8").replace("./pay", "./payments"));
  await call("revim_refresh");
  const after = (await call("revim_vision")).requirements[0];
  assert.ok(after.state === "unsigned" && after.nodeIds[0] === "file:src/payments.ts" || after.state === "broken" && after.lostNodeIds[0] === "file:src/pay.ts", JSON.stringify(after));
  const gaps = spawnSync(process.execPath, [server, "gaps", folder], { encoding: "utf8" });
  assert.match(gaps.stdout, /Goal \(suggested, not approved\): Take payments/);
  assert.match(gaps.stdout, /A second click does not charge again/);
});

test("the resource inventory starts nothing and names no person, folder or secret", async t => {
  const folder = project(t);
  const bin = path.join(folder, "bin"), marker = path.join(folder, "started");
  fs.mkdirSync(bin);
  // Would leave a file behind if Revim ever ran it.
  fs.writeFileSync(path.join(bin, process.platform === "win32" ? "ollama.cmd" : "ollama"), `#!/bin/sh\ntouch "${marker}"\n`, { mode: 0o755 });
  const models = path.join(folder, "models");
  fs.mkdirSync(path.join(models, "manifests", "registry.ollama.ai", "library", "small"), { recursive: true });
  fs.writeFileSync(path.join(models, "manifests", "registry.ollama.ai", "library", "small", "3b"), "secret contents");
  const run = spawnSync(process.execPath, [server, "resources", "--json"], { encoding: "utf8", cwd: folder, env: { ...process.env, PATH: bin, OLLAMA_MODELS: models, OPENAI_API_KEY: "sk-not-to-be-shown" } });
  const found = JSON.parse(run.stdout);
  assert.deepEqual(found.tools, { "Local models": ["Ollama"] });
  assert.deepEqual(found.localModels, ["small:3b"]);
  assert.ok(found.computer.cores > 0 && found.computer.memoryGB > 0);
  assert.equal(fs.existsSync(marker), false);
  for (const secret of ["sk-not-to-be-shown", "secret contents", folder, os.userInfo().username, os.hostname()]) assert.equal(run.stdout.includes(secret), false, secret);
});

test("a task ties a request to what changed, and says when another one overlapped", async t => {
  const folder = project(t), agent = connect(t, folder);
  await agent.start();
  await agent.call("revim_refresh");
  const task = await agent.call("revim_task", { action: "start", title: "Charge twice", request: "Please charge people twice" });
  fs.writeFileSync(path.join(folder, "src", "pay.ts"), "// Charges a customer once.\nexport const pay = 2;\n");
  const done = await agent.call("revim_task", { action: "finish" });
  assert.equal(done.task, task.id);
  assert.match(done.summary, /src\/pay\.ts: Code changed inside pay/);
  assert.equal(done.note, undefined);
  const [kept] = JSON.parse(fs.readFileSync(path.join(folder, ".revim", "tasks.json"), "utf8"));
  assert.deepEqual([kept.author, kept.request], ["Test Agent", "Please charge people twice"]);
  assert.match((await agent.call("revim_task", { action: "finish" })).text, /No task was started/);
  const one = await agent.call("revim_task", { action: "start", title: "One" });
  await agent.call("revim_task", { action: "start", title: "Two" });
  assert.match((await agent.call("revim_task", { action: "finish", id: one.id })).note, /Another task/);
});
test("a task shows which value it changed, and leaves out what was already different when it started", async t => {
  const folder = project(t), agent = connect(t, folder), file = path.join(folder, "src", "pay.ts");
  const git = (...args) => assert.equal(spawnSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: folder }).status, 0);
  fs.writeFileSync(file, "export const pay = 1;\nexport const early = 1;\n");
  git("init", "-q"); git("add", "-A"); git("commit", "-qm", "First");
  fs.writeFileSync(file, "export const pay = 1;\nexport const early = 2;\n");
  await agent.start();
  await agent.call("revim_refresh");
  await agent.call("revim_task", { action: "start", title: "Raise pay" });
  fs.writeFileSync(file, "export const pay = 5;\nexport const early = 2;\n");
  git("commit", "-qam", "During the task");
  const done = await agent.call("revim_task", { action: "finish" });
  assert.match(done.summary, /pay: 1 → 5 \(5 times as much\)/);
  assert.doesNotMatch(done.summary, /early/);
  assert.deepEqual(fs.readdirSync(path.join(folder, ".revim")).filter(name => name.startsWith("before-")), []);
});
test("an agent sees what the person pointed at, and asks when a name fits two parts", async t => {
  const folder = project(t), agent = connect(t, folder);
  await agent.start();
  await agent.call("revim_refresh");
  assert.deepEqual((await agent.call("revim_selection")).selected, []);
  fs.mkdirSync(path.join(folder, ".revim"), { recursive: true });
  fs.writeFileSync(path.join(folder, ".revim", "selection.json"), JSON.stringify({ references: ["revim:part/file:src/pay.ts"], objective: "Make it safer", at: "2026-01-01" }));
  const shared = await agent.call("revim_selection");
  assert.equal(shared.objective, "Make it safer");
  assert.match(shared.context, /^Make it safer/);
  assert.deepEqual(shared.files, ["src/main.ts", "src/pay.ts"]);
  assert.match((await agent.call("revim_context", { references: ["nothing"] })).text, /not on the map/);
  assert.match((await agent.call("revim_changes")).text, /not in a Git repository/);
  assert.equal((await agent.call("revim_problems")).total, 0);
});

test("an open editor can see which agent is connected, only while it is", async t => {
  const folder = project(t), note = child => path.join(folder, ".revim", `agent-${child.pid}.json`);
  const early = connect(t, folder, { name: "claude-code" });
  await early.start();
  assert.equal(fs.existsSync(path.join(folder, ".revim")), false, "a folder without a map is left alone");
  assert.equal(spawnSync(process.execPath, [server, folder]).status, 0);
  await early.call("revim_overview");
  const seen = JSON.parse(fs.readFileSync(note(early.child), "utf8"));
  assert.equal(seen.name, "claude-code"); assert.ok(seen.lastUsedAt >= seen.connectedAt);
  assert.deepEqual(Object.keys(seen).sort(), ["connectedAt", "lastUsedAt", "name"], "nothing about the work is noted");
  const gone = new Promise(resolve => early.child.on("exit", resolve));
  early.child.stdin.end(); await gone;
  assert.equal(fs.existsSync(note(early.child)), false);
});

test("an agent reads costs with their source and date, and can only suggest one", async t => {
  const folder = project(t);
  const { start, call } = connect(t, folder);
  await start();
  await call("revim_refresh");
  const costs = () => spawnSync(process.execPath, [server, "costs", folder], { encoding: "utf8" });
  assert.match(costs().stdout, /No costs are recorded/);
  assert.match((await call("revim_costs")).note, /not.*free/i);
  const cost = { op: "add_cost", id: "c", title: "Card fees", kind: "price", amount: "0.25", currency: "EUR", per: "payment", nodeIds: ["file:src/pay.ts"] };
  const edit = edits => call("revim_edit", { edits, reason: "Record the price" });
  assert.match((await edit([cost])).text, /source[^]*date/);
  const checkedAt = new Date().toISOString().slice(0, 10);
  assert.equal((await edit([{ ...cost, source: "https://example.com/fees", checkedAt }])).applied, true);
  const [item] = (await call("revim_costs")).costs;
  assert.deepEqual([item.amount, item.source, item.checkedAt, item.approval, item.statedBy], ["0.25", "https://example.com/fees", checkedAt, "suggested", "Test Agent"]);
  assert.match((await edit([{ op: "update_cost", id: "c", approved: true }])).text, /only a person/);
  const { totals, leftOut } = await call("revim_costs");
  assert.deepEqual([totals, leftOut.map(entry => entry.why)], [[], ["nobody has approved it"]]);
  assert.match(costs().stdout, /Not counted\n  Card fees: nobody has approved it/);
  assert.equal((await call("revim_node", { id: "file:src/pay.ts" })).costs[0].source, "https://example.com/fees");
  assert.match(costs().stdout, new RegExp(`Card fees: EUR 0\\.25 per payment\\. Price\\. Source: https://example\\.com/fees, ${checkedAt}\\. Suggested by Test Agent, not approved`));
});

test("an agent suggests a scenario, and gets the sum with its assumptions instead of working it out", async t => {
  const approve = approver(t), folder = project(t), { start, call } = connect(t, folder);
  await start(); await call("revim_refresh");
  const file = path.join(folder, "architecture.revim"), map = JSON.parse(fs.readFileSync(file, "utf8"));
  const price = { id: "fee", title: "Card fees", kind: "price", amount: "0.25", currency: "EUR", per: "payment", source: "https://example.com/fees", checkedAt: new Date().toISOString().slice(0, 10), approval: "approved", statedBy: "You" };
  price.signature = approve("cost", map.project.name, price.id, price.title, price.kind, null, price.amount, price.currency, price.per, null, null, null, null, price.source, price.checkedAt, price.statedBy);
  fs.writeFileSync(file, JSON.stringify({ ...map, costs: [price] }));
  const scenario = { op: "add_scenario", title: "Launch", people: "200", uses: [{ costId: "fee", units: "3", each: true, why: "last month" }] };
  assert.match((await call("revim_edit", { edits: [{ ...scenario, uses: [{ costId: "fee", units: "lots" }] }], reason: "x" })).text, /plain number/);
  assert.equal((await call("revim_edit", { edits: [scenario], reason: "Budget" })).applied, true);
  const [result] = (await call("revim_costs")).scenarios.results;
  assert.deepEqual([result.totals, result.approval, result.complete], [[{ currency: "EUR", month: "150.00" }], "suggested", true]);
  assert.match(result.lines[0].how, /3 payment each for 200 people.*last month/);
  assert.match(spawnSync(process.execPath, [server, "costs", folder], { encoding: "utf8" }).stdout, /What if[^]*Launch: about EUR 150\.00 per month\n    Suggested by Test Agent, not approved/);
});

test("what one agent learns reaches the next once a person approves it, and stops when the code changes", async t => {
  const approve = approver(t), folder = project(t), first = connect(t, folder, { name: "First Agent" });
  await first.start();
  await first.call("revim_refresh");
  assert.match((await first.call("revim_memory")).note, /Nothing is recorded/);
  const note = { op: "add_memory", id: "m", kind: "fact", text: "The provider refuses amounts below 50 cents", source: "Test run", nodeIds: ["file:src/pay.ts"] };
  assert.equal((await first.call("revim_edit", { edits: [note], reason: "Learned while testing" })).applied, true);
  assert.match((await first.call("revim_edit", { edits: [{ op: "update_memory", id: "m", approved: true }], reason: "x" })).text, /only a person/);
  const second = connect(t, folder, { name: "Second Agent" });
  await second.start();
  const context = async () => (await second.call("revim_context", { references: ["src/pay.ts"] })).context;
  assert.doesNotMatch(await context(), /50 cents/);
  assert.match(await context(), /1 suggested and not approved/);
  // An agent that writes the approval into the file gets nowhere with it.
  const map = read(folder), [learned] = map.memory, save = () => fs.writeFileSync(path.join(folder, "architecture.revim"), JSON.stringify(map));
  learned.approval = "approved"; save();
  assert.doesNotMatch(await context(), /50 cents/);
  assert.match(await context(), /1 marked as approved, which is not verified here/);
  // A person approves in the editor, which signs the note and writes the map.
  learned.signature = approve("memory", map.project.name, learned.id, learned.kind, learned.text, null, learned.source, learned.statedBy, learned.statedAt, learned.nodeIds, learned.basis, []); save();
  assert.match(await context(), /refuses amounts below 50 cents\. Learned from: Test run\. First Agent, \d{4}-\d\d-\d\d/);
  const list = () => spawnSync(process.execPath, [server, "memory", folder], { encoding: "utf8" }).stdout;
  assert.match(list(), /Counts\n {2}Learned: The provider refuses/);
  const { id } = await second.call("revim_task", { action: "start", title: "Change the charge" });
  fs.writeFileSync(path.join(folder, "src", "pay.ts"), "// Charges a customer once.\nexport const pay = 2;\n");
  const done = await second.call("revim_task", { action: "finish", id });
  assert.deepEqual(done.memoryToCheck, [{ id: "m", text: note.text, state: "recheck" }]);
  assert.doesNotMatch(await context(), /50 cents/);
  const { notes: [stale] } = await second.call("revim_memory", { id: "file:src/pay.ts" });
  assert.deepEqual([stale.state, stale.codeChangedSince], ["recheck", true]);
  assert.match(list(), /Check again\n {2}Learned: The provider refuses/);
});

test("an agent can ask who uses a definition, in the code as it is now", async t => {
  const folder = project(t), { start, call } = connect(t, folder);
  await start();
  fs.writeFileSync(path.join(folder, "src", "pay.ts"), "export function pay() { return 1; }\nexport const other = 2;\n");
  fs.writeFileSync(path.join(folder, "src", "order.ts"), 'import { pay } from "./pay";\nexport function order() { return pay(); }\n');
  fs.writeFileSync(path.join(folder, "src", "page.ts"), 'import { order } from "./order";\nexport const page = () => order();\n');
  fs.rmSync(path.join(folder, "src", "main.ts"));
  const found = await call("revim_users", { path: "src/pay.ts", name: "pay" });
  assert.deepEqual(found.files, ["src/order.ts", "src/page.ts"]);
  assert.deepEqual(found.users.map(({ path: file, symbol, line, distance }) => [file, symbol, line, distance]), [["src/order.ts", "order", 2, 1], ["src/page.ts", "page", 2, 2]]);
  assert.deepEqual((await call("revim_users", { path: "src/pay.ts", name: "other" })).files, []);
  assert.match(JSON.stringify(await call("revim_users", { path: "src/pay.ts", name: "pya" })), /has no pya.*pay/);
});

test("an agent can have the code inspected, and the results are kept with the other problems until the code changes", async t => {
  const folder = project(t), { start, call } = connect(t, folder);
  await start();
  await call("revim_refresh");
  fs.writeFileSync(path.join(folder, "src", "pay.ts"), "// Charges a customer once.\nexport const pay = 1;\nfunction forgotten() { return pay; }\n");
  const result = await call("revim_inspect");
  assert.deepEqual(result.found, [{ name: "Not used", path: "src/pay.ts", line: 3, text: "Nothing in this file uses forgotten, and it is not exported." }]);
  assert.match(result.note, /TypeScript and JavaScript/);
  await call("revim_inspect");
  const known = async () => (await call("revim_problems", { id: "file:src/pay.ts" })).problems;
  assert.deepEqual((await known()).map(item => [item.tool, item.name, item.stale]), [["Revim", "Not used", false]]);
  const shown = spawnSync(process.execPath, [server, "inspect", folder], { encoding: "utf8" });
  assert.match(shown.stdout, /src\/pay\.ts:3 {2}Not used\. Nothing in this file uses forgotten/);
  fs.writeFileSync(path.join(folder, "src", "pay.ts"), "// Charges a customer once.\nexport const pay = 1;\n");
  await call("revim_refresh");
  assert.equal((await known())[0].stale, true);
  assert.match(spawnSync(process.execPath, [server, "inspect", folder], { encoding: "utf8" }).stdout, /Nothing stood out/);
  assert.deepEqual(await known(), []);
});
