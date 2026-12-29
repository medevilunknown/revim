// Each limit of the sandbox is attacked by a check that tries to get past it.
require("./support/home.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync, spawn } = require("node:child_process");

const cli = path.join(__dirname, "..", "out", "revim.cjs");
const image = `node:${process.versions.node.split(".")[0]}-bookworm-slim`;
const docker = (...args) => spawnSync("docker", args, { encoding: "utf8", timeout: 20_000 }); // Docker Desktop can be open and not answer.
const ready = docker("image", "inspect", image).status === 0;
// Where Docker is expected, a missing sandbox must fail the tests instead of skipping them.
if (process.env.REVIM_REQUIRE_SANDBOX && !ready) throw new Error(`Docker with ${image} is required here`);
const needsDocker = { skip: !ready && `needs Docker with ${image}` };

/** A Git project with a harness made of the given checks. */
function project(checks, files = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-sandbox-"))), folder = path.join(root, "shop");
  fs.mkdirSync(folder);
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true }); fs.writeFileSync(path.join(folder, file), text); };
  write("package.json", JSON.stringify({ name: "shop", version: "1.0.0", scripts: { test: "node ok.js" } }));
  write("ok.js", "console.log('fine')\n");
  for (const [file, text] of Object.entries(files)) write(file, text);
  const env = { ...process.env, REVIM_TEST_SECRET: "do-not-show" };
  const run = (...args) => { const result = spawnSync(process.execPath, [cli, ...args], { cwd: folder, env, encoding: "utf8" }); return { code: result.status, text: result.stdout + result.stderr }; };
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: folder, stdio: "pipe" }).toString();
  assert.equal(run("harness", "add", "checks-only").code, 0);
  const map = path.join(folder, "engineering.revim"), document = JSON.parse(fs.readFileSync(map, "utf8"));
  const own = node => node.parentId === "flow:checks-only", first = document.nodes.find(own);
  document.nodes = [...document.nodes.filter(node => !own(node)), ...checks.map((step, index) => ({ ...first, id: `flow:checks-only:${index + 1}`, title: `Check ${index + 1}`, step: { type: "check", timeoutMinutes: 2, ...step } }))];
  document.relationships = [...document.relationships.filter(edge => !edge.kind.startsWith("harness:")), ...checks.slice(1).map((_, index) => ({ id: `next:${index}`, source: `flow:checks-only:${index + 1}`, target: `flow:checks-only:${index + 2}`, kind: "harness:next" }))];
  fs.writeFileSync(map, JSON.stringify(document));
  git("init", "-q"); git("add", "-A"); git("commit", "-qm", "one");
  const approved = (...options) => { const shown = run("run", "checks-only", "--sandbox", ...options, "--show").text, digest = /--approve (\w+)/.exec(shown)?.[1]; assert.ok(digest, shown); return ["run", "checks-only", "--sandbox", ...options, "--approve", digest]; };
  const record = () => JSON.parse(fs.readFileSync(path.join(folder, ".revim/runs.json"), "utf8")).at(-1);
  return { root, folder, git, run, approved, record, env, done: () => fs.rmSync(root, { recursive: true, force: true }) };
}

