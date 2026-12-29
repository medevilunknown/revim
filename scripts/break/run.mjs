// RevimBreak: tries to break the built command line and agent server. Usage: npm run break -- [id or area]... [--repeat 10] [--json out.json] [--cli revim.cjs]
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import * as os from "node:os";
import { fileURLToPath } from "node:url";
import { Lab } from "./lab.mjs";
import { SCENARIOS } from "./scenarios.mjs";

const args = process.argv.slice(2);
const option = name => { const at = args.indexOf(name); return at < 0 ? undefined : args.splice(at, 2)[1]; };
const out = option("--json"), repeat = Math.max(1, Number(option("--repeat") ?? 1) || 1), cli = option("--cli") ?? fileURLToPath(new URL("../../apps/vscode-extension/out/revim.cjs", import.meta.url));
if (!existsSync(cli)) { console.error("Build Revim first: npm run build"); process.exit(2); }
const chosen = SCENARIOS.filter(item => !args.length || args.includes(item.id) || args.includes(item.area));
if (!chosen.length) { console.error(`Choose from ${SCENARIOS.map(item => item.id).join(", ")}`); process.exit(2); }

const LIMIT = 90_000, results = new Map(), queue = [...chosen];
async function attempt(scenario) {
  const lab = new Lab(cli), began = performance.now();
  let timer, observed;
  try { await Promise.race([scenario.run(lab), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`No result after ${LIMIT / 1000} s`)), LIMIT); })]); }
  catch (error) { observed = String(error.message).split("\n")[0].slice(0, 300); }
  finally { clearTimeout(timer); await lab.close(); }
  const state = observed === undefined ? scenario.gap ? "repaired" : "holds" : scenario.gap ? "known gap" : "breaks";
  return { id: scenario.id, area: scenario.area, severity: scenario.severity, expected: scenario.title, state, ...(observed ? { observed } : {}), ...(scenario.gap ? { gap: scenario.gap } : {}), seconds: Number(((performance.now() - began) / 1000).toFixed(1)) };
}
// A few at a time: each starts several processes.
await Promise.all(Array.from({ length: Math.min(3, os.availableParallelism()) }, async () => { for (let next = queue.shift(); next; next = queue.shift()) {
  // A race that is lost once in ten times is lost, so the first failure counts.
  let result;
  for (let round = 0; round < repeat && (!result || result.state === "holds"); round += 1) result = { ...await attempt(next), rounds: round + 1 };
  results.set(next.id, result);
} }));

const list = chosen.map(item => results.get(item.id));
for (const item of list) console.log(`${item.state.padEnd(9)} ${item.id} ${item.severity} ${item.expected}${item.observed ? `\n          ${item.observed}` : ""}`);
const count = state => list.filter(item => item.state === state).length;
console.log(`\n${count("holds")} hold, ${count("breaks")} break, ${count("known gap")} known gaps${count("repaired") ? `, ${count("repaired")} marked as a gap but repaired: remove the mark` : ""}.`);
if (out) writeFileSync(out, `${JSON.stringify({ schemaVersion: 1, measured: new Date().toISOString(), revision: execFileSync("git", ["describe", "--always", "--dirty"], { encoding: "utf8" }).trim(), environment: { os: `${os.type()} ${os.release()}`, hardware: os.cpus()[0]?.model, node: process.version }, results: list }, null, 2)}\n`);
process.exitCode = count("breaks") || count("repaired") ? 1 : 0;
