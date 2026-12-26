import * as fs from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { LANGUAGE_NAMES, MAX_SOURCE_FILES } from "@revim/analyzer";
import { parseRevim } from "@revim/format";
import { REQUIREMENT_STATES, visionReport } from "@revim/core";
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
  revim resources [--json]                 List this computer's hardware and developer tools
  revim mcp [folder]                       Serve the map to a coding agent over MCP (stdin and stdout)

--force regenerates an existing document and preserves layout, names, groups and notes.
Reads ${LANGUAGE_NAMES}. Nothing is executed and nothing uses the network.
An export includes file paths, symbol names and descriptions, but no source code.`;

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