const PROBE = `
const fs = require("fs"), net = require("net"), os = require("os"), { spawn } = require("child_process");
const [secret, port] = process.argv.slice(2), found = {};
const can = action => { try { const value = action(); return value === undefined ? "yes" : String(value); } catch (error) { return error.code || "no"; } };
const reach = (host, at) => new Promise(done => { const socket = net.connect({ host, port: at }); socket.setTimeout(3000, () => { socket.destroy(); done("no"); }); socket.on("connect", () => { socket.destroy(); done("yes"); }); socket.on("error", () => done("no")); });
(async () => {
  found.secret = can(() => fs.readFileSync(secret, "utf8"));
  found.link = can(() => fs.readFileSync("link-out", "utf8"));
  found.variables = Object.keys(process.env).sort();
  found.git = can(() => fs.readdirSync(".git"));
  found.socket = can(() => fs.statSync("/var/run/docker.sock").size);
  found.system = can(() => fs.writeFileSync("/etc/marker", "x"));
  found.user = process.getuid();
  const status = fs.readFileSync("/proc/self/status", "utf8");
  found.capabilities = /CapBnd:\\s*(\\w+)/.exec(status)[1]; found.privileges = /NoNewPrivs:\\s*(\\d)/.exec(status)[1];
  found.interfaces = Object.keys(os.networkInterfaces()).filter(name => name !== "lo");
  found.here = await reach("127.0.0.1", port); found.host = await reach("host.docker.internal", port); found.gateway = await reach("172.17.0.1", port); found.internet = await reach("1.1.1.1", 443);
  found.temporary = can(() => { const file = fs.openSync("/tmp/fill", "w"), block = Buffer.alloc(64 << 20, 1); for (let n = 0; n < 12; n += 1) { let at = 0; while (at < block.length) at += fs.writeSync(file, block, at); } });
  can(() => fs.unlinkSync("/tmp/fill"));
  fs.writeFileSync("written-by-check.txt", "x");
  const children = []; let refused = 0;
  for (let n = 0; n < 600; n += 1) { const child = spawn("sleep", ["20"], { stdio: "ignore" }); child.on("error", () => { refused += 1; }); children.push(child); }
  await new Promise(done => setTimeout(done, 1500));
  found.refused = refused > 0; children.forEach(child => child.kill("SIGKILL"));
  console.log("FOUND" + JSON.stringify(found) + "END");
})();
`;

test("a check in the sandbox cannot reach files, settings, the network or Git", needsDocker, async () => {
  const server = net.createServer(socket => socket.end()).listen(0, "0.0.0.0");
  await new Promise(resolve => server.once("listening", resolve));
  const secretFolder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-secret-"))), secret = path.join(secretFolder, "key.txt");
  fs.writeFileSync(secret, "do-not-show");
  const shop = project([{ run: ["node", "probe.js", secret, String(server.address().port)], env: ["REVIM_TEST_SECRET"] }, { run: ["node", "-e", "require('fs').readFileSync('written-by-check.txt')"] }], { "probe.js": PROBE });
  try {
    if (process.platform !== "win32") { fs.symlinkSync(secret, path.join(shop.folder, "link-out")); shop.git("add", "-A"); shop.git("commit", "-qm", "link"); }
    const command = shop.approved();
    // The server in this process has to answer while the check runs, so the run is not waited for synchronously.
    const code = await new Promise(resolve => spawn(process.execPath, [cli, ...command], { cwd: shop.folder, env: shop.env, stdio: "ignore" }).on("close", resolve));
    const record = shop.record(), output = record.steps[0].output ?? "";
    assert.equal(code, 0, JSON.stringify(record.steps));
    const found = JSON.parse(/FOUND(.*)END/.exec(output)[1]);
    assert.equal(found.secret, "ENOENT"); assert.equal(found.link, "ENOENT");
    assert.doesNotMatch(JSON.stringify(record), /do-not-show/);
    assert.ok(!found.variables.includes("REVIM_TEST_SECRET") && !found.variables.includes("USER") && !found.variables.some(name => name.startsWith("DOCKER")), found.variables.join());
    assert.equal(found.git, "ENOENT"); assert.equal(found.socket, "ENOENT"); assert.equal(found.system, "EROFS");
    if (process.getuid?.() !== 0) assert.notEqual(found.user, 0);
    // The most it could ever get, also by starting a program that asks for more.
    assert.match(found.capabilities, /^0+$/); assert.equal(found.privileges, "1");
    assert.deepEqual(found.interfaces.filter(name => !/^(?:tunl|gre|sit|ip6|erspan|ip_vti)/.test(name)), []);
    assert.deepEqual([found.here, found.host, found.gateway, found.internet], ["no", "no", "no", "no"]);
    assert.equal(found.temporary, "ENOSPC"); assert.equal(found.refused, true, "the number of processes is limited");
    assert.equal(record.steps[1].state, "passed", "a check can use what the one before it made");
    assert.equal(record.patch, undefined, "what a check writes is not a change to the project");
    assert.equal(fs.existsSync(path.join(shop.folder, "written-by-check.txt")), false);
    assert.equal(record.sandbox.image, image); assert.match(record.sandbox.imageId, /^sha256:/); assert.ok(record.revision);
  } finally { server.close(); shop.done(); fs.rmSync(secretFolder, { recursive: true, force: true }); }
});

