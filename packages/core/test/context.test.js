import test from "node:test";
import assert from "node:assert/strict";
import { INTENTS, applyEdits, compileContext, formatReference, parseReferences, redact, resolveReference } from "../out/index.js";

const node = (id, extra = {}) => ({ id, kind: "component", title: id.split("/").pop(), position: { x: 0, y: 0 }, tags: ["auto-generated", "source-file"], ...extra });
const file = (path, extra = {}) => node(`file:${path}`, { parentId: "group:shop", sources: [{ path, line: 1 }, { path, line: 3, symbol: "run" }], ...extra });
const document = () => ({
  schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0", project: { name: "Shop" },
  nodes: [node("group:shop", { title: "Shop", tags: ["auto-generated"] }), file("a.ts"), file("b.ts", { title: "b" }), file("c.ts", { title: "b", parentId: undefined }), file("a.test.ts", { kind: "software:test", parentId: undefined })],
  relationships: [{ id: "import:file:a.ts->file:b.ts", source: "file:a.ts", target: "file:b.ts", kind: "imports", certainty: "confirmed", evidenceRefs: ["e1"] }, { id: "t", source: "file:a.test.ts", target: "file:a.ts", kind: "imports", certainty: "confirmed" }],
  evidence: [{ id: "e1", kind: "source", summary: "a imports b", source: { path: "a.ts", line: 7 } }],
  annotations: [{ id: "n", nodeId: "group:shop", text: "Prices are in cents" }, { id: "m", nodeId: "file:c.ts", text: "Unrelated" }]
});
const part = id => ({ type: "part", id });

test("a reference survives being pasted into a sentence", () => {
  const ids = ["file:src/app/(shop)/[id]/page.tsx", "group:My parts", "import:file:a.ts->file:b.ts"];
  const text = `Change ${ids.map(id => formatReference(part(id))).join(", then ")}. Also (${formatReference(part(ids[0]))}).`;
  assert.deepEqual(parseReferences(text), ids.map(part));
});
test("a name shared by two parts is reported, not guessed", () => {
  assert.deepEqual(resolveReference(document(), "b.ts").reference, part("file:b.ts"));
  assert.deepEqual(resolveReference(document(), "shop").reference, part("group:shop"));
  assert.deepEqual(resolveReference(document(), "b"), { candidates: ["file:b.ts", "file:c.ts"] });
  assert.deepEqual(resolveReference(document(), "revim:part/file:gone.ts"), { candidates: [] });
});
test("context holds what surrounds the selection and nothing else, and is the same every time", () => {
  const first = compileContext(document(), [part("file:a.ts")], INTENTS.secure.objective);
  assert.equal(first.text, compileContext(document(), [part("file:a.ts")], INTENTS.secure.objective).text);
  assert.match(first.text, /a\.ts imports b \[file:a\.ts -> file:b\.ts\] confirmed, a\.ts:7/);
  assert.match(first.text, /- a\.test\.ts/);
  assert.match(first.text, /Prices are in cents/);
  assert.doesNotMatch(first.text, /Unrelated|c\.ts/);
  assert.deepEqual(first.files, ["a.ts"]);
  assert.equal(first.characters, first.text.length);
});
test("a section can be left out, and long context says what it dropped", () => {
  const cut = compileContext(document(), [part("file:a.ts")], "Do it", { exclude: ["notes"] });
  assert.doesNotMatch(cut.text, /Prices/);
  assert.equal(cut.sections.find(item => item.id === "notes").included, false);
  const big = document();
  for (let i = 0; i < 400; i += 1) big.relationships.push({ id: `e${i}`, source: "file:a.ts", target: "file:c.ts", kind: "uses", certainty: "inferred" });
  const small = compileContext(big, [part("file:a.ts")], "Do it", { maxCharacters: 3000 });
  assert.ok(small.characters <= 3000, String(small.characters));
  assert.match(small.text, /more, left out for length/);
});
test("a connection or a requirement can be the selection", () => {
  assert.match(compileContext(document(), [{ type: "connection", id: "import:file:a.ts->file:b.ts" }], "Explain").text, /exports run:3/);
  const planned = applyEdits(document(), [{ op: "add_requirement", id: "r", title: "Pay", criteria: ["A card is charged"], nodeIds: ["file:b.ts"] }], { author: "Ada", reason: "", actor: "person" }).document;
  assert.match(compileContext(planned, [{ type: "requirement", id: "r" }], "Finish it").text, /A card is charged \(not checked\)/);
  assert.throws(() => compileContext(document(), [part("file:gone.ts")], "x"), /Not on this map/);
  assert.throws(() => compileContext(document(), [], "x"), /Select/);
});
test("text shaped like a credential is blanked out", () => {
  const secret = ["gh", "p_", "a".repeat(36)].join("");
  assert.deepEqual(redact(`token ${secret} and postgres://me:hunter22@db`), { text: "token [removed] and postgres://me:[removed]@db", count: 2 });
  const leaky = document(); leaky.annotations[0].text = `use ${secret}`;
  const result = compileContext(leaky, [part("file:a.ts")], "Do it");
  assert.equal(result.redactions, 1);
  assert.ok(!result.text.includes(secret));
  assert.equal(redact("the token is checked and the password field is empty").count, 0);
});
