// Checks every tool manifest and writes registry/index.json, which is what Revim ships. Usage: node scripts/registry.mjs [--check]
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { validateTool } from "../packages/core/out/index.js";

const folder = new URL("../registry/", import.meta.url);
const names = readdirSync(new URL("tools/", folder)).filter(name => name.endsWith(".json")).sort();
const problems = [], tools = [];
for (const name of names) {
  try {
    const tool = JSON.parse(readFileSync(new URL(`tools/${name}`, folder), "utf8"));
    problems.push(...validateTool(tool).map(error => `${name}: ${error}`));
    if (`${tool.id}.json` !== name) problems.push(`${name}: the file name must be the id`);
    tools.push(tool);
  } catch (error) { problems.push(`${name}: ${error.message}`); }
}
const text = `${JSON.stringify({ registry: "revim.registry/1", tools }, null, 1)}\n`;
const target = new URL("index.json", folder);
if (process.argv.includes("--check")) {
  let current = "";
  try { current = readFileSync(target, "utf8"); } catch { /* Reported below. */ }
  if (current !== text) problems.push("registry/index.json is out of date. Run npm run registry");
} else if (!problems.length) writeFileSync(target, text);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`${tools.length} tools are valid.`);