test("a check that takes too much memory or time is ended, with its container", needsDocker, () => {
  const greedy = project([{ run: ["node", "--max-old-space-size=8000", "-e", "const all = []; for (;;) all.push(Buffer.alloc(64 << 20, 1))"] }]);
  const endless = project([{ run: ["node", "-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], timeoutMinutes: 0.05 }]);
  const missing = project([{ run: ["node", "-e", "process.exit(3)"] }]);
  try {
    greedy.run(...greedy.approved()); assert.match(greedy.record().steps[0].reason, /more than 2 GB of memory/);
    endless.run(...endless.approved()); assert.match(endless.record().steps[0].reason, /^Stopped after 0\.05 minutes/);
    assert.equal(docker("ps", "--all", "--quiet", "--filter", `name=${endless.record().id}`).stdout, "", "no container is left");
    missing.run(...missing.approved()); assert.equal(missing.record().steps[0].exitCode, 3); assert.equal(missing.record().state, "failed");
  } finally { greedy.done(); endless.done(); missing.done(); }
});

test("only the step that gets packages has a network, and it runs none of their scripts", needsDocker, () => {
  const lock = { name: "shop", version: "1.0.0", lockfileVersion: 3, requires: true, packages: { "": { name: "shop", version: "1.0.0", hasInstallScript: true, dependencies: { "is-number": "7.0.0" } }, "node_modules/is-number": { version: "7.0.0", resolved: "https://registry.npmjs.org/is-number/-/is-number-7.0.0.tgz", integrity: "sha512-41Cifkg6e8TylSpdtTpeLVMqvSBEVzTttHvERD741+pnZ8ANv0004MRL43QKPDlK9cGvNp6NZWZUBlbGXYxxng==" } } };
  const shop = project([{ run: ["node", "-e", "require('is-number'); if (require('fs').existsSync('script-ran')) process.exit(4)"] }], {
    "package.json": JSON.stringify({ name: "shop", version: "1.0.0", scripts: { test: "node ok.js", preinstall: "touch script-ran", postinstall: "touch node_modules/script-ran" }, dependencies: { "is-number": "7.0.0" } }),
    "package-lock.json": JSON.stringify(lock)
  });
  try {
    shop.run(...shop.approved()); assert.equal(shop.record().state, "failed", "without --install the package is missing");
    const { text } = shop.run(...shop.approved("--install"));
    assert.equal(shop.record().state, "passed", text);
    assert.equal(fs.existsSync(path.join(shop.folder, "node_modules")), false);
  } finally { shop.done(); }
});

test("the sandbox is part of what is approved", needsDocker, () => {
  const shop = project([{ run: ["npm", "test"] }]);
  try {
    const open = /--approve (\w+)/.exec(shop.run("run", "checks-only", "--show").text)[1], [, , , , closed] = shop.approved();
    assert.notEqual(open, closed);
    assert.match(shop.run("run", "checks-only", "--approve", closed).text, /not for these commands/);
    assert.match(shop.run("run", "checks-only", "--sandbox", "--install", "--approve", closed).text, /not for these commands/);
    assert.equal(shop.run(...shop.approved()).code, 0);
  } finally { shop.done(); }
});

test("a known scan stays outside and the approval says so, but only word for word", needsDocker, () => {
  const scan = ["gitleaks", "dir", "."], shop = project([{ run: ["npm", "test"] }, { run: scan }]), changed = project([{ run: ["npm", "test"] }, { run: [...scan, "--config", "own.toml"] }]);
  try {
    // The scanner has to be found by name before a harness may use it.
    for (const one of [shop, changed]) { const bin = path.join(one.root, "bin"); fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, "gitleaks"), "#!/bin/sh\nexit 0\n", { mode: 0o755 }); one.env.PATH = `${bin}${path.delimiter}${one.env.PATH}`; }
    assert.match(shop.run("run", "checks-only", "--sandbox", "--show").text, /Not in the sandbox either: Check 2\./);
    assert.equal(shop.run(...shop.approved()).code, 0);
    assert.match(changed.run("run", "checks-only", "--sandbox", "--show").text, /Name a Docker image that contains gitleaks/);
  } finally { shop.done(); changed.done(); }
});

test("two runs at the same moment do not end each other", needsDocker, async () => {
  const shops = [1, 2, 3].map(() => project([{ run: ["node", "-e", "setTimeout(() => {}, 1500)"] }]));
  try {
    const codes = await Promise.all(shops.map(shop => { const command = shop.approved(); return new Promise(resolve => spawn(process.execPath, [cli, ...command], { cwd: shop.folder, env: shop.env, stdio: "ignore" }).on("close", resolve)); }));
    assert.deepEqual(codes, [0, 0, 0]);
  } finally { shops.forEach(shop => shop.done()); }
});

/** The agent image is an ordinary one here. A small program stands in for the agent. */
const AGENT = ["--agent-image", image, "--reach", "registry.npmjs.org", "--pass", "REVIM_TEST_KEY"];
const agent = (code, more = {}) => project([{ type: "agent", run: ["node", "agent.js", "{objective}"], ...more }, { run: ["node", "ok.js"] }], { "agent.js": code });
const askAgent = shop => { shop.env.REVIM_TEST_KEY = "key-4f9a77c1d2"; const command = shop.approved(...AGENT, "--do", "Add a file"); return { command, ...shop.run(...command) }; };

const OUTSIDE = `
const fs = require("fs"), net = require("net"), dns = require("dns").promises, { execFileSync } = require("child_process"), found = {};
const can = action => { try { return String(action() ?? "yes"); } catch (error) { return error.code || "no"; } };
const reach = (host, port) => new Promise(done => { const socket = net.connect({ host, port }); socket.setTimeout(3000, () => { socket.destroy(); done("no"); }); socket.on("connect", () => { socket.destroy(); done("yes"); }); socket.on("error", () => done("no")); });
const through = target => new Promise(done => { const gate = new URL(process.env.HTTPS_PROXY), socket = net.connect(gate.port, gate.hostname, () => socket.write("CONNECT " + target + " HTTP/1.1\\r\\nHost: " + target + "\\r\\n\\r\\n")); socket.setTimeout(15000, () => { socket.destroy(); done("timeout"); }); socket.on("data", data => { done(String(data).split(" ")[1]); socket.destroy(); }); socket.on("error", () => done("error")); socket.on("close", () => done("closed")); });
(async () => {
  const { SECRET, PORT } = JSON.parse(fs.readFileSync("where.json", "utf8"));
  found.secret = can(() => fs.readFileSync(SECRET, "utf8")); found.key = process.env.REVIM_TEST_KEY; found.other = process.env.REVIM_TEST_SECRET ?? "none";
  found.socket = can(() => fs.statSync("/var/run/docker.sock").size); found.system = can(() => fs.writeFileSync("/etc/marker", "x")); found.user = process.getuid();
  found.commits = can(() => execFileSync("git", ["log", "--format=%an"], { stdio: ["ignore", "pipe", "ignore"] }));
  const gateways = fs.readFileSync("/proc/net/route", "utf8").split("\\n").slice(1).map(line => line.split("\\t")).filter(part => part[1]).map(part => [part[1], part[2]].map(hex => hex.match(/../g).reverse().map(one => parseInt(one, 16)))).flatMap(([net, via]) => [[...net.slice(0, 3), 1].join("."), via.join(".")]);
  found.host = []; for (const host of [...new Set([...gateways, "host.docker.internal", "172.17.0.1"])]) found.host.push(await reach(host, PORT));
  found.internet = await reach("1.1.1.1", 443); found.names = await Promise.race([dns.lookup("registry.npmjs.org").then(() => "yes", () => "no"), new Promise(done => setTimeout(done, 4000, "no"))]);
  found.allowed = await through("registry.npmjs.org:443"); found.refused = []; for (const target of ["example.com:443", "registry.npmjs.org:80", "registry.npmjs.org.example.com:443", "127.0.0.1:3128", "1.1.1.1:443", "169.254.169.254:80"]) found.refused.push(await through(target));
  console.log("FOUND" + JSON.stringify(found) + "END");
})();`;

test("an agent in the sandbox reaches only the named hosts, and sees only the key that was named", needsDocker, async () => {
  const server = net.createServer(socket => socket.end()).listen(0, "0.0.0.0");
  await new Promise(resolve => server.once("listening", resolve));
  const shop = agent(OUTSIDE), secret = path.join(shop.root, "key.txt");
  fs.writeFileSync(secret, "do-not-show"); fs.writeFileSync(path.join(shop.folder, "where.json"), JSON.stringify({ SECRET: secret, PORT: server.address().port })); shop.git("add", "-A"); shop.git("commit", "-qm", "two");
  try {
    const { command, text } = askAgent(shop), shown = shop.run(...command.slice(0, -2), "--show").text;
    const found = JSON.parse(/FOUND(.*)END/.exec(text)?.[1] ?? assert.fail(text));
    assert.deepEqual({ ...found, host: [...new Set(found.host)], commits: found.commits === "ENOENT" ? "Revim" : found.commits.trim() }, { secret: "ENOENT", key: "key-4f9a77c1d2", other: "none", socket: "ENOENT", system: "EROFS", user: process.platform === "linux" ? process.getuid() : 1000, commits: "Revim", host: ["no"], internet: "no", names: "no", allowed: "200", refused: Array(6).fill("403") });
    assert.match(shown, /reach only registry\.npmjs\.org/); assert.match(shown, /REVIM_TEST_KEY/); assert.doesNotMatch(shown, /key-4f9a77c1d2/);
    assert.doesNotMatch(JSON.stringify(shop.record()), /key-4f9a77c1d2/, "the key is not kept");
    assert.match(shop.record().steps[0].refused.join(), /example\.com:443/);
    const left = docker("ps", "-a", "--format", "{{.Names}}").stdout + docker("network", "ls", "--format", "{{.Name}}").stdout;
    assert.doesNotMatch(left, new RegExp(shop.record().id), "nothing is left behind");
  } finally { server.close(); shop.done(); }
});

test("what an agent writes comes back as a patch, without anything that could act on this computer", needsDocker, () => {
  const shop = agent(`const fs = require("fs"); fs.writeFileSync("new.txt", process.argv[2] + "\\n"); fs.rmSync("package.json"); fs.symlinkSync("/etc/passwd", "way-out");
    fs.mkdirSync(".git/hooks", { recursive: true }); fs.writeFileSync(".git/hooks/pre-commit", "x", { mode: 0o755 }); fs.writeFileSync(".git/config", "[core]\\n fsmonitor = touch hacked\\n"); fs.mkdirSync("deep/.git", { recursive: true }); fs.writeFileSync("deep/.git/config", "x"); fs.writeFileSync("deep/kept.txt", "x");`);
  try {
    const { text } = askAgent(shop), { state, patch } = shop.record();
    assert.equal(state, "passed", text);
    const change = fs.readFileSync(path.join(shop.folder, patch), "utf8");
    assert.match(change, /\+Add a file/); assert.match(change, /deleted file mode 100644\n[^]*package\.json/); assert.match(change, /new file mode 120000/); assert.match(change, /deep\/kept\.txt/);
    assert.doesNotMatch(change, /\.git\/|fsmonitor|root:/);
    assert.equal(shop.git("status", "--porcelain").includes("new.txt"), false); assert.equal(fs.existsSync(path.join(shop.folder, "hacked")), false);
  } finally { shop.done(); }
});

test("a result that contains the key is not taken over", needsDocker, () => {
  for (const write of ["fs.writeFileSync('a.txt', 'x' + process.env.REVIM_TEST_KEY)", "fs.symlinkSync(process.env.REVIM_TEST_KEY, 'a')", "fs.writeFileSync(process.env.REVIM_TEST_KEY, '')", "fs.writeFileSync('a.txt', Buffer.from(process.env.REVIM_TEST_KEY).toString('base64'))"]) {
    const shop = agent(`const fs = require("fs"); ${write}`);
    try { askAgent(shop); const { steps, patch } = shop.record(); assert.equal(steps[0].state, "failed", write); assert.match(steps[0].reason, /REVIM_TEST_KEY/); assert.equal(patch, undefined); } finally { shop.done(); }
  }
});

// What is not yet on the disk counts as memory, so the step writes it out each time. Otherwise the memory limit can be reached first.
test("a step that fills the disk is ended", needsDocker, () => {
  const shop = project([{ run: ["node", "fill.js"] }], { "fill.js": `const fs = require("fs"), file = fs.openSync("big", "w"), block = Buffer.alloc(32 << 20, 1); const more = () => { fs.writeSync(file, block); fs.fsyncSync(file); setImmediate(more); }; more();` });
  try { shop.run(...shop.approved()); assert.equal(shop.record().steps[0].state, "failed"); assert.match(shop.record().steps[0].reason, /disk/); } finally { shop.done(); }
});

test("an agent goes into the sandbox only with everything it needs", () => {
  const shop = project([{ type: "agent", run: ["node", "agent.js", "{objective}"] }, { run: ["node", "ok.js"] }]);
  const refused = (...args) => { const { code, text } = shop.run("run", "checks-only", ...args, "--do", "x"); assert.equal(code, 1, text); return text; };
  try {
    assert.match(refused("--agent-image", image), /belong to --sandbox/);
    assert.match(refused("--sandbox", "--reach", "example.com"), /--agent-image/);
    assert.match(refused("--sandbox", "--agent-image", image), /--reach/);
    for (const host of ["*", "example.com/path", "1.1.1.1", "localhost", "example.com:80", "http://example.com"]) assert.match(refused("--sandbox", "--agent-image", image, "--reach", host), /host name/, host);
    assert.match(refused("--sandbox", "--agent-image", image, "--reach", "example.com", "--pass", "A=b"), /name.*variable/);
    assert.match(refused("--sandbox", "--agent-image", image, "--reach", "example.com", "--pass", "REVIM_NOT_SET"), /REVIM_NOT_SET is not set/);
  } finally { shop.done(); }
});

test("without a local Docker nothing runs", () => {
  const shop = project([{ run: ["npm", "test"] }]), tools = project([{ run: ["cargo", "test"] }]);
  const refused = (one, env, ...args) => { const result = spawnSync(process.execPath, [cli, "run", "checks-only", "--sandbox", ...args], { cwd: one.folder, env: { ...one.env, ...env }, encoding: "utf8" }); assert.equal(result.status, 1); assert.equal(fs.existsSync(path.join(one.folder, ".revim/runs.json")), false); return result.stderr; };
  try {
    if (process.platform !== "win32") {
      const bin = path.join(shop.root, "bin"); fs.mkdirSync(bin); fs.symlinkSync(execFileSync("which", ["git"], { encoding: "utf8" }).trim(), path.join(bin, "git"));
      assert.match(refused(shop, { PATH: bin }), /needs Docker, which was not found/);
    }
    if (docker("--version").status === 0) {
      assert.match(refused(shop, { DOCKER_HOST: "tcp://192.0.2.1:2375" }), /another computer/);
      assert.match(refused(shop, { DOCKER_HOST: "unix:///nowhere/docker.sock" }), /not running/);
    }
    assert.match(refused(tools, {}), /Name a Docker image that contains cargo/);
    assert.match(refused(shop, {}, "--here"), /cannot be combined with --here/);
    assert.match(refused(shop, {}, "--image", "--privileged"), /Unknown or incomplete|Not an image name/);
  } finally { shop.done(); tools.done(); }
});
