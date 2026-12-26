const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzeSources, mergeGeneratedDocument } = require("../out/analyzer.test.js");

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
    document.relationships.map(edge => [edge.source, edge.target]),
    [
      ["file:src/main.ts", "external:react"],
      ["file:src/main.ts", "file:src/data/index.ts"],
      ["file:src/main.ts", "file:src/helper.ts"]
    ]
  );
  assert.equal(document.relationships[0].evidence[0], 'src/main.ts:4 imports "react"');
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
    document.relationships.map(edge => [edge.source, edge.target]),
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
    updated.relationships.map(edge => [edge.source, edge.target]),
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
