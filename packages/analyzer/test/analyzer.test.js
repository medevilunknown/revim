import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, mergeGeneratedDocument } from "../out/index.js";

test("indexes local imports and external packages with source evidence", () => {
  const document = analyzeSources("Sample", [
    {
      path: "src/main.ts",
      content: `import {
  helper
} from "./helper.js";
import React from "react";
// import "not-a-real-dependency";
export { value } from "./data";`
    },
    { path: "src/helper.ts", content: "export const helper = () => 1;" },
    { path: "src/data/index.ts", content: "export const value = 1;" }
  ]);

  assert.deepEqual(
    document.relationships.filter(edge => edge.id.startsWith("import:")).map(edge => [edge.source, edge.target]),
    [
      ["file:src/main.ts", "external:react"],
      ["file:src/main.ts", "file:src/data/index.ts"],
      ["file:src/main.ts", "file:src/helper.ts"]
    ]
  );
  assert.equal(document.evidence.find(item => item.id === document.relationships[0].evidenceRefs[0]).summary, 'imports React from "react"');
  assert.equal(document.nodes.some(node => node.id === "external:not-a-real-dependency"), false);
});

test("places connected files closer together than unrelated components", () => {
  const document = analyzeSources("Sample", [
    { path: "src/a.ts", content: "" },
    { path: "src/main.ts", content: 'import "./helper";' },
    { path: "src/helper.ts", content: "" },
    { path: "src/z.ts", content: "" }
  ]);
  const position = id => document.nodes.find(node => node.id === id).position;
  const distance = (left, right) =>
    Math.hypot(left.x - right.x, left.y - right.y);
  const connectedDistance = distance(position("file:src/main.ts"), position("file:src/helper.ts"));
  const nearestUnrelatedDistance = Math.min(
    distance(position("file:src/main.ts"), position("file:src/a.ts")),
    distance(position("file:src/main.ts"), position("file:src/z.ts"))
  );

  assert.ok(connectedDistance < nearestUnrelatedDistance);
});

test("rejects paths outside the workspace", () => {
  assert.throws(() => analyzeSources("Sample", [{ path: "../secret.ts", content: "" }]), /escapes the workspace/);
});

test("resolves TypeScript path aliases to local files", () => {
  const document = analyzeSources("Sample", [
    { path: "src/main.ts", content: 'import { value } from "@/shared/value";' },
    { path: "src/shared/value.ts", content: "export const value = 1;" }
  ], [
    {
      path: "tsconfig.json",
      content: JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "@/*": ["src/*"] }
        }
      })
    }
  ]);

  assert.deepEqual(
    document.relationships.filter(edge => edge.id.startsWith("import:")).map(edge => [edge.source, edge.target]),
    [["file:src/main.ts", "file:src/shared/value.ts"]]
  );
});

test("connects manual nodes to generated files referenced by path", () => {
  const generated = analyzeSources("Sample", [
    { path: "src/main.ts", content: "" }
  ]);
  const updated = mergeGeneratedDocument(generated, {
    nodes: [{
      id: "feature:feed",
      kind: "feature",
      title: "Feed",
      position: { x: 10, y: 10 },
      sources: [{ path: "src/main.ts", line: 7 }]
    }]
  });

  assert.deepEqual(
    updated.relationships.filter(edge => edge.id.startsWith("source-ref:")).map(edge => [edge.source, edge.target]),
    [["feature:feed", "file:src/main.ts"]]
  );
});

test("preserves manual nodes, connections, annotations, views, and generated layout", () => {
  const generated = analyzeSources("Sample", [
    { path: "src/main.ts", content: 'import "./helper";' },
    { path: "src/helper.ts", content: "" }
  ]);
  generated.nodes[0].position = { x: 900, y: 700 };
  const previous = {
    ...generated,
    nodes: [
      ...generated.nodes,
      {
        id: "manual:note",
        kind: "feature",
        title: "Manual feature",
        position: { x: 20, y: 30 }
      }
    ],
    relationships: [
      ...generated.relationships,
      { id: "manual:edge", source: "manual:note", target: generated.nodes[0].id, kind: "uses" }
    ],
    annotations: [{ id: "note", nodeId: "manual:note", text: "Keep me" }],
    views: [{ id: "overview", name: "Overview" }]
  };

  const updated = mergeGeneratedDocument(generated, previous);
  assert.deepEqual(updated.nodes.find(node => node.id === generated.nodes[0].id).position, { x: 900, y: 700 });
  assert.equal(updated.nodes.some(node => node.id === "manual:note"), true);
  assert.equal(updated.relationships.some(edge => edge.id === "manual:edge"), true);
  assert.deepEqual(updated.annotations, previous.annotations);
  assert.deepEqual(updated.views, previous.views);
});

