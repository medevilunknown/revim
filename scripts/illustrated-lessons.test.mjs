import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createHash, webcrypto } from "node:crypto";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../docs/illustrated-lessons.html", import.meta.url), "utf8");
const script = html.split("<script>")[1].split("</script>")[0];
const elements = {};
const document = {
  getElementById: id => elements[id] ??= {replaceChildren(...children) { this.children = children; }},
  createElement: () => ({})
};
const {demo, resolveSteps, reset} = runInNewContext(script + "\n;({demo,resolveSteps,reset})", {
  document, TextEncoder, TextDecoder, crypto: webcrypto
});
const digest = createHash("sha256").update(demo.map).digest("hex");

test("the demo is pinned and the answer closes on navigation", async () => {
  await reset();
  assert.equal(digest,demo.lesson.mapSha256);
  assert.equal(elements.verb.textContent,"calls");
  elements.challenge.open=true;
  elements.next.onclick();
  assert.equal(elements.verb.textContent,"reads");
  assert.equal(elements.challenge.open,false);
  assert.equal(elements.next.disabled,true);
  elements.prev.onclick();
  assert.equal(elements.prev.disabled,true);
});

test("invalid or misleading maps never load", () => {
  for (const breakMap of [
    m=>m.nodes.pop(), m=>m.nodes.push(m.nodes[0]),
    m=>m.relationships[0].certainty="inferred", m=>m.relationships[0].kind="imports",
    m=>m.relationships[0].source="report", m=>m.relationships[0].evidenceRefs=[],
    m=>m.relationships[0].evidenceRefs=["missing"], m=>m.project.name="other"
  ]) {
    const map=JSON.parse(demo.map);
    breakMap(map);
    assert.throws(()=>resolveSteps(map,demo.lesson,digest));
  }
  assert.throws(()=>resolveSteps(JSON.parse(demo.map),demo.lesson,"0".repeat(64)));
});

test("a rejected file leaves the previous view intact and text never becomes HTML",async()=>{
  await reset();
  document.getElementById("mapFile").files=[{arrayBuffer:async()=>new TextEncoder().encode(demo.map+" ")}];
  const lesson=JSON.parse(JSON.stringify(demo.lesson));
  lesson.steps[0].claim="<img src=x>";
  document.getElementById("lessonFile").files=[{text:async()=>JSON.stringify(lesson)}];
  await elements.open.onclick();
  assert.match(elements.error.textContent,/mismatch/);
  assert.equal(elements.claim.textContent,demo.lesson.steps[0].claim);
  document.getElementById("mapFile").files=[{arrayBuffer:async()=>new TextEncoder().encode(demo.map)}];
  await elements.open.onclick();
  assert.equal(elements.claim.textContent,"<img src=x>");
  assert.doesNotMatch(script,/innerHTML|insertAdjacentHTML/);
});

test("preview uses only built-in actions with the matched evidence IDs", async()=>{
  await reset();
  const preview=JSON.parse(elements.native.textContent);
  assert.equal(preview.protocolVersion,"1.0");
  assert.equal(preview.steps.length,2);
  assert.deepEqual(preview.steps[0].evidenceRefs,["e0"]);
  assert.deepEqual(preview.steps[0].actions.map(a=>a.type),["focus","highlight-relationships","show-evidence","annotate"]);
  assert.deepEqual(preview.steps[1].actions[1].relationshipIds,["r1"]);
});
