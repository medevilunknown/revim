import test from "node:test";
import assert from "node:assert/strict";
import { route } from "../out/routing.js";
import { listIcons } from "../out/icons.js";

const from = { x: 0, y: 100, side: 1 }, to = { x: 1000, y: 100, side: -1 };
test("a clear wire is a single curve", () => {
  assert.equal(route(from, to, [{ x: 400, y: 400, width: 200, height: 100 }]).path.match(/C/g).length, 1);
});
test("a blocked wire detours around the obstacle by the shorter side", () => {
  const { path, label } = route(from, to, [{ x: 400, y: 60, width: 200, height: 200 }]);
  assert.match(path, /H\d/);
  assert.equal(label.y, 40);
});
test("the detour clears further obstacles met on the way", () => {
  const { label } = route(from, to, [{ x: 400, y: 60, width: 200, height: 200 }, { x: 500, y: 0, width: 200, height: 55 }, { x: 350, y: 250, width: 100, height: 400 }]);
  assert.equal(label.y, -20);
});
test("backward and very short wires fall back to a direct curve", () => {
  assert.doesNotMatch(route(to, from, [{ x: 400, y: 60, width: 200, height: 200 }]).path, /H/);
});
test("icons are unique, single-path vectors", () => {
  const icons = listIcons();
  assert.ok(icons.length > 30);
  assert.equal(new Set(icons.map(([id]) => id)).size, icons.length);
  assert.equal(new Set(icons.map(([, icon]) => icon.path)).size, icons.length);
  for (const [, icon] of icons) assert.match(icon.path, /^M[\d.\sA-Za-z,-]+$/);
});