test("shows inferred capabilities first and retains imports as drill-down evidence", () => {
  const document = analyzeSources("Shop", [
    { path: "src/features/checkout/page.tsx", content: 'import { price } from "../catalog/price"; import "react";' },
    { path: "src/features/catalog/price.ts", content: "export const price = 12;" }
  ]);
  const roots = document.nodes.filter(node => !node.parentId);
  assert.deepEqual(roots.map(node => node.title), ["External dependencies", "Catalog", "Checkout"]);
  assert.ok(roots.every(node => node.claims[0].certainty === "inferred" && node.verified === "unknown"));
  const checkout = document.nodes.find(node => node.id === "file:src/features/checkout/page.tsx");
  assert.equal(checkout.parentId, "group:src/features/checkout");
  const edge = document.relationships.find(edge => edge.source === checkout.parentId && edge.target === "group:src/features/catalog");
  assert.equal(edge.kind, "depends-on");
  assert.equal(edge.certainty, "inferred");
  assert.deepEqual(edge.evidenceRefs, ["import-site:src/features/checkout/page.tsx:1"]);
  assert.equal(document.relationships.find(edge => edge.source === checkout.id).kind, "imports");
});

test("reanalysis keeps identities and saved positions without duplicating summary edges", () => {
  const inputs = [
    { path: "src/features/cart/main.ts", content: 'import "../account/main";' },
    { path: "src/features/account/main.ts", content: "" }
  ];
  const initial = analyzeSources("Shop", inputs);
  initial.nodes.find(node => node.id === "group:src/features/cart").position = { x: 721, y: 319 };
  initial.nodes.find(node => node.id === "file:src/features/cart/main.ts").position = { x: 42, y: 98 };
  const next = mergeGeneratedDocument(analyzeSources("Shop", inputs.reverse()), initial);
  const again = mergeGeneratedDocument(analyzeSources("Shop", inputs), next);
  assert.deepEqual(again, next);
  assert.deepEqual(again.nodes.find(node => node.id === "group:src/features/cart").position, { x: 721, y: 319 });
  assert.deepEqual(again.nodes.find(node => node.id === "file:src/features/cart/main.ts").position, { x: 42, y: 98 });
  assert.equal(new Set(again.relationships.map(edge => edge.id)).size, again.relationships.length);
  const removed = mergeGeneratedDocument(analyzeSources("Shop", [inputs.find(input => input.path.includes("account"))]), again);
  assert.equal(removed.nodes.some(node => node.id === "group:src/features/cart"), false);
  assert.equal(removed.relationships.some(edge => edge.id.startsWith("group-dependency:")), false);
});

test("a syntax error is reported instead of publishing the file as complete", () => {
  const problems = [];
  const document = analyzeSources("Sample", [{ path: "src/main.ts", content: 'import { from "./missing";' }], [], { problems });
  assert.deepEqual([problems[0].path, problems[0].line, problems[0].usedEarlierVersion], ["src/main.ts", 1, false]);
  assert.equal(document.nodes.find(node => node.id === "file:src/main.ts").claims.at(-1).certainty, "unknown");
});

test("preserves manual parent groups and custom presentation metadata", () => {
  const generated = analyzeSources("Sample", [{ path: "src/main.ts", content: 'import "react";' }]);
  const file = generated.nodes.find(node => node.id === "file:src/main.ts");
  const previous = structuredClone(generated);
  previous.nodes.find(node => node.id === file.id).parentId = "manual:feature";
  previous.nodes.find(node => node.id === file.id).icon = "custom-source";
  previous.nodes.push({ id: "manual:feature", kind: "feature", title: "My feature", position: { x: 0, y: 0 } });
  const next = mergeGeneratedDocument(generated, previous);
  assert.equal(next.nodes.find(node => node.id === file.id).parentId, "manual:feature");
  assert.equal(next.nodes.find(node => node.id === file.id).icon, "custom-source");
  assert.ok(next.relationships.some(edge => edge.source === "manual:feature" && edge.target === "group:external"));
  assert.equal(next.relationships.some(edge => edge.source === "group:application" && edge.target === "group:external"), false);
});

