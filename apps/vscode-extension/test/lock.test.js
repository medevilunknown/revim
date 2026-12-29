// Several real processes fight for one lock whose owner keeps dying.
require("./support/home.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { buildSync } = require("esbuild");

const WORKER = `
const fs = require("node:fs"), { exclusively } = require("./lock.cjs"), [dead, rounds] = process.argv.slice(2).map(Number);
const wait = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1);
for (let round = 0; round < rounds; round += 1) exclusively("the.lock", () => {
  // Nobody else may be in here, and nothing that is written here may be lost.
  fs.writeFileSync("inside", "", { flag: "wx" });
  const count = Number(fs.readFileSync("count", "utf8")); wait(); fs.writeFileSync("count", String(count + 1));
  fs.rmSync("inside");
  // Now and then it ends as if it had been stopped by force: its lock stays, with the number of a process that is gone.
  if (round % 3 === 0) fs.writeFileSync("the.lock", dead + " gone-" + process.pid + "-" + round);
});`;

test("a lock left by a dead process is taken over by one process at a time", { timeout: 60_000 }, async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "revim-lock-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  buildSync({ entryPoints: [path.join(__dirname, "../../../packages/cli/src/lock.ts")], bundle: true, platform: "node", format: "cjs", outfile: path.join(folder, "lock.cjs") });
  fs.writeFileSync(path.join(folder, "worker.cjs"), WORKER); fs.writeFileSync(path.join(folder, "count"), "0");
  const { pid: dead } = spawnSync(process.execPath, ["-e", ""]), workers = 8, rounds = 60;
  const ends = await Promise.all(Array.from({ length: workers }, () => new Promise(resolve => {
    const child = spawn(process.execPath, ["worker.cjs", dead, rounds], { cwd: folder, stdio: ["ignore", "ignore", "pipe"] }); let errors = "";
    child.stderr.on("data", chunk => { errors += chunk; }); child.on("exit", code => resolve(code ? /^\w*Error.*/m.exec(errors)?.[0] ?? errors : ""));
  })));
  assert.deepEqual(ends.filter(Boolean), [], "two were inside at once, or one waited for nobody");
  assert.equal(fs.readFileSync(path.join(folder, "count"), "utf8"), String(workers * rounds));
  assert.deepEqual(fs.readdirSync(folder).filter(name => /\.lock\./.test(name)), [], "leftovers remain");
});
