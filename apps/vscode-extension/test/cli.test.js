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
