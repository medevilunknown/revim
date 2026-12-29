import assert from "node:assert/strict";
import { test } from "node:test";
import { codeChanges, describeCode, isSettingsFile } from "../out/index.js";

const said = (file, before, after) => codeChanges(file, before, after).map(item => [item.kind, item.name, item.before, item.after]);
test("a value in plain JSON is named by the path to it", () => {
  assert.deepEqual(said("settings.json", '{ "signup": false }\n', '{ "signup": true }\n'), [["value", "signup", "false", "true"]]);
  const [change] = codeChanges("a.json", '{\n  "limits": {\n    "timeoutMs": 1000\n  }\n}\n', '{\n  "limits": {\n    "timeoutMs": 5000\n  }\n}\n');
  assert.equal(change.name, "limits.timeoutMs");
  assert.equal(change.line, 3);
  assert.match(change.note, /5 times as much/);
});
test("a value in plain YAML is named by the path to it", () => {
  assert.deepEqual(said("deploy.yaml", "spec:\n  replicas: 3\n", "spec:\n  replicas: 1\n"), [["value", "spec.replicas", "3", "1"]]);
  assert.deepEqual(said("a.yml", "steps:\n  - name: build\n    run: make\n  - name: test\n    run: make test\n", "steps:\n  - name: build\n    run: make\n  - name: test\n    run: make check\n"), [["value", "steps.test.run", "make test", "make check"]]);
  assert.deepEqual(said("a.yml", "on: [push]\nrun: |\n  one: 1\n  two\n", "on: [push]\nrun: |\n  one: 2\n  two\n"), [["value", "run", "one: 1 two", "one: 2 two"]]);
});
test("settings that come, go or move are told apart", () => {
  assert.deepEqual(said("a.json", '{ "a": 1, "b": 2 }', '{ "b": 2, "c": { "d": 3 } }'), [["removed", "a", "1", undefined], ["added", "c", undefined, '{"d":3}']]);
  assert.deepEqual(said("a.json", '{ "roles": ["owner"] }', '{ "roles": ["owner", "guest"] }'), [["added", "roles", undefined, "guest"]]);
  assert.deepEqual(said("a.json", '{ "order": ["a", "b"] }', '{ "order": ["b", "a"] }').map(item => item.slice(0, 2)), [["order", "order"]]);
  assert.deepEqual(said("a.json", '{ "id": "1" }', '{ "id": 1 }'), [["value", "id", '"1"', "1"]]);
});
test("spacing, comments, quotes and the order of keys change nothing", () => {
  assert.deepEqual(said("a.json", '{"a":1,"b":[1,2]}', '{\n  "b": [\n    1,\n    2\n  ],\n  "a": 1\n}\n'), []);
  assert.deepEqual(said("a.yml", "a: 1\nb: 'x'\nlist:\n- one\n- two\n", "# Note\nb: \"x\"\n\na: 1 # one\nlist:\n  - one\n  - two\n"), []);
});
test("a password in a settings file is never shown", () => {
  for (const [file, before, after] of [
    ["a.json", '{ "db": { "password": "hunter2" } }', '{ "db": { "password": "hunter3" } }'],
    ["a.yml", "env:\n  - name: DB_PASSWORD\n    value: hunter2\n", "env:\n  - name: DB_PASSWORD\n    value: hunter3\n"],
    ["s.yml", "kind: Secret\ndata:\n  user: aHVudGVyMg\n", "kind: Secret\ndata:\n  user: aHVudGVyMw\n"],
    ["a.json", '{}', '{ "server": { "apiKey": "hunter3" } }']
  ]) {
    const changes = codeChanges(file, before, after), text = JSON.stringify(changes) + changes.map(item => describeCode(item)).join();
    assert.equal(changes.length, 1, file);
    assert.doesNotMatch(text, /hunter|aHVud/, file);
  }
});
test("YAML that the small reader cannot follow is compared line by line, and broken JSON is left out", () => {
  assert.equal(said("a.yml", "a: {\n  b: 1 }\nc: 3\n", "a: {\n  b: 1 }\nc: 4\n")[0].at(-1), "4");
  assert.deepEqual(said("a.json", '{ "a": 1 }', '{ "a": '), []);
});
test("lists written by package managers are not settings", () => {
  for (const file of ["package.json", "tsconfig.json", ".github/dependabot.yml", "config/app.yaml"]) assert.equal(isSettingsFile(file), true, file);
  for (const file of ["package-lock.json", "pnpm-lock.yaml", "node_modules/a/package.json", "a.ts", "architecture.revim"]) assert.equal(isSettingsFile(file), false, file);
});
test("an entry that was replaced or renamed is one change", () => {
  assert.deepEqual(said("a.json", '{ "lib": ["dom", "es2020"] }', '{ "lib": ["dom", "es2022"] }'), [["value", "lib.2", "es2020", "es2022"]]);
  assert.deepEqual(said("a.yml", "steps:\n  - name: Build\n    run: make\n  - name: Old\n    run: test\n", "steps:\n  - name: Build\n    run: make\n  - name: New\n    run: test\n"), [["value", "steps.New.name", "Old", "New"]]);
});
