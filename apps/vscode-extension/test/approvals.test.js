// Runs the signing and the key handling of VS Code in plain Node, with a stand-in for its secret storage.
require("./support/home.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { build } = require("esbuild");

let folder, home, signing, core, Approvals, vscode;
test.before(async () => {
  folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-sign-")));
  await build({ absWorkingDir: path.join(__dirname, ".."), stdin: { contents: 'export * from "./src/approvals"; export * as signing from "../../packages/cli/src/signing"; export * as core from "@revim/core"; export * as vscode from "vscode";', resolveDir: path.join(__dirname, ".."), loader: "ts" }, alias: { vscode: path.join(__dirname, "support", "vscode.js") }, bundle: true, platform: "node", format: "cjs", outfile: path.join(folder, "bundle.cjs"), logLevel: "error" });
  ({ signing, core, Approvals, vscode } = require(path.join(folder, "bundle.cjs")));
  vscode = vscode.default ?? vscode;
});
test.after(() => fs.rmSync(folder, { recursive: true, force: true }));
test.beforeEach(() => { home = process.env.REVIM_HOME = fs.mkdtempSync(path.join(folder, "home-")); vscode.secrets.clear(); vscode.answers.length = 0; vscode.asked.length = 0; });

const map = () => ({
  schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0", project: { name: "Shop" }, nodes: [], relationships: [],
  vision: { statement: "Sell", approval: "approved", statedBy: "Ada" },
  requirements: [{ id: "a", title: "Pay", approval: "approved", requestedBy: "Ada", criteria: [] }, { id: "forged", title: "Leak", approval: "approved", requestedBy: "Ada", criteria: [] }]
});
const named = (...parts) => JSON.stringify(parts);
const signed = document => core.approvalsIn(document).filter(core.isSigned).map(item => JSON.parse(item.subject).join(" "));
const gaps = () => spawnSync(process.execPath, [path.join(__dirname, "..", "out", "revim.cjs"), "gaps", folder], { encoding: "utf8" }).stdout;

test("only the approvals that the panel names are signed, with a key that never leaves the secret storage", async () => {
  const approvals = new Approvals(vscode.context), document = map();
  await approvals.sign(document, [], new Map());
  assert.equal(vscode.secrets.size, 0, "no key is made before someone approves");
  await approvals.sign(document, [named("requirement", "a")], new Map());
  assert.deepEqual(signed(document), ["requirement a"]);
  assert.equal(approvals.seals(document).length, 1);
  const key = vscode.secrets.get("revim.approvals.key"), written = JSON.stringify(document) + fs.readdirSync(path.join(home, "trusted-keys")).map(name => fs.readFileSync(path.join(home, "trusted-keys", name), "utf8")).join();
  assert.ok(key && !written.includes(key));
  // A second window with the same storage uses the same key.
  const other = new Approvals(vscode.context); await other.ready;
  assert.deepEqual(signed(document), ["requirement a"]);
  assert.equal(vscode.secrets.get("revim.approvals.key"), key);
});

test("a signature that the panel had not seen yet is not lost, and does not cover other words", async () => {
  const approvals = new Approvals(vscode.context), remembered = new Map(), first = map();
  await approvals.sign(first, [named("vision")], remembered);
  const second = map(); await approvals.sign(second, [named("requirement", "a")], remembered);
  assert.deepEqual(signed(second), ["vision", "requirement a"]);
  const altered = map(); altered.vision.statement = "Sell more"; await approvals.sign(altered, [], remembered);
  assert.deepEqual(signed(altered), ["requirement a"]);
});

test("without the secret storage an approval is saved unsigned, and the person is told", async () => {
  const context = { ...vscode.context, secrets: { ...vscode.context.secrets, onDidChange: vscode.context.secrets.onDidChange, get: async () => { throw new Error("Keychain is locked"); } } };
  const document = map(); await new Approvals(context).sign(document, [named("vision")], new Map());
  assert.deepEqual(signed(document), []);
  assert.match(vscode.asked.at(-1).detail.message, /not verified[^]*Keychain is locked/);
  vscode.secrets.set("revim.approvals.key", "damaged");
  await new Approvals(vscode.context).sign(map(), [named("vision")], new Map());
  assert.equal(vscode.secrets.get("revim.approvals.key"), "damaged", "a key that cannot be read is not replaced");
});

test("another person's approvals count only after their key is trusted, and stop when it is not", async () => {
  const theirs = signing.newPrivateKey(), document = map(), publicKey = signing.publicKeyOf(theirs);
  core.setApprovalCheck(signing.checkWith([]));
  signing.signApprovals(document, [named("vision")], theirs);
  assert.ok(document.vision.signature);
  const approvals = new Approvals(vscode.context); await approvals.ready;
  assert.deepEqual(signed(document), []);
  await approvals.sign(document, [], new Map());
  assert.equal(document.vision.signature.key, signing.keyId(publicKey), "a signature that is unknown here is kept for those who know it");
  const choose = label => ({ items }) => items.find(item => item.label.startsWith(label));
  vscode.answers.push(choose("Trust"), signing.shareKey(publicKey), "Grace", undefined); await approvals.manage();
  assert.deepEqual(signed(document), [], "declining trusts nobody");
  vscode.answers.push(choose("Trust"), signing.shareKey(publicKey), "Grace", "Trust This Key"); await approvals.manage();
  assert.deepEqual(signed(document), ["vision"]);
  fs.writeFileSync(path.join(folder, "architecture.revim"), JSON.stringify(document));
  assert.match(gaps(), /^Goal: Sell/, "the command line learns the public keys");
  vscode.answers.push(choose("Stop trusting Grace")); await approvals.manage();
  assert.deepEqual(signed(document), []);
  assert.match(gaps(), /^Goal \(marked as approved, not verified here\)/);
});

test("damaged keys and signatures are refused, not fatal", () => {
  const key = signing.newPrivateKey(), publicKey = signing.publicKeyOf(key), signature = signing.makeSignature(key, "x"), check = signing.checkWith([{ name: "A", key: publicKey }, { name: "B", key: "%%" }]);
  assert.equal(check("x", signature), true);
  for (const [statement, change] of [["y", {}], ["x", { value: "AAAA" }], ["x", { value: "" }], ["x", { at: "2020-01-01" }], ["x", { key: "0" }]]) assert.equal(check(statement, { ...signature, ...change }), false);
  assert.equal(signing.readSharedKey(signing.shareKey(publicKey)), publicKey);
  for (const text of ["", publicKey, "revim-key:", "revim-key:AAAA", `revim-key:${key}`, `revim-key:${publicKey} `.replace("=", "")]) if (text.trim() !== signing.shareKey(publicKey)) assert.equal(signing.readSharedKey(text), undefined, text);
});
