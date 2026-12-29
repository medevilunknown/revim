require("./support/home.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { buildSync } = require("esbuild");

// The file itself, without the rest of the program and without a network.
const built = { exports: {} };
new Function("module", "exports", "require", buildSync({ entryPoints: [path.join(__dirname, "../../../packages/cli/src/updates.ts")], bundle: true, write: false, format: "cjs", platform: "node" }).outputFiles[0].text)(built, built.exports, require);
const { checkUpdates, describeUpdates, isNewer, readGitHub } = built.exports;

const tool = (id, more) => ({ id, name: id, repository: `https://github.com/acme/${id}`, checked: { date: "2026-12-01", version: "1.9.0", source: "x" }, ...more });
const github = answers => { const asked = []; return { asked, read: async address => { asked.push(address); const value = answers[address.replace("https://api.github.com/repos/acme/", "")]; if (value instanceof Error) throw value; return value; } }; };

test("versions are compared as numbers, and unreadable ones are not called newer", () => {
  assert.equal(isNewer("1.9.0", "v1.10.0"), true);
  assert.equal(isNewer("1.9", "1.9.0"), false);
  assert.equal(isNewer("2.0.0", "1.99.9"), false);
  assert.equal(isNewer("nightly", "1.2.3"), false);
});
test("a newer version, an archived project and notices since the last look are reported", async () => {
  const notice = (id, date) => ({ ghsa_id: id, severity: "high", summary: "Reads\u001b[31m any file\nof yours", published_at: `${date}T10:00:00Z` });
  const { read, asked } = github({
    "a": { archived: false }, "a/releases/latest": { tag_name: "v1.10.0", published_at: "2026-12-20T00:00:00Z" },
    "a/security-advisories?state=published&per_page=30": [notice("GHSA-aaaa-bbbb-cccc", "2026-12-15"), notice("GHSA-dddd-eeee-ffff", "2026-11-01"), notice("../../evil", "2026-12-16")],
    "b": { archived: true }, "c": { archived: false }, "c/releases/latest": { tag_name: "1.9.0" }, "d": new Error("GitHub answered 500")
  });
  const found = await checkUpdates([tool("d"), tool("c"), tool("b"), tool("a"), tool("elsewhere", { repository: "https://example.com/acme/x" }), tool("none", { repository: undefined })], read);
  assert.deepEqual(found.map(item => [item.id, item.newer, item.archived, item.advisories.map(entry => entry.id), item.error]), [["a", true, false, ["GHSA-aaaa-bbbb-cccc"], undefined], ["b", false, true, [], undefined], ["c", false, false, [], undefined], ["d", false, false, [], "GitHub answered 500"]]);
  assert.ok(asked.every(address => address.startsWith("https://api.github.com/repos/acme/")));
  const text = describeUpdates(found);
  assert.match(text, /v1\.10\.0 came out on 2026-12-20\. Revim's description was written for 1\.9\.0/);
  assert.match(text, /archived/); assert.match(text, /d: not checked\. GitHub answered 500/); assert.match(text, /Nothing new: c\./);
  assert.doesNotMatch(text, /\u001b/);
  assert.match(text, /does not know which version you have installed/);
});
test("only GitHub's own address is ever asked", async () => { await assert.rejects(readGitHub("https://example.com/repos/a/b"), /Only GitHub/); });
test("the command says when there is nothing to ask about, and asks nothing", () => {
  const fs = require("node:fs"), folder = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "revim-updates-"));
  try {
    const { stdout, status } = spawnSync(process.execPath, [path.join(__dirname, "../out/revim.cjs"), "updates", folder], { encoding: "utf8", env: { PATH: folder, SystemRoot: process.env.SystemRoot } });
    assert.equal(status, 0); assert.match(stdout, /None of the tools that Revim knows was found here/);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
