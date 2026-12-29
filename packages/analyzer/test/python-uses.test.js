import test from "node:test";
import assert from "node:assert/strict";
import { applyEdits, basisHolds, GraphIndex, requirementBasis, requirementStatus, setApprovalCheck } from "@revim/core";
import { analyzeSources, codeChanges, mergeGeneratedDocument } from "../out/index.js";
import { readPythonFlow } from "../out/pyflow.js";

const read = sources => { let uses; const list = Object.entries(sources).map(([path, content]) => ({ path, content })); const document = analyzeSources("Shop", list, [], { uses: graph => { uses = graph; } }); return { document, uses }; };

const direct = (sources, file, name) => read(sources).uses.usersOf(file, name).filter(item => item.distance === 1).map(item => `${item.path}#${item.symbol}`).sort();
const usesOf = (code, name) => [...readPythonFlow(code).definitions.find(item => item.name === name).uses].sort();

test("a name in a string or a comment is not a use, and one inside an f-string is", () => {
  const code = 'RATE = 1\nOTHER = 2\ndef a():\n    # OTHER\n    return "OTHER" + f"{RATE:>{4}} OTHER {{OTHER}}"\n';
  assert.deepEqual(usesOf(code, "a"), ["RATE"]);
});
test("a parameter, a local name and a loop name hide the name outside", () => {
  const code = "x = 1\ny = 2\ndef a(x):\n    y = x\n    return y\ndef b():\n    return [x for x in range(3)]\ndef c():\n    global y\n    y = 3\ndef d():\n    return x\n";
  assert.deepEqual(usesOf(code, "a"), []);
  assert.deepEqual(usesOf(code, "b"), []);
  assert.deepEqual(usesOf(code, "d"), ["x"]);
});
test("a class body is not a scope for its methods", () => {
  const code = "limit = 1\nclass Shop:\n    limit = 2\n    def open(self):\n        return limit\n";
  assert.deepEqual(usesOf(code, "Shop.open"), ["limit"]);
});
test("code with a string that never ends is not judged", () => assert.equal(readPythonFlow('a = """open\n'), undefined));

const app = {
  "shop/__init__.py": "from .config import RATE as DEFAULT_RATE\nfrom .price import *\n",
  "shop/config.py": 'RATE = 5\nTITLE = "Shop"\n',
  "shop/price.py": "from . import config\nfrom .config import RATE\ndef commission(amount):\n    return amount * RATE\nclass Bill:\n    def total(self):\n        return commission(1)\n    def name(self):\n        return config.TITLE\n",
  "shop/late.py": "def pay():\n    from shop import commission\n    return commission(2)\n",
  "main.py": "import shop\nimport shop.config\ndef rate():\n    return shop.DEFAULT_RATE\ndef title():\n    return shop.config.TITLE\n"
};
test("uses are followed through relative imports, packages, stars, modules and imports inside a function", () => {
  assert.deepEqual(direct(app, "shop/config.py", "RATE"), ["main.py#rate", "shop/price.py#commission"]);
  assert.deepEqual(direct(app, "shop/config.py", "TITLE"), ["main.py#title", "shop/price.py#Bill.name"]);
  assert.deepEqual(direct(app, "shop/price.py", "commission"), ["shop/late.py#pay", "shop/price.py#Bill.total"]);
});
test("a changed Python value and method name who uses them", () => {
  const { uses } = read(app);
  const [value] = codeChanges("shop/config.py", app["shop/config.py"].replace("5", "8"), app["shop/config.py"], uses);
  assert.equal(value.read, "text");
  assert.ok(value.users.some(item => item.path === "shop/price.py" && item.symbol === "commission"));
  const [inside] = codeChanges("shop/price.py", app["shop/price.py"].replace("config.TITLE", "config.OLD"), app["shop/price.py"], uses);
  assert.equal(inside.in, "Bill.name");
});

const confirmed = () => applyEdits(read(app).document, [{ op: "add_requirement", id: "r", title: "Commission is 5", criteria: ["Five"], nodeIds: ["file:shop/late.py"] }, { op: "check_criterion", id: "r", criterionId: "criterion-1", result: "passed" }], { author: "Ada", reason: "", actor: "person" }).document;
const later = (before, edits) => mergeGeneratedDocument(read({ ...app, ...edits }).document, before);
const stateOf = document => requirementStatus(new GraphIndex(document), document.requirements[0]).state;
test("a confirmation goes stale when a Python value it uses changes in another file, and only then", t => {
  // The signature is accepted as it is. Whether the code changed is what counts here.
  setApprovalCheck(() => true); t.after(() => setApprovalCheck(() => false));
  const before = confirmed(), [requirement] = before.requirements;
  requirement.signature = requirement.criteria[0].signature = { key: "k", at: "now", value: "v" };
  assert.equal(stateOf(before), "verified");
  assert.equal(stateOf(later(before, { "shop/config.py": app["shop/config.py"].replace("5", "8") })), "recheck");
  assert.equal(stateOf(later(before, { "shop/config.py": app["shop/config.py"].replace('"Shop"', '"Store"') })), "verified");
  assert.equal(stateOf(later(before, { "shop/config.py": `# A note.\n${app["shop/config.py"]}` })), "verified");
});
test("a confirmation from before Python uses were followed stays valid until its own code changes", () => {
  const { document } = read(app), index = new GraphIndex(document), ids = ["file:shop/late.py"];
  const old = structuredClone(document);
  for (const node of old.nodes) for (const source of node.sources ?? []) if (source.path.endsWith(".py")) delete source.relies;
  const basis = requirementBasis(new GraphIndex(old), ids, [], 3);
  assert.ok(basis.startsWith("3:"));
  assert.ok(basisHolds(index, ids, basis));
  assert.ok(requirementBasis(index, ids).startsWith("4:"));
});
