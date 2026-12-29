import test from "node:test";
import assert from "node:assert/strict";
import { redact } from "../out/index.js";

// Exact, and far too slow for hostile text. It stays here as the judge.
const EXACT = /(?<=\b(?:password|passwd|secret|token|api[_-]?key)\s*[=:]\s*["']?)[^\s"',;]{8,}/gi;
test("values behind a label are hidden as by the exact pattern, also behind labels in a row", () => {
  const parts = ["password", "token", "api_key", "Secret", " ", "  ", "=", ":", '"', "'", ",", "abcdefgh", "x", "hunter2222", "\n", ";", "-"];
  let seed = 11, hidden = 0; const random = below => (seed = (seed * 1103515245 + 12345) % 2147483648) % below;
  for (let round = 0; round < 40_000; round += 1) {
    const text = Array.from({ length: 1 + random(9) }, () => parts[random(parts.length)]).join(""), exact = text.replace(EXACT, "[removed]");
    assert.equal(redact(text).text, exact, JSON.stringify(text)); if (exact !== text) hidden += 1;
  }
  assert.ok(hidden > 200, `${hidden} texts held a value`);
});
test("text made to be slow is searched in good time", () => { for (const part of [" ", "password", "password ", "password=", "://a:"]) { const start = performance.now(); redact(part.repeat(100_000)); assert.ok(performance.now() - start < 2000, part); } });