const manualFeature = (id, extra = {}) => ({ id, kind: "feature", title: id, position: { x: 0, y: 0 }, tags: ["manual"], ...extra });

test("module comments become documented claims with evidence; licence headers do not", () => {
  const document = analyzeSources("Docs", [
    { path: "src/a.ts", content: "// Turns orders into invoices.\nexport function invoice() {}\n" },
    { path: "src/b.ts", content: "/* Copyright 2026 Example. All rights reserved. */\nexport const b = 1;\n" }
  ]);
  const a = document.nodes.find(node => node.id === "file:src/a.ts"), b = document.nodes.find(node => node.id === "file:src/b.ts");
  assert.equal(a.summary, "Turns orders into invoices.");
  const claim = a.claims.find(item => item.plane === "documented");
  assert.ok(document.evidence.some(item => item.id === claim.evidenceRefs[0] && item.source.path === "src/a.ts"));
  const { fingerprint, ...source } = a.sources[1];
  assert.deepEqual(source, { path: "src/a.ts", line: 2, symbol: "invoice" });
  assert.match(fingerprint, /^[\w-]{12}$/);
  assert.equal(b.summary, "Exports b.");
  assert.ok(!b.claims?.some(item => item.plane === "documented"));
});

test("a file that only passes on exports says so", () => {
  const document = analyzeSources("Barrel", [{ path: "src/index.ts", content: 'export * from "./a.js";\n' }, { path: "src/a.ts", content: "export const a = 1;\n" }]);
  assert.equal(document.nodes.find(node => node.id === "file:src/index.ts").summary, "Passes on the exports of a.");
});

test("workspace package imports resolve to local source and node builtins are normalised", () => {
  const document = analyzeSources("Mono", [
    { path: "packages/core/src/index.ts", content: "export const core = 1;\n" },
    { path: "apps/web/src/main.ts", content: 'import { core } from "@x/core";\nimport fs from "fs";\nimport path from "node:path";\n' }
  ], [{ path: "packages/core/package.json", content: '{\n  "name": "@x/core",\n  "description": "Shared rules",\n  "main": "./out/index.js"\n}' }]);
  assert.ok(document.relationships.some(edge => edge.source === "file:apps/web/src/main.ts" && edge.target === "file:packages/core/src/index.ts"));
  assert.deepEqual(document.nodes.filter(node => node.kind === "external").map(node => node.title).sort(), ["node:fs", "node:path"]);
  assert.equal(document.nodes.find(node => node.id === "group:packages/core").summary, "Shared rules.");
});

test("large groups gain a nested level", () => {
  const sources = ["read", "write"].flatMap(part => Array.from({ length: 8 }, (_, i) => ({ path: `packages/store/src/${part}/f${i}.ts`, content: `export const f${i} = ${i};\n` })));
  const document = analyzeSources("Large", sources);
  const inner = document.nodes.filter(node => node.kind === "subfeature");
  assert.equal(inner.length, 2);
  assert.ok(inner.every(node => node.parentId === "group:packages/store"));
});

test("new files join the maintained part that owns their folder, without covering existing cards", () => {
  const sources = ["a", "b"].map(name => ({ path: `src/${name}.ts`, content: `export const ${name} = 1;\n` }));
  const first = analyzeSources("Adopt", sources);
  first.nodes.push(manualFeature("feature:mine"));
  for (const node of first.nodes) if (node.tags.includes("source-file")) node.parentId = "feature:mine";
  const merged = mergeGeneratedDocument(analyzeSources("Adopt", [...sources, { path: "src/c.ts", content: "export const c = 1;\n" }, { path: "lib/d.ts", content: "export const d = 1;\n" }]), first);
  const byId = new Map(merged.nodes.map(node => [node.id, node]));
  assert.equal(byId.get("file:src/c.ts").parentId, "feature:mine");
  assert.notEqual(byId.get("file:lib/d.ts").parentId, "feature:mine");
  const cards = merged.nodes.filter(node => node.parentId === "feature:mine");
  for (const a of cards) for (const b of cards) if (a !== b) assert.ok(Math.abs(a.position.x - b.position.x) >= 264 || Math.abs(a.position.y - b.position.y) >= 196);
});

