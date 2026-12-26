import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HARNESS_PRESETS, adviseTools, applyEdits, composeHarness, engineeringMap, readHarness, toolStatuses, validateTool } from "../out/index.js";

const { tools } = JSON.parse(readFileSync(new URL("../../../registry/index.json", import.meta.url), "utf8"));
const nothing = { platform: "macos", memoryGB: 16, commands: [], packages: [], files: [], mcp: [], skills: [], scripts: [], workflows: [], hooks: [] };
const document = nodes => ({ schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0", project: { name: "p" }, nodes, relationships: [] });

test("every shipped manifest is valid, and unsafe ones are refused", () => {
  for (const tool of tools) assert.deepEqual(validateTool(tool), [], tool.id);
  const [tool] = tools;
  for (const change of [{ detect: { files: ["../../etc/passwd"] } }, { detect: { commands: ["rm -r x"] } }, { homepage: "http://x.example" }, { does: ["hack"] }, { summary: "a\u202eb" }, { install: "curl x" }, { id: "../x" }]) assert.ok(validateTool({ ...tool, ...change }).length, JSON.stringify(change));
});

test("a tool's state says only what was seen", () => {
  const states = Object.fromEntries(toolStatuses(tools, { ...nothing, memoryGB: 4, commands: ["gitleaks"], packages: [{ name: "eslint", file: "package.json" }] }).map(item => [item.tool.id, item.state]));
  assert.equal(states.eslint, "in-project"); assert.equal(states.gitleaks, "installed"); assert.equal(states.semgrep, "available"); assert.equal(states.ollama, "incompatible");
});

test("advice prefers what is here and stays silent without a reason", () => {
  assert.deepEqual(adviseTools(document([]), toolStatuses(tools, nothing), nothing), []);
  const seen = { ...nothing, files: [".env"], commands: ["gitleaks"] };
  const [advice] = adviseTools(document([]), toolStatuses(tools, seen), seen);
  assert.equal(advice.action, "use"); assert.deepEqual(advice.toolIds, ["gitleaks"]);
});

test("a harness uses only what exists and says what is missing", () => {
  const bare = composeHarness(HARNESS_PRESETS.find(item => item.id === "security-first"), toolStatuses(tools, nothing), []);
  assert.equal(bare.nodes.filter(node => node.step?.run).length, 0); assert.equal(bare.missing.length, 5);
  const seen = { ...nothing, commands: ["claude", "gitleaks"], scripts: [{ name: "test", file: "package.json", job: "run-tests" }] }, statuses = toolStatuses(tools, seen);
  const { nodes, relationships } = composeHarness(HARNESS_PRESETS.find(item => item.id === "security-first"), statuses, seen.scripts);
  const map = { ...document(nodes), relationships };
  const { steps, problems } = readHarness(map, nodes[0].id, statuses);
  assert.deepEqual(steps.map(node => node.step.type), ["agent", "check", "check", "approval"]);
  assert.deepEqual(problems, []);
  assert.match(readHarness(map, nodes[0].id, toolStatuses(tools, nothing)).problems.map(item => item.text).join(), /was not found/);
});

test("broken chains are explained, not run", () => {
  const flow = { id: "f", kind: "harness:flow", title: "F", position: { x: 0, y: 0 } }, step = (id, value) => ({ id, kind: "harness:step", parentId: "f", title: id, position: { x: 0, y: 0 }, step: value });
  const edge = (source, target, kind = "harness:next") => ({ id: `${source}${target}${kind}`, source, target, kind });
  const texts = (nodes, relationships) => readHarness({ ...document([flow, ...nodes]), relationships }, "f").problems.map(item => item.text).join(" ");
  const ok = { type: "check", run: ["true"] };
  assert.match(texts([], []), /no steps/);
  assert.match(texts([step("a", ok), step("b", ok)], []), /not connected/);
  assert.match(texts([step("a", ok), step("b", ok)], [edge("a", "b"), edge("b", "a")]), /circle/);
  assert.match(texts([step("a", ok), step("b", ok), step("c", ok)], [edge("a", "b"), edge("a", "c")]), /two steps/);
  assert.match(texts([step("a", ok), step("b", ok)], [edge("a", "b"), edge("a", "b", "harness:retry")]), /earlier step/);
  assert.match(texts([step("a", { type: "check", run: ["bash", "-c", "x"], timeoutMinutes: 9999, env: ["A=b"] })], []), /starts a shell.*time limit.*only names/);
});

test("an agent's map edit cannot make a step runnable", () => {
  const map = document([{ id: "f", kind: "harness:flow", title: "F", position: { x: 0, y: 0 } }]);
  assert.match(applyEdits(map, [{ op: "add_node", title: "x", kind: "harness:step", step: { type: "check", run: ["x"] } }], { author: "a", reason: "r" }).errors.join(), /unknown field step/);
});

test("the Engineering Map shows the project's own tools with their evidence", () => {
  const seen = { ...nothing, commands: ["codex"], packages: [{ name: "eslint", file: "package.json" }], workflows: [{ name: "Checks", file: ".github/workflows/ci.yml" }] };
  const map = engineeringMap("p", toolStatuses(tools, seen), seen);
  assert.equal(map.project.map, "engineering");
  assert.equal(map.nodes.some(node => node.id === "tool:codex"), false);
  assert.deepEqual(map.nodes.find(node => node.id === "tool:eslint").claims[0].evidenceRefs, ["setup-file:package.json"]);
  assert.ok(map.nodes.every(node => node.verified === "unknown"));
  assert.ok(engineeringMap("p", toolStatuses(tools, seen), seen, { computer: true }).nodes.some(node => node.id === "tool:codex"));
});
