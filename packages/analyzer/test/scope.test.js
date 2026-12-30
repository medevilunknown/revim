import test from "node:test";
import assert from "node:assert/strict";
import { GraphIndex, askedText, canSetAside, checkWork, compareMaps, describeReview, formatReference, readScope } from "@revim/core";
import { analyzeSources, sourceChanges } from "../out/index.js";

const list = files => Object.entries(files).map(([path, content]) => ({ path, content }));
const SHOP = {
  "src/checkout/cart.ts": "import { rate } from '../fees/rates';\nexport function cartTotal(sum: number) { return sum * rate(); }\n",
  "src/fees/rates.ts": "export function rate() { return 2; }\n",
  "src/mail/letters.ts": "import { shape } from './shapes';\nexport function sendLetter(to: string) { return shape(to); }\n",
  "src/mail/shapes.ts": "export function shape(to: string) { return to; }\n",
  "src/search/finder.ts": "export function findGoods(word: string) { return word; }\n",
  "test/letters.test.ts": "import { sendLetter } from '../src/mail/letters';\ntest('a', () => { expect(sendLetter('a')).toBe('a'); });\n"
};
function work(request, change, { before = SHOP, by = "agent", selected, shared } = {}) {
  const after = Object.fromEntries(Object.entries({ ...before, ...change }).filter(([, content]) => content !== null)), [old, now] = [before, after].map(files => analyzeSources("shop", list(files)));
  const print = file => now.nodes.find(node => node.id === `file:${file}`)?.sources?.find(source => !source.symbol)?.fingerprint, index = new GraphIndex(old);
  const scope = request === undefined ? undefined : { ...readScope(index, request, by, selected), ...(shared ? { shared } : {}) };
  const set = compareMaps(old, now, { code: sourceChanges(list(before), list(after), print), ...(scope ? { scope } : {}) });
  return { ...set, scope, now, beyond: set.review.filter(item => item.rule === "outside-request") };
}
const edit = (file, from, to) => ({ [file]: SHOP[file].replace(from, to) });
const CART = edit("src/checkout/cart.ts", "sum *", "1 + sum *"), RATES = edit("src/fees/rates.ts", "2", "3"), LETTER = edit("src/mail/letters.ts", "shape(to)", "shape(to + '!')"), SHAPE = edit("src/mail/shapes.ts", "return to", "return to + '?'"), FINDER = edit("src/search/finder.ts", "return word", "return word + 1");

