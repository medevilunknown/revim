import * as fs from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { LANGUAGE_NAMES, MAX_SOURCE_FILES } from "@revim/analyzer";
import { parseRevim } from "@revim/format";
import { INTENTS, REQUIREMENT_STATES, describeChangeset, visionReport, type Intent } from "@revim/core";
import { describeInventory, inventory } from "./resources.js";
import { serve } from "./mcp.js";
import { MapStore } from "./store.js";

declare const REVIM_VERSION: string;

const mascots = ["welcome", "repair", "explaining"];

/** Writes one self-contained page: the shared editor, the document and nothing that needs a network. */
function exportHtml(documentPath: string, outputPath: string): void {
  const document = parseRevim(fs.readFileSync(documentPath, "utf8"));
  const read = (...parts: string[]) => fs.readFileSync(path.join(__dirname, ...parts), "utf8");
  // "<" is the only character that can end or alter a script element from inside JSON.
  const embed = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
  const script = read("viewer.js").replace(/<\/script/gi, "<\\/script");
  const hash = createHash("sha256").update(script).digest("base64");
  const images = Object.fromEntries(mascots.map(name => [name, `data:image/svg+xml;base64,${Buffer.from(read("..", "media", "mascot", `${name}.svg`)).toString("base64")}`]));
  const title = document.project.name.replace(/[&<>]/g, character => `&#${character.charCodeAt(0)};`);
  fs.writeFileSync(outputPath, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${hash}'; img-src data:">
<title>${title} architecture</title><style>${read("editor.css")}</style></head>
<body><div id="revim"></div><script type="application/json" id="revim-document">${embed(document)}</script><script type="application/json" id="revim-mascots">${embed(images)}</script><script>${script}</script></body></html>
`);
}

const HELP = `Revim: see what your AI builds.

  revim [scan] [--force] [folder]          Read source files and write architecture.revim
  revim validate <file.revim>              Check a document against format 1.0
  revim export <file.revim> [out]          Write a self-contained, read-only HTML view
  revim edit <edits.json|-> [folder]       Apply a list of map edits. - reads standard input
  revim gaps [folder]                      List requirements and what nobody has confirmed
  revim changes [--since <commit>] [--until <commit>] [--json] [folder]
                                           Say what changed in the code since a commit (default: the last one)
  revim context <part> [--do <text>] [--intent <name>] [folder]
                                           Print focused context for an agent. Names no secrets, holds no source code
  revim import <report> [folder]           Add a SARIF, JUnit XML or stack trace report to the map
  revim resources [--json]                 List this computer's hardware and developer tools
  revim mcp [folder]                       Serve the map to a coding agent over MCP (stdin and stdout)

--force regenerates an existing document and preserves layout, names, groups and notes.
Reads ${LANGUAGE_NAMES}. Nothing is executed and nothing uses the network.
An export includes file paths, symbol names and descriptions, but no source code.`;

/** Splits `--name value` and `--flag` from the rest. An unknown option is an error, so that a typo is not ignored. */
function readOptions<V extends string, F extends string>(args: string[], values: V[], flags: F[]): { options: Partial<Record<V, string> & Record<F, true>>; positional: string[] } {
  const options: Record<string, string | true> = {}, positional: string[] = [];
  for (let at = 0; at < args.length; at += 1) {
    if (!args[at].startsWith("--")) { positional.push(args[at]); continue; }
    const name = args[at].slice(2);
    if ((flags as string[]).includes(name)) options[name] = true;
    else if ((values as string[]).includes(name) && args[at + 1] !== undefined) options[name] = args[at += 1];
    else throw new Error(`Unknown or incomplete option --${name}.`);
  }
  return { options: options as Partial<Record<V, string> & Record<F, true>>, positional };
}

function main(args: string[]): void {
  if (args.includes("--help") || args.includes("-h")) { console.log(HELP); return; }
  const [command, ...rest] = args;
  if (command === "mcp") {
    if (rest.length > 1) throw new Error("Provide at most one project folder.");
    serve(new MapStore(rest[0] ?? process.cwd()), REVIM_VERSION);
    return;
  }
  if (command === "resources") {
    const found = inventory(process.cwd());
    console.log(rest.includes("--json") ? JSON.stringify(found, null, 2) : describeInventory(found));
    return;
  }
  if (command === "changes") {
    const { options, positional } = readOptions(rest, ["since", "until"], ["json"]);
    if (positional.length > 1) throw new Error("Provide at most one project folder.");
    const { from, to, changeset, after } = new MapStore(positional[0] ?? process.cwd()).changes({ since: options.since, until: options.until });
    if (options.json) { console.log(JSON.stringify({ from, to, changeset }, null, 2)); return; }
    const titles = new Map(after.nodes.map(node => [node.id, node.sources?.[0]?.path ?? node.presentation?.title ?? node.title]));
    console.log(`Since ${from.commit.slice(0, 9)} (${from.subject})${to ? ` up to ${to.commit.slice(0, 9)} (${to.subject})` : ""}\n\n${describeChangeset(changeset, { nameOf: id => titles.get(id) ?? id })}`);
    return;
  }
  if (command === "context") {
    const { options, positional } = readOptions(rest, ["do", "intent"], []);
    if (!positional[0]) throw new Error("Name a part: a reference copied from Revim, a file path or a name.");
    if (options.intent && !Object.hasOwn(INTENTS, options.intent)) throw new Error(`Choose an intent from ${Object.keys(INTENTS).join(", ")}.`);
    const { text, characters, redactions } = new MapStore(positional[1] ?? process.cwd()).context([positional[0]], options.do ?? INTENTS[(options.intent ?? "explain") as Intent].objective);
    console.log(text);
    console.error(`${characters.toLocaleString()} characters${redactions ? `. ${redactions} values that looked like credentials were removed` : ""}.`);
    return;
  }
  if (command === "import") {
    if (!rest[0]) throw new Error("Name a report in SARIF, JUnit XML or stack trace form.");
    if (fs.statSync(rest[0]).size > 50 * 1024 * 1024) throw new Error("The report is larger than 50 MB.");
    for (const run of new MapStore(rest[1] ?? process.cwd()).importReport(fs.readFileSync(rest[0], "utf8"))) {
      const placed = run.findings.filter(item => item.path).length;
      console.log(`${run.tool}: ${run.findings.length} results, ${placed} placed on the map${run.passed === undefined ? "" : `, ${run.passed} tests passed`}${run.omitted ? `, ${run.omitted} left out` : ""}.`);
    }
    console.log("Kept in .revim on this computer. Git ignores that folder.");
    return;
  }
  if (command === "gaps") {
    const { vision, requirements } = visionReport(new MapStore(rest[0] ?? process.cwd()).read().document);
    console.log(vision ? `Goal${vision.approval === "suggested" ? " (suggested, not approved)" : ""}: ${vision.statement}` : "No vision is recorded yet.");
    if (!requirements.length) console.log("No requirements are recorded yet. Add them in the map's Vision panel.");
    for (const { requirement, status } of requirements) {
      console.log(`\n${REQUIREMENT_STATES[status.state].label}: ${requirement.title} (${requirement.priority ?? "should"})`);
      for (const criterion of status.criteria) console.log(`  ${{ passed: "confirmed", failed: "failed", recheck: "check again", "test-linked": "test linked, result unknown", unchecked: "not checked" }[criterion.state]}: ${criterion.text}`);
    }
    return;
  }
  if (command === "edit") {
    if (!rest[0]) throw new Error("Name a JSON file of edits, or - to read standard input.");
    const result = new MapStore(rest[1] ?? process.cwd()).edit(JSON.parse(fs.readFileSync(rest[0] === "-" ? 0 : rest[0], "utf8")), { author: "Command line", reason: "Edited from the command line" });
    result.changes.forEach(change => console.log(change));
    return;
  }
  if (command === "validate" || command === "export") {
    if (!rest[0]) throw new Error(`Name a .revim file: revim ${command} architecture.revim`);
    if (command === "validate") {
      const document = parseRevim(fs.readFileSync(rest[0], "utf8"));
      console.log(`${rest[0]} is valid: ${document.nodes.length} nodes, ${document.relationships.length} relationships, ${document.evidence?.length ?? 0} evidence records.`);
    } else {
      const output = rest[1] ?? rest[0].replace(/(?:\.revim)?$/, ".html");
      exportHtml(rest[0], output);
      console.log(`Wrote ${output}. Review file paths and names before sharing it.`);
    }
    return;
  }
  if (command === "scan") args = rest;
  const force = args.includes("--force");
  const paths = args.filter(argument => argument !== "--force");
  if (paths.length > 1) throw new Error("Provide at most one workspace folder.");
  const result = new MapStore(paths[0] ?? process.cwd()).refresh({ force });
  console.log(`${result.changed ? "Created" : "Already up to date:"} ${result.file}`);
  console.log(`Analyzed ${result.files} source files; found ${result.imports} import relationships.`);
  if (result.truncated) console.log(`Analysis was limited to the first ${MAX_SOURCE_FILES} files.`);
  if (result.skipped.length) console.log(`Skipped ${result.skipped.length} files larger than 2 MB: ${result.skipped.slice(0, 5).join(", ")}`);
  for (const problem of result.problems.slice(0, 10)) console.log(`Partly read ${problem.path}:${problem.line}: ${problem.message}`);
  if (result.problems.length > 10) console.log(`${result.problems.length - 10} more files have syntax errors.`);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(`Revim failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