test("summary wires are confirmed between maintained parts and inferred between guessed ones", () => {
  const sources = [{ path: "features/a/x.ts", content: 'import "../b/y";\n' }, { path: "features/b/y.ts", content: "export const y = 1;\n" }];
  const first = analyzeSources("Certainty", sources);
  assert.equal(first.relationships.find(edge => edge.id.startsWith("group-dependency:")).certainty, "inferred");
  first.nodes.push(manualFeature("A"), manualFeature("B"));
  first.nodes.find(node => node.id === "file:features/a/x.ts").parentId = "A";
  first.nodes.find(node => node.id === "file:features/b/y.ts").parentId = "B";
  const merged = mergeGeneratedDocument(analyzeSources("Certainty", sources), first);
  assert.equal(merged.relationships.find(edge => edge.id === "group-dependency:A->B").certainty, "confirmed");
  assert.ok(!merged.nodes.some(node => node.tags?.includes("feature-group")), "emptied guessed groups disappear");
});

test("a claim loses its confirmation when its evidence disappears; manual evidence stays", () => {
  const sources = [{ path: "src/a.ts", content: "// Explains the first module.\nexport const a = 1;\n" }];
  const first = analyzeSources("Stale", sources);
  first.evidence.push({ id: "review:1", kind: "manual", summary: "Reviewed" });
  first.nodes.push(manualFeature("m", { claims: [
    { plane: "documented", certainty: "confirmed", text: "x", evidenceRefs: ["doc:src/a.ts:1"] },
    { plane: "verified", certainty: "confirmed", text: "y", evidenceRefs: ["review:1"] }] }));
  const merged = mergeGeneratedDocument(analyzeSources("Stale", [{ path: "src/a.ts", content: "export const a = 1;\n" }]), first);
  const node = merged.nodes.find(item => item.id === "m");
  assert.deepEqual(node.claims.map(claim => claim.certainty), ["unknown", "confirmed"]);
  assert.ok(!merged.nodes.find(item => item.id === "file:src/a.ts").claims?.some(claim => claim.plane === "documented"));
});

test("evidence names what an import takes, and a test of the built file counts for its source", () => {
  const document = analyzeSources("T", [
    { path: "pkg/src/pay.ts", content: "export const charge = 1;\nexport default 2;" },
    { path: "pkg/test/pay.test.js", content: 'import pay, { charge as c } from "../out/pay.js";\nconst { refund } = require("../dist/pay");\nimport "../out/gone.js";' }
  ]);
  const edge = document.relationships.find(item => item.id === "import:file:pkg/test/pay.test.js->file:pkg/src/pay.ts"), texts = edge.evidenceRefs.map(id => document.evidence.find(item => item.id === id).summary);
  assert.deepEqual(texts, ['imports pay, charge from "../out/pay.js"', 'imports refund from "../dist/pay"']);
  assert.match(JSON.stringify(document.nodes.find(item => item.id === "file:pkg/test/pay.test.js").claims), /gone\.js/);
});
test("one file nested too deeply does not stop the reading of the others", () => {
  for (const text of [`export const a = ${"(".repeat(200_000)}`, `export const a = ${"1+".repeat(20_000)}1;`, `export const a = b${".c()".repeat(20_000)};`]) {
    const problems = [], map = analyzeSources("x", [{ path: "a.ts", content: text }, { path: "b.ts", content: 'export const b = 1;\n' }, { path: "c.ts", content: 'import { b } from "./b";\nexport const c = b;\n' }], [], { problems });
    assert.deepEqual(problems.map(item => [item.path, item.message]), [["a.ts", "Nested too deeply to be read"]]);
    assert.ok(map.relationships.some(edge => edge.source === "file:c.ts" && edge.target === "file:b.ts"));
    assert.match(map.nodes.find(node => node.id === "file:a.ts").claims.map(claim => claim.text).join(), /Not read/);
  }
});
