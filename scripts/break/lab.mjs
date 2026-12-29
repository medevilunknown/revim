// Throwaway projects and real agent connections for RevimBreak. Nothing here touches the repository it is started from.
import { spawn, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as readline from "node:readline";

export const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

export class Lab {
  constructor(cli) {
    this.cli = cli;
    this.folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revim-break-")));
    this.children = [];
    // Never the trusted keys of whoever runs this.
    this.home = fs.mkdtempSync(path.join(os.tmpdir(), "revim-break-home-"));
    this.env = { ...process.env, REVIM_HOME: this.home };
    this.write("src/main.ts", 'import { pay } from "./pay";\nexport const main = () => pay(1);\n');
    this.write("src/pay.ts", "// Charges a customer once.\nexport function pay(amount: number) { return amount * 2; }\n");
    this.write("test/pay.test.ts", 'import { pay } from "../src/pay";\ntest("doubles", () => { assert.equal(pay(2), 4); assert.equal(pay(0), 0); });\n');
  }
  file(name) { return path.join(this.folder, name); }
  write(name, content) { fs.mkdirSync(path.dirname(this.file(name)), { recursive: true }); fs.writeFileSync(this.file(name), content); }
  read(name) { return fs.readFileSync(this.file(name), "utf8"); }
  json(name) { return JSON.parse(this.read(name)); }
  exists(name) { return fs.existsSync(this.file(name)); }
  list(name = ".") { return this.exists(name) ? fs.readdirSync(this.file(name)) : []; }
  tasks() { return this.json(".revim/tasks.json"); }
  git(...args) {
    const done = spawnSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: this.folder, encoding: "utf8" });
    if (done.status !== 0) throw new Error(`git ${args[0]}: ${done.stderr}`);
  }
  commit() { this.git("init", "-q"); this.git("add", "-A"); this.git("commit", "-qm", "First"); }
  run(...args) { return spawnSync(process.execPath, [this.cli, ...args], { cwd: this.folder, encoding: "utf8", timeout: 60_000, env: this.env }); }
  scan() { const done = this.run(this.folder); if (done.status !== 0) throw new Error(done.stderr); }

  /** Connects as a coding agent does: its own process, JSON lines on stdin and stdout. */
  async agent(name = "Agent") {
    const child = spawn(process.execPath, [this.cli, "mcp", this.folder], { stdio: ["pipe", "pipe", "pipe"], env: this.env });
    this.children.push(child);
    const waiting = new Map();
    let id = 0, errors = "";
    child.stderr.on("data", chunk => { errors += chunk; });
    child.stdin.on("error", () => undefined);
    const gone = new Promise(resolve => child.on("exit", () => { for (const { reject } of waiting.values()) reject(new Error(`${name} stopped. ${errors}`)); waiting.clear(); resolve(); }));
    readline.createInterface({ input: child.stdout }).on("line", line => { const message = JSON.parse(line); waiting.get(message.id)?.resolve(message); waiting.delete(message.id); });
    const request = (method, params) => new Promise((resolve, reject) => {
      waiting.set(++id, { resolve, reject });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
    await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name, version: "1" } });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    return {
      name, child, gone,
      /** The answer, or `{ failed, text }` when the tool refused. */
      async call(tool, input = {}) {
        const { result, error } = await request("tools/call", { name: `revim_${tool}`, arguments: input });
        if (error) return { failed: true, text: error.message };
        return result.isError ? { failed: true, text: result.content[0].text } : JSON.parse(result.content[0].text);
      },
      async crash() { child.kill("SIGKILL"); await gone; }
    };
  }
  async close() {
    await Promise.all(this.children.map(child => child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(resolve => { child.on("exit", resolve); child.kill("SIGKILL"); })));
    fs.rmSync(this.home, { recursive: true, force: true });
    fs.rmSync(this.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

/** The same sequence on every run, so that a failure can be repeated from its seed. */
export function random(seed) {
  let state = seed >>> 0;
  return () => { state = state + 0x6d2b79f5 >>> 0; let value = Math.imul(state ^ state >>> 15, 1 | state); value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value; return ((value ^ value >>> 14) >>> 0) / 4294967296; };
}
