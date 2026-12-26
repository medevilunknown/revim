const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");

const cli = path.join(__dirname, "..", "out", "revim.cjs");
const windows = process.platform === "win32";

/** A small Git project whose "claude" is a harmless script, so that no real agent or model takes part. */
function project() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-tools-")));
  const folder = path.join(root, "shop"), bin = path.join(root, "bin");
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true }); fs.writeFileSync(path.join(folder, file), text); };
  write("package.json", JSON.stringify({ name: "shop", scripts: { test: "node check.js" }, devDependencies: { eslint: "9", "@biomejs/biome": "2" } }));
  write("src/a.ts", "export function hi() { return 1 }\n");
  write("check.js", 'require("fs").readFileSync("src/b.ts")\n');
  write(".mcp.json", JSON.stringify({ mcpServers: { serena: { command: "x", env: { KEY: "do-not-show" } }, private: { url: "https://do-not-show.example" } } }));
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "claude"), `#!${process.execPath}\nconst fs = require("fs");\nfs.writeFileSync("src/b.ts", "export function added() { return 2 }\\n");\nconsole.log("asked: " + process.argv.at(-1));\nconsole.log("sees extra variable: " + Boolean(process.env.REVIM_TEST_EXTRA));\n`, { mode: 0o755 });
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: folder, stdio: "pipe" }).toString();
  git("init", "-q"); git("add", "-A"); git("commit", "-qm", "one");
  const env = { ...process.env, REVIM_TEST_EXTRA: "1", PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const run = (...args) => { const result = spawnSync(process.execPath, [cli, ...args], { cwd: folder, env, encoding: "utf8" }); return { code: result.status, text: result.stdout + result.stderr }; };
  return { root, folder, git, run, write };
}

test("tools are found by name, and nothing about their settings is shown", () => {
  const { root, run, folder } = project();
  try {
    const { code, text } = run("tools");
    assert.equal(code, 0, text);
    assert.match(text, /ESLint/); assert.match(text, /Serena/);
    const { advice } = JSON.parse(run("tools", "--json").text);
    assert.deepEqual(advice, [], "no advice without a map");
    run("scan");
    assert.ok(JSON.parse(run("tools", "--json").text).advice.some(item => item.action === "overlap" && item.toolIds.includes("biome") && item.toolIds.includes("eslint")));
    assert.equal(run("tools", "--map").code, 0);
    const file = fs.readFileSync(path.join(folder, "engineering.revim"), "utf8");
    assert.doesNotMatch(file + text, /do-not-show/);
    assert.match(file, /"mcp:private"/);
    assert.doesNotMatch(file, /Claude Code/, "tools found only on this computer stay out of a shared file");
    assert.match(run("validate", "engineering.revim").text, /is valid/);
    assert.match(run("tools", "--map").text, /Already up to date/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("a project can add tools, and a bad manifest is refused with its reason", () => {
  const { root, run, write } = project();
  try {
    const good = JSON.parse(fs.readFileSync(path.join(__dirname, "../../../registry/tools/eslint.json"), "utf8"));
    write("revim-tools/ours.json", JSON.stringify({ ...good, id: "ours", name: "Our linter", detect: { files: ["check.js"] } }));
    write("revim-tools/bad.json", JSON.stringify({ ...good, id: "bad", homepage: "javascript:alert(1)", postinstall: "x" }));
    const { text } = run("tools");
    assert.match(text, /Our linter/);
    assert.match(text, /Left out revim-tools\/bad\.json: unknown field postinstall; homepage must be an https address/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("a harness runs only approved commands, in a copy, without a shell", { skip: windows && "the stand-in agent is a script that Windows cannot start directly" }, () => {
  const { root, folder, run, git } = project();
  try {
    assert.equal(run("harness", "add", "careful").code, 0);
    const request = 'add "b"; touch marker $(touch marker2)';
    const shown = run("run", "careful", "--do", request, "--show");
    assert.match(shown.text, /Nothing ran/);
    const digest = /--approve (\w+)/.exec(shown.text)[1];
    const unattended = run("run", "careful", "--do", request);
    assert.equal(unattended.code, 1); assert.match(unattended.text, /nobody can answer here/);
    assert.match(run("run", "careful", "--do", "something else", "--approve", digest).text, /not for these commands/);
    assert.equal(fs.existsSync(path.join(folder, "src/b.ts")), false);

    const done = run("run", "careful", "--do", request, "--approve", digest);
    assert.match(done.text, /asked: add "b"; touch marker \$\(touch marker2\)/);
    assert.match(done.text, /sees extra variable: false/);
    assert.match(done.text, /passed: Run the tests/);
    assert.match(done.text, /stopped: You decide/);
    assert.equal(done.code, 1, "waiting for a person is not success");
    assert.equal(fs.existsSync(path.join(folder, "src/b.ts")), false, "the project itself is untouched");
    assert.equal(git("worktree", "list").trim().split("\n").length, 1, "the copy is gone");
    const [record] = JSON.parse(fs.readFileSync(path.join(folder, ".revim/runs.json"), "utf8"));
    assert.equal(record.state, "blocked");
    assert.match(record.summary, /b\.ts|added/);
    git("apply", "--check", record.patch);
    assert.doesNotMatch(fs.readFileSync(path.join(folder, record.patch), "utf8"), /marker/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("a failing check sends work back a limited number of times", { skip: windows && "the stand-in agent is a script that Windows cannot start directly" }, () => {
  const { root, folder, run, git, write } = project();
  try {
    write("check.js", "process.exit(3)\n"); git("commit", "-qam", "fail");
    run("harness", "add", "careful");
    const digest = /--approve (\w+)/.exec(run("run", "careful", "--do", "x", "--show").text)[1];
    assert.equal(run("run", "careful", "--do", "x", "--approve", digest).code, 1);
    const [record] = JSON.parse(fs.readFileSync(path.join(folder, ".revim/runs.json"), "utf8"));
    assert.equal(record.state, "failed");
    assert.deepEqual(record.steps.map(step => `${step.type} ${step.state}`), ["agent passed", "check failed", "agent passed", "check failed", "approval not-run"]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
