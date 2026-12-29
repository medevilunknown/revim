// RB-10: does an agent answer better with Revim's map than without? The same question, model and budget, with and without `revim mcp`.
// Usage: node scripts/bench/agents.mjs [--tasks 5] [--repeats 2] [--model <name>] [--each <USD>] [--pay <USD>] <TypeScript project>...
// Without --pay nothing is sent anywhere: it lists the questions and the most that a run could cost. The agent can only read.
import * as fs from "node:fs"; import * as os from "node:os"; import * as path from "node:path"; import { spawnSync } from "node:child_process";
import { sample } from "./invalidation.mjs"; import { commitOf } from "./uses.mjs"; import { checkerUses, readProject, usersThrough } from "./truth.mjs";

const REVIM = path.resolve(import.meta.dirname, "../../apps/vscode-extension/out/revim.cjs");
/** Definitions whose change reaches 3 to 25 other files, so that neither guessing nor listing everything pays. */
export function questions(root, count) {
  const { sources, configs } = readProject(root), { uses, definitions } = checkerUses(root, sources, configs), usersOf = usersThrough(uses);
  const all = [...definitions].map(([id, place]) => ({ file: place.file, name: id.slice(id.indexOf("#") + 1), files: [...new Set([...usersOf(id)].map(user => user.slice(0, user.indexOf("#"))).filter(file => file !== place.file))].sort() })).filter(item => item.name && item.files.length >= 3 && item.files.length <= 25);
  return sample(all, count, 11);
}
export const promptFor = ({ file, name }) => `I want to change what \`${name}\` in ${file} does. Which other TypeScript files of this project contain code that uses it, directly or through other code that uses it? Count imports that are only types too. Do not change anything. End your answer with one line that holds only a JSON array of file paths, relative to the project folder.`;
/** The last line of an answer that is a list of texts. */
export function answerOf(text) {
  for (const line of String(text).split("\n").reverse()) { const found = /\[.*\]/.exec(line); if (!found) continue; try { const list = JSON.parse(found[0]); if (Array.isArray(list) && list.every(item => typeof item === "string")) return [...new Set(list.map(item => item.replace(/^\.\//, "")))]; } catch { /* not this line */ } }
  return undefined;
}
export function grade(files, answer = []) { const right = answer.filter(file => files.includes(file)).length, precision = answer.length ? right / answer.length : 0, recall = right / files.length; return { precision, recall, f1: right ? 2 * precision * recall / (precision + recall) : 0, exact: right === files.length && right === answer.length }; }
/** The command for one run. Settings, hooks and other servers of this computer are left out, so that only Revim differs. */
export function commandFor(prompt, { revim, folder, model, each, agent = "claude" }) {
  const servers = revim ? { revim: { command: process.execPath, args: [REVIM, "mcp", folder] } } : {};
  return [agent, "-p", prompt, "--output-format", "json", "--model", model, "--max-budget-usd", String(each), "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--mcp-config", JSON.stringify({ mcpServers: servers }), "--tools", "Read,Grep,Glob", "--allowedTools", ["Read", "Grep", "Glob", ...(revim ? ["overview", "outline", "find", "node", "context", "explain", "users"].map(name => `mcp__revim__revim_${name}`) : [])].join(",")];
}
const mean = list => list.length ? list.reduce((sum, item) => sum + item, 0) / list.length : 0;
/** Runs every question both ways, in an order that alternates. Stops before the budget could be passed. */
export function compareAgents(projects, options, run = ([command, ...args], cwd) => spawnSync(command, args, { cwd, encoding: "utf8", timeout: 600_000, maxBuffer: 1 << 26 })) {
  const results = []; let spent = 0, stopped = false;
  for (const { root, tasks } of projects) {
    const plain = fs.mkdtempSync(path.join(os.tmpdir(), "revim-agents-")), mapped = path.join(plain, "with"), bare = path.join(plain, "without");
    for (const folder of [mapped, bare]) fs.cpSync(root, folder, { recursive: true, filter: item => !/(?:^|[\\/])(?:node_modules|\.git|architecture\.revim|\.mcp\.json|CLAUDE\.md|AGENTS\.md|\.claude)$/.test(path.relative(root, item)) });
    const scanned = spawnSync(process.execPath, [REVIM, "scan", "--force", mapped], { encoding: "utf8" }); if (scanned.status !== 0) throw new Error(scanned.stderr);
    for (let turn = 0; turn < options.repeats; turn += 1) for (const [index, task] of tasks.entries()) for (const revim of (turn + index) % 2 ? [true, false] : [false, true]) {
      if (spent + options.each > options.pay) { stopped = true; continue; }
      const folder = revim ? mapped : bare, began = performance.now(), done = run(commandFor(promptFor(task), { ...options, revim, folder }), folder);
      let reply = {}; try { reply = JSON.parse(done.stdout); } catch { /* counted as failed below */ }
      // A run whose price is not known counts with the most it could have cost.
      const cost = typeof reply.total_cost_usd === "number" ? reply.total_cost_usd : options.each, answer = answerOf(reply.result ?? ""); spent += cost;
      results.push({ project: path.basename(root), file: task.file, name: task.name, revim, failed: done.status !== 0 || reply.is_error === true || !answer, ...grade(task.files, answer), cost, seconds: (performance.now() - began) / 1000, turns: reply.num_turns, denied: reply.permission_denials?.length ?? 0 });
    }
    fs.rmSync(plain, { recursive: true });
  }
  const summary = Object.fromEntries([["with", true], ["without", false]].map(([name, revim]) => { const own = results.filter(item => item.revim === revim); return [name, { runs: own.length, failed: own.filter(item => item.failed).length, exact: own.filter(item => item.exact).length, precision: mean(own.map(item => item.precision)), recall: mean(own.map(item => item.recall)), f1: mean(own.map(item => item.f1)), cost: mean(own.map(item => item.cost)), seconds: mean(own.map(item => item.seconds)), turns: mean(own.map(item => item.turns ?? 0)) }]; }));
  return { spent, stopped, summary, results };
}
if (import.meta.filename === process.argv[1]) {
  const args = process.argv.slice(2), take = (name, fallback) => { const at = args.indexOf(`--${name}`); return at < 0 ? fallback : args.splice(at, 2)[1]; };
  const number = (name, fallback) => { const value = Number(take(name, fallback)); if (!(value >= 0)) throw new Error(`--${name} needs a number`); return value; };
  const options = { repeats: number("repeats", 2), each: number("each", 0.5), pay: number("pay", 0), model: take("model", "claude-sonnet-5-6") }, tasks = number("tasks", 5);
  const projects = args.map(folder => ({ root: path.resolve(folder), tasks: questions(path.resolve(folder), tasks) })), runs = projects.reduce((sum, item) => sum + item.tasks.length, 0) * options.repeats * 2;
  for (const { root, tasks: list } of projects) for (const { file, name, files } of list) console.error(`${path.basename(root)}: ${name} in ${file}, reaches ${files.length} files`);
  console.error(`${runs} runs, at most ${options.each} USD each and ${(runs * options.each).toFixed(2)} USD together.`);
  if (!options.pay) console.error("Nothing was run. Add --pay <USD> to run it with Claude Code. It stops before that amount could be passed.");
  else console.log(JSON.stringify({ schemaVersion: 1, measured: new Date().toISOString().slice(0, 10), ...options, projects: projects.map(({ root }) => ({ project: path.basename(root), commit: commitOf(root) })), ...compareAgents(projects, options) }, null, 2));
}
