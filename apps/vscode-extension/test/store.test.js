require("./support/home.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildSync } = require("esbuild");

const built = { exports: {} };
new Function("module", "exports", "require", "__dirname", "__filename", buildSync({ entryPoints: [path.join(__dirname, "../../../packages/cli/src/store.ts")], bundle: true, write: false, format: "cjs", platform: "node", logLevel: "error" }).outputFiles[0].text)(built, built.exports, require, __dirname, __filename);
const { MapStore } = built.exports;

/** A project whose map is saved by someone else, such as the open editor, while Revim reads the code. */
function busy(t, times) {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-store-"))), map = path.join(folder, "architecture.revim");
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.writeFileSync(path.join(folder, "a.ts"), "export const a = 1;\n");
  new MapStore(folder).refresh();
  fs.writeFileSync(path.join(folder, "a.ts"), "export const a = 1;\nfunction forgotten() { return a; }\n");
  const store = new MapStore(folder), scan = store.scan.bind(store);
  let left = times;
  store.scan = previous => {
    if (left-- > 0) { const document = JSON.parse(fs.readFileSync(map, "utf8")); document.project.description = `Saved by the editor ${left}`; fs.writeFileSync(map, JSON.stringify(document)); }
    return scan(previous);
  };
  return { store, read: () => JSON.parse(fs.readFileSync(map, "utf8")) };
}

test("looking for unused code works while the open map is being saved, and keeps what was saved", t => {
  const { store, read } = busy(t, 1);
  assert.ok(store.inspect().findings.some(item => /forgotten/.test(item.text)));
  assert.equal(read().project.description, "Saved by the editor 0");
});
test("a map that never stops changing is left alone, with the reason", t => {
  const { store, read } = busy(t, 100);
  assert.throws(() => store.refresh(), /map changed/);
  assert.match(read().project.description, /Saved by the editor/);
});
test("an edit and its undo are applied to the newer map when someone else saved meanwhile", t => {
  const { store, read } = busy(t, 0), map = store.read().file, real = store.read.bind(store);
  let left = 0, count = 0;
  store.read = name => { const loaded = real(name); if (left-- > 0) { const document = read(); document.annotations.push({ id: `other-${count += 1}`, text: "Saved by the editor" }); fs.writeFileSync(map, JSON.stringify(document)); } return loaded; };
  const edits = [{ op: "add_node", id: "orders", kind: "component", title: "Orders" }], by = { author: "Test", reason: "Plan" };
  left = 2;
  assert.ok(store.edit(edits, by).applied);
  assert.ok(read().nodes.some(node => node.id === "orders"));
  left = 2; store.undo();
  assert.ok(!read().nodes.some(node => node.id === "orders"));
  assert.equal(read().annotations.filter(item => item.id.startsWith("other-")).length, 4, "nothing of the other one is lost");
  left = 1;
  assert.throws(() => store.edit(edits, { ...by, revision: real().revision }), /map changed/, "an agent that names a revision is told");
});
