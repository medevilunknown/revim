require("./support/home.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("CLI creates a diagram, refuses accidental overwrite, and preserves edits on regeneration", t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "revim-cli-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.mkdirSync(path.join(folder, "src"));
  fs.writeFileSync(path.join(folder, "src", "main.ts"), 'import { value } from "./value";\n');
  fs.writeFileSync(path.join(folder, "src", "value.ts"), "export const value = 1;\n");

  const cli = path.join(__dirname, "..", "out", "revim.cjs");
  const firstRun = spawnSync(process.execPath, [cli, folder], { encoding: "utf8" });
  assert.equal(firstRun.status, 0, firstRun.stderr);

  const outputPath = path.join(folder, "architecture.revim");
  const generated = JSON.parse(fs.readFileSync(outputPath, "utf8"));
  assert.equal(generated.nodes.filter(node => node.tags.includes("source-file")).length, 2);
  assert.equal(generated.nodes.filter(node => !node.parentId).length, 1);
  assert.equal(generated.relationships.length, 1);

  const refusedRun = spawnSync(process.execPath, [cli, folder], { encoding: "utf8" });
  assert.equal(refusedRun.status, 1);
  assert.match(refusedRun.stderr, /Use --force/);

  generated.annotations.push({ id: "manual-note", text: "Keep this note" });
  fs.writeFileSync(outputPath, JSON.stringify(generated, null, 2));
  const regenerated = spawnSync(process.execPath, [cli, "--force", folder], { encoding: "utf8" });
  assert.equal(regenerated.status, 0, regenerated.stderr);
  const updated = JSON.parse(fs.readFileSync(outputPath, "utf8"));
  assert.deepEqual(updated.annotations, [{ id: "manual-note", text: "Keep this note" }]);
});

test("validate and export work, and hostile document text cannot become markup or script", t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "revim-cli-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const cli = path.join(__dirname, "..", "out", "revim.cjs");
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  const attack = '</script><script>alert(1)</script><img src=x onerror=alert(1)>';
  const file = path.join(folder, "a.revim"), output = path.join(folder, "a.html");
  fs.writeFileSync(file, JSON.stringify({ schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0", project: { name: attack }, nodes: [{ id: "a", kind: "feature", title: attack, summary: attack, position: { x: 0, y: 0 } }], relationships: [], evidence: [], views: [], annotations: [] }));
  const valid = run("validate", file);
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(valid.stdout, /1 nodes/);
  const exported = run("export", file, output);
  assert.equal(exported.status, 0, exported.stderr);
  const html = fs.readFileSync(output, "utf8");
  assert.ok(!html.includes(attack) && !html.includes("<script>alert") && !html.includes("<img src=x"));
  assert.equal(html.match(/<script\b/g).length, 3);
  const script = /<script>([\s\S]*)<\/script><\/body>/.exec(html)[1];
  assert.ok(html.includes(`'sha256-${require("node:crypto").createHash("sha256").update(script).digest("base64")}'`), "policy allows exactly the bundled script");
  assert.match(html, /default-src 'none'/);
  fs.writeFileSync(file, "{}");
  const invalid = run("validate", file);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Revim failed/);
});

test("a project's own language is read now and in earlier commits, and settings files show up as changes", t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "revim-cli-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const cli = path.join(__dirname, "..", "out", "revim.cjs"), run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true }); fs.writeFileSync(path.join(folder, file), text); };
  const git = (...args) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: folder }).status, 0);
  const pack = { id: "shoplang", name: "ShopLang", files: ["*.shop"], comments: { line: ["#"] }, symbols: ["rule {name}"], imports: [{ match: "use {path}", resolve: { by: "path", extensions: [".shop"] } }] };
  write("revim-languages/shop.json", JSON.stringify(pack)); write("a.shop", 'use "b"\nrule buy\n'); write("b.shop", "rule pay\n"); write("Dockerfile", "FROM node:20\n");

  const check = run("languages", "--check", path.join(folder, "revim-languages/shop.json"), path.join(folder, "a.shop"));
  assert.equal(check.status, 0, check.stderr); assert.match(check.stdout, /Defines: buy \(line 2\)\nImports: b \(line 1\)/);
  const listed = JSON.parse(run("languages", "--json", folder).stdout);
  assert.ok(listed.languages.length > 100); assert.equal(listed.languages.find(item => item.id === "shoplang").levels.links, "part");
  assert.match(run("languages").stdout, /Fortran .*links between files/);

  const scan = run(folder); assert.equal(scan.status, 0, scan.stderr);
  const links = () => JSON.parse(fs.readFileSync(path.join(folder, "architecture.revim"), "utf8")).relationships.map(edge => edge.id);
  assert.ok(links().includes("import:file:a.shop->file:b.shop"));
  git("init", "-q"); git("add", "."); git("commit", "-qm", "one");
  write("a.shop", "rule buy\nrule sell\n"); write("Dockerfile", "FROM node:22\nUSER node\n");
  const changes = run("changes", folder); assert.equal(changes.status, 0, changes.stderr);
  assert.match(changes.stdout, /a\.shop/); assert.match(changes.stdout, /Dockerfile/);

  write("worker.go", "package main\nfunc main() {\n\tgo run()\n}\n"); assert.equal(run("--force", folder).status, 0);
  write("worker.go", "package main\n\nfunc main() {\n\tgo run()\n}\n");
  const again = run("--force", folder); assert.equal(again.status, 0, again.stderr); assert.match(again.stdout, /Created/);

  write("revim-languages/bad.json", JSON.stringify({ ...pack, id: "bad", files: ["*.ts"] }));
  assert.match(run("--force", folder).stdout, /bad\.json:1: Language not used: Revim already reads \*\.ts/);
  assert.equal(run("languages", "--check", path.join(folder, "revim-languages/bad.json")).status, 1);
});

test("a Mend program is drawn from what its compiler wrote", t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "revim-cli-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const cli = path.join(__dirname, "..", "out", "revim.cjs"), graph = path.join(folder, "broken.json"), map = path.join(folder, "broken.revim");
  fs.copyFileSync(path.join(__dirname, "../../../packages/core/test/programs/broken.json"), graph);
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  const drawn = run("program", graph);
  assert.equal(drawn.status, 0, drawn.stderr);
  assert.match(drawn.stdout, /3 functions, 2 calls/);
  assert.match(drawn.stdout, /Broken: area denies io but can reach it, line 1/);
  assert.equal(run("validate", map).status, 0);
  assert.equal(run("export", map).status, 0);
  const again = run("program", graph);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /exists already/);
  assert.equal(run("program", "--force", graph).status, 0);
});
