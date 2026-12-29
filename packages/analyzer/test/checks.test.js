import test from "node:test";
import assert from "node:assert/strict";
import { sourceChanges } from "../out/index.js";

/** What Revim says a test file no longer asks for. */
const weaker = (file, before, after) => sourceChanges([{ path: file, content: before }], [{ path: file, content: after }], () => "now")[file]?.weaker ?? [];
const js = (before, after) => weaker("a.test.ts", before, after);

test("a script test that asks for less is noticed", () => {
  const whole = "test('fee', () => { assert.equal(fee(1), 5); expect(fee(2)).toBe(10); });";
  assert.deepEqual(js(whole, "test('fee', () => { assert.equal(fee(1), 5); });"), ["1 assertion fewer"]);
  assert.deepEqual(js(whole, "test('fee', () => { assert.ok(fee(1)); expect(fee(2)).toBe(10); });"), ["1 exact assertion is now loose"]);
  assert.deepEqual(js(whole, "test('fee', () => { assert.equal(fee(1), 5); expect(fee(2)).toBeTruthy(); });"), ["1 exact assertion is now loose"]);
  assert.deepEqual(js(whole, whole.replace("test(", "test.skip(")), ["1 more skipped"]);
  assert.match(js(whole, whole.replace("test(", "test.only("))[0], /no longer run/);
  assert.deepEqual(js(whole, "// test('fee', () => { assert.equal(fee(1), 5); expect(fee(2)).toBe(10); });"), ["1 test fewer", "2 assertions fewer"], "commented out is gone");
});
test("a rewrite that asks for as much is not reported", () => {
  const one = "test('fee', () => { assert.equal(fee(1), 5); });";
  assert.deepEqual(js(one, "test('fee', () => { assert.ok(fee(1) === 5); });"), []);
  assert.deepEqual(js(one, "test('the fee', async () => {\n  // exact\n  assert.strictEqual(await fee(1), 5);\n});"), []);
  assert.deepEqual(js(one, `${one}\ntest('zero', () => { assert.ok(fee(0)); });`), [], "a new loose test takes nothing away");
  assert.deepEqual(js(one, "test('fee', () => { expect(fee(1)).toBe(5); });"), []);
});
test("tests in other languages are counted by their text", () => {
  const python = "def test_fee():\n    assert fee(1) == 5\n    assert fee(2) == 10\n";
  assert.deepEqual(weaker("test_fee.py", python, "def test_fee():\n    assert fee(1) == 5\n"), ["1 assertion fewer"]);
  assert.deepEqual(weaker("test_fee.py", python, "def test_fee():\n    assert fee(1)\n    assert fee(2) == 10\n"), ["1 exact assertion is now loose"]);
  assert.deepEqual(weaker("test_fee.py", python, `@pytest.mark.skip\n${python}`), ["1 more skipped"]);
  assert.deepEqual(weaker("test_fee.py", python, `${python}    # assert nothing\n`), []);
  const go = "func TestFee(t *testing.T) {\n\tassert.Equal(t, 5, Fee(1))\n}\n";
  assert.deepEqual(weaker("fee_test.go", go, "func TestFee(t *testing.T) {\n\tt.Skip(\"later\")\n\tassert.Equal(t, 5, Fee(1))\n}\n"), ["1 more skipped"]);
});
