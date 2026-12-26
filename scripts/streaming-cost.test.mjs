import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, streamingCost } from "./streaming-cost.mjs";

const total = (input, name) => Number(streamingCost({ ...DEFAULTS, ...input }).options.find(option => option.name.startsWith(name)).total.toFixed(2));

test("matches the published prices, worked out by hand", () => {
  const input = { hours: 10, viewers: 100, kept: 10 };
  assert.equal(total(input, "Cloudflare"), 63); // 60,000 minutes delivered = $60, 600 stored = $3
  assert.equal(total(input, "AWS"), 80.5); // 10 h × $0.85 + 1,000 viewer hours × $0.072
  assert.equal(total(input, "LiveKit"), 155); // $50, minutes included, (1,125 − 250) GB × $0.12 = $105
});
test("small use fits the free plan, and nothing costs nothing except a server", () => {
  assert.equal(total({ hours: 2, viewers: 5 }, "LiveKit"), 0);
  assert.equal(total({ hours: 0, viewers: 0, kept: 0 }, "Cloudflare"), 0);
  assert.equal(total({ hours: 0, viewers: 0, kept: 0 }, "Your own"), DEFAULTS.serverPrice);
});
