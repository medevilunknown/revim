require("./support/home.js");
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
  // A real agent on this computer must never be started by a test, so only these programs can be found.
  if (!windows) for (const name of ["node", "npm", "git"]) {
    const found = process.env.PATH.split(path.delimiter).map(item => path.join(item, name)).find(item => fs.existsSync(item));
    if (found) fs.symlinkSync(fs.realpathSync(found), path.join(bin, name));
  }
  for (const name of ["codex", "gemini"]) if (!windows) assert.ok(!["/usr/bin", "/bin"].some(item => fs.existsSync(path.join(item, name))), `${name} would be found by this test`);
  const env = { ...process.env, REVIM_TEST_EXTRA: "1", PATH: windows ? `${bin}${path.delimiter}${process.env.PATH}` : [bin, "/usr/bin", "/bin"].join(path.delimiter) };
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

/** Both agents are the same harmless script. It writes when it may, and reviews when it may not. */
const pair = `#!${process.execPath}
const fs = require("fs"), said = process.argv.at(-1), reviewing = process.argv.includes("plan");
if (!reviewing) { fs.writeFileSync("src/b.ts", said.includes("the answer must be 3") ? "export const answer = 3;\\n" : "export const answer = 2;\\n"); console.log("WROTE, was told: " + said); }
else { if (process.env.HOME && fs.existsSync("src/meddle")) fs.writeFileSync("src/c.ts", "x"); const good = fs.readFileSync("src/b.ts", "utf8").includes("3"); console.log(good ? "Looks right.\\nVERDICT: PASS" : fs.existsSync("src/vague") ? "Hard to say." : "Line 1: the answer must be 3.\\nVERDICT: CHANGES NEEDED"); }
`;
const together = (prepare = () => undefined) => {
  const made = project();
  fs.writeFileSync(path.join(made.root, "bin", "claude"), pair, { mode: 0o755 });
  prepare(made); made.git("add", "-A"); made.git("commit", "-q", "--allow-empty", "-m", "two");
  const added = made.run("harness", "add", "second-opinion").text;
  const digest = /--approve (\w+)/.exec(made.run("run", "second-opinion", "--do", "add the answer", "--show").text)[1];
  made.run("run", "second-opinion", "--do", "add the answer", "--approve", digest);
  return { ...made, added, record: JSON.parse(fs.readFileSync(path.join(made.folder, ".revim/runs.json"), "utf8"))[0] };
};
test("a second agent reviews, and what it finds goes back to the first", { skip: windows && "the stand-in agent is a script that Windows cannot start directly" }, () => {
  const { root, folder, record, added } = together();
  try {
    assert.deepEqual(record.steps.map(step => `${step.title}: ${step.state}`), ["Ask Claude Code: passed", "Run the tests: passed", "Review with Claude Code: failed", "Ask Claude Code: passed", "Run the tests: passed", "Review with Claude Code: passed", "You decide: blocked"]);
    assert.match(record.steps[2].reason, /asks for changes/);
    assert.match(record.steps[3].output, /was told: add the answer[\s\S]*came back[\s\S]*the answer must be 3/, "the first agent reads the findings");
    assert.doesNotMatch(record.steps[0].output, /came back/);
    assert.match(fs.readFileSync(path.join(folder, record.patch), "utf8"), /answer = 3/);
    assert.match(added, /the same agent in a new session/i);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test("a review without a clear verdict, or one that changes files, does not count", { skip: windows && "the stand-in agent is a script that Windows cannot start directly" }, () => {
  for (const [file, reason] of [["src/vague", /no clear verdict/], ["src/meddle", /changed files/]]) {
    const { root, record } = together(({ write }) => write(file, ""));
    try {
      const review = record.steps.find(step => step.title.startsWith("Review"));
      assert.equal(review.state, "failed", file); assert.match(review.reason, reason);
      assert.equal(record.steps.filter(step => step.title.startsWith("Ask")).length, 1, "there is nothing the first agent could act on");
      assert.equal(record.state, "failed");
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  }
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