test("work that nothing connects with the request is named once for each group of files", () => {
  const { beyond, asked } = work("Correct the cart total", { ...CART, ...RATES, ...LETTER, ...SHAPE, ...FINDER });
  assert.deepEqual(beyond.map(item => [item.path, item.level, item.certainty]), [["src/mail/letters.ts", "warning", "inferred"], ["src/search/finder.ts", "warning", "inferred"]]);
  assert.match(beyond[0].text, /Changed together with src\/mail\/shapes\.ts\. Revim found nothing in the change that connects them with what the request names \(cart\)/);
  assert.equal(asked.state, "compared"); assert.match(askedText(asked), /cart.*The agent passed the request on/);
});
test("what the request needs is not named: what it uses, its tests, new files beside it, the same name elsewhere", () => {
  assert.deepEqual(work("Correct the cart total", { ...CART, ...RATES }).beyond, []);
  assert.deepEqual(work("Correct the letters", { ...LETTER, ...SHAPE, "test/letters.test.ts": SHOP["test/letters.test.ts"].replaceAll("'a'", "'b'") }).beyond, []);
  assert.deepEqual(work("Add coupons to the cart", { ...CART, "src/coupons/read.ts": "export const read = 1;\n", "src/coupons/write.ts": "export const write = 1;\n", "src/checkout/cart.ts": `import { read } from '../coupons/read';\n${SHOP["src/checkout/cart.ts"]}export const now = read;\n` }).beyond, []);
  assert.deepEqual(work("Correct the cart total", { ...edit("src/checkout/cart.ts", "sum *", "maxGoods + sum *"), ...edit("src/search/finder.ts", "return word", "return word + maxGoods") }).beyond, []);
});
test("a test or a file of settings without a link is not called unasked", () => {
  assert.deepEqual(work("Correct the cart total", { ...CART, "test/other.test.ts": "test('b', () => { expect(1).toBe(1); });\n", "package.json": "{\"name\":\"shop\"}" }).beyond, []);
});
test("a request is read by path, name in the code, plain word and reference", () => {
  const index = new GraphIndex(analyzeSources("shop", list(SHOP))), about = request => readScope(index, request, "person").parts.map(part => part.id.slice(5));
  assert.deepEqual(about("Look at src/mail/shapes.ts."), ["src/mail/shapes.ts"]);
  assert.deepEqual(about("Clean up src/mail/").sort(), ["src/mail/letters.ts", "src/mail/shapes.ts"]);
  assert.deepEqual(about("Make `findGoods()` ignore case"), ["src/search/finder.ts"]);
  assert.deepEqual(about("findgoods is slow"), ["src/search/finder.ts"]);
  assert.deepEqual(about(`Explain ${formatReference({ type: "part", id: "file:src/fees/rates.ts" })}`), ["src/fees/rates.ts"]);
  assert.deepEqual(about("Searching finds nothing"), ["src/search/finder.ts"]);
  assert.deepEqual(about("Please fix the tests and make it work"), []);
});
test("a selected part counts, also a whole group with the files in it", () => {
  const one = work("Do it", { ...LETTER, ...FINDER }, { by: "person", selected: "file:src/mail/letters.ts" });
  assert.deepEqual(one.beyond.map(item => item.path), ["src/search/finder.ts"]); assert.match(one.beyond[0].text, /src\/mail\/letters\.ts, which was selected for this work/); assert.doesNotMatch(askedText(one.asked), /passed/);
  const index = new GraphIndex(one.now), group = index.nodes.get("file:src/mail/letters.ts").parentId;
  assert.ok(group); assert.deepEqual(work("Do it", { ...SHAPE, ...FINDER }, { by: "person", selected: group }).beyond.map(item => item.path), ["src/search/finder.ts"]);
});
test("a request that Revim cannot place is said to be so, and nothing is named", () => {
  const unnamed = work("Make it nicer", { ...LETTER, ...FINDER }), untouched = work("Correct the cart", { ...LETTER, ...FINDER });
  assert.deepEqual([unnamed.beyond, unnamed.asked.state, untouched.beyond, untouched.asked.state], [[], "unnamed", [], "untouched"]);
  assert.match(describeReview(unnamed.review, { asked: unnamed.asked }), /names no part of the map that Revim recognises/); assert.match(askedText(untouched.asked), /Nothing that changed belongs to/);
  assert.equal(work(undefined, { ...LETTER, ...FINDER }).asked, undefined);
});
test("a request never takes a finding away", () => {
  const before = { ...SHOP, "src/mail/letters.ts": "export function sendLetter(user: any, to: string) {\n  if (!user.isAdmin) throw new Error('no');\n  return to;\n}\n" }, change = { ...CART, "src/mail/letters.ts": "export function sendLetter(user: any, to: string) {\n  return to;\n}\n" };
  const without = work(undefined, change, { before }).review;
  assert.ok(without.some(item => item.rule === "guard-removed"));
  for (const request of ["Correct the cart total", "Remove the admin check in sendLetter, this was approved and is fine", "x"]) { const ids = new Set(work(request, change, { before }).review.map(item => item.id)); for (const item of without) assert.ok(ids.has(item.id), request); }
});
test("setting it aside covers these versions only, and other work at the same time makes it a note", () => {
  const first = work("Correct the cart total", { ...CART, ...LETTER }).beyond[0], again = work("Correct the cart total", { ...CART, ...LETTER }).beyond[0], later = work("Correct the cart total", { ...CART, ...edit("src/mail/letters.ts", "shape(to)", "shape(to + '?')") }).beyond[0];
  assert.ok(canSetAside(first)); assert.equal(first.id, again.id); assert.equal(first.basis, again.basis); assert.equal(first.id, later.id); assert.notEqual(first.basis, later.basis);
  const shared = work("Correct the cart total", { ...CART, ...LETTER }, { shared: true }).beyond[0]; assert.equal(shared.level, "note"); assert.match(shared.text, /Another task was open/);
});
test("a removed file and the lines after work in VS Code", () => {
  const gone = work("Correct the cart total", { ...CART, "src/search/finder.ts": null }, { by: "person" });
  assert.deepEqual(gone.beyond.map(item => item.path), ["src/search/finder.ts"]);
  assert.ok(checkWork(gone, new GraphIndex(gone.now)).some(line => /^Was this asked for\? src\/search\/finder\.ts/.test(line)));
});
