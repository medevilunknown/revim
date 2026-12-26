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

  const cli = path.join(__dirname, "..", "out", "analyze-cli.cjs");
  const firstRun = spawnSync(process.execPath, [cli, folder], { encoding: "utf8" });
  assert.equal(firstRun.status, 0, firstRun.stderr);

  const outputPath = path.join(folder, "architecture.revim");
  const generated = JSON.parse(fs.readFileSync(outputPath, "utf8"));
  assert.equal(generated.nodes.length, 2);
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
