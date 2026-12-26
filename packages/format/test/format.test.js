import test from "node:test";
import assert from "node:assert/strict";
import { createEmptyRevim, parseRevim, serializeRevim, validateRevim } from "../out/index.js";

test("creates and round-trips a valid empty document", () => {
  const document = createEmptyRevim("Social");
  assert.equal(validateRevim(document).valid, true);
  assert.deepEqual(parseRevim(serializeRevim(document)), document);
});

test("rejects unknown relationship endpoints", () => {
  const document = createEmptyRevim("Social");
  document.relationships = [{
    id: "edge-1",
    source: "missing",
    target: "missing",
    kind: "uses"
  }];
  assert.equal(validateRevim(document).valid, false);
});
