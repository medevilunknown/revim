import * as fs from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { DATA, LANGUAGE_FOLDER, LANGUAGE_NAMES, LANGUAGES, MAX_FORMAT_FILES, MAX_SOURCE_BYTES, MAX_SOURCE_FILES, UNREAD, languageSet, supportOf, type LanguageSupport } from "@revim/analyzer";
import { parseRevim, serializeRevim } from "@revim/format";
import { REVIEW_LIMIT, describeReview, sortReview, checkWork, compareScenarios, scenarioLines, costLine, summarizeCosts, totalLine, GraphIndex, explainNode, explainProject, HARNESS_PRESETS, INTENTS, MEMORY_STATES, memoryLine, memoryStatus, TOOL_JOBS, TOOL_KINDS, TOOL_STATES, REQUIREMENT_STATES, describeChangeset, outlineMap, readProgram, resolveReference, isVisionSigned, visionReport, type AgentReport, type Intent, type MemoryState, type ToolState } from "@revim/core";
import { describeInventory, inventory } from "./resources.js";
import { createInterface } from "node:readline/promises";
import { serve } from "./mcp.js";
import { describeRun, harnessDigest } from "./runner.js";
import { agentAccess, belongsInside, defaultImage, findSandbox, withAgents } from "./sandbox.js";
import { MapStore, projectLanguages } from "./store.js";
import { toolRegistry } from "./detect.js";
import { checkUpdates, describeUpdates } from "./updates.js";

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
  revim program [--force] <graph.json|-> [out.revim]
                                           Draw one Mend program from what its compiler knows, written by: anvil graph file.mend
  revim edit <edits.json|-> [folder]       Apply a list of map edits. - reads standard input
  revim gaps [folder]                      List requirements and what nobody has confirmed
  revim costs [folder]                     List what the project costs, each amount with its source and date, and what adds up. Scenarios show what it would cost with other quantities
  revim memory [folder]                    List what was decided and learned, and which of it still counts
  revim changes [--since <commit>] [--until <commit>] [--json] [folder]
                                           Say what changed in the code since a commit (default: the last one)
  revim review [--since <commit>] [--until <commit>] [--for <request>] [--strict] [--json] [folder]
                                           Say what in a change deserves a second look and why, by fixed rules.
                                           --for also names changes that nothing connects with the request.
                                           --strict ends with an error when something should be looked at first
  revim explain [part] [--folder <folder>] Explain the whole project to a newcomer, or one part of it
  revim outline [part] [--folder <folder>] Print the whole map as short text: every file, what it is and what it uses
  revim context <part> [--do <text>] [--intent <name>] [folder]
                                           Print focused context for an agent. Names no secrets, holds no source code
  revim import <report> [folder]           Add a SARIF, JUnit XML or stack trace report to the map, or test
                                           coverage as LCOV or Cobertura XML, to see which changed lines ran
  revim records [folder] [--accept]        List the work of agents, and records that were changed outside Revim.
  revim inspect [folder]                   List what nothing uses, what needs itself to load and what exists twice.
                                           Reads TypeScript and JavaScript. The results also show on the map
  revim tools [--all] [--json] [--map] [--computer] [folder]
                                           Show the agents, tools and checks around the project, and what to keep or add.
                                           --map draws them in engineering.revim; --computer includes tools only this computer has
  revim updates [--json] [folder]          Ask GitHub whether the tools found around the project have a newer version, a security
                                           notice or no maintainer. Uses the internet, and only when you run it
  revim harness [add <name>] [folder]      List chains of agents and checks, or add one: ${HARNESS_PRESETS.map(item => item.id).join(", ")}
  revim run <harness> [--do <text>] [--here] [--show] [--approve <code>]
            [--sandbox [--image <name>] [--install]
             [--agent-image <name> [--reach <hosts>] [--pass <variables>]]] [folder]
                                           Show the exact commands of a harness and run them after you agree.
                                           --sandbox runs its checks in Docker without network, your files or your settings;
                                           --install first gets the npm packages they need;
                                           --agent-image runs its agents in Docker too. They reach only the hosts of --reach
                                           and see only the variables of --pass
  revim languages [--json] [folder]        List every language Revim reads and how far, with those a project describes itself
  revim languages --check <file.json> [sample]
                                           Check a language description and show what it reads in a sample file
  revim resources [--json]                 List this computer's hardware and developer tools
  revim mcp [folder]                       Serve the map to a coding agent over MCP (stdin and stdout)

--force regenerates an existing document and preserves layout, names, groups and notes.
Reads ${LANGUAGE_NAMES}. Nothing uses the network, and only "revim run" executes anything.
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

/** What the editor asks for, in a process of its own so that a large project never blocks VS Code. One JSON answer on standard output. */
function bridge(root: string, action: string): void {
  const input = JSON.parse(fs.readFileSync(0, "utf8") || "{}") as { map?: string; since?: string; references?: unknown; objective?: unknown; preset?: string; file?: string; id?: string; request?: string; nodeId?: string; report?: AgentReport };
  const store = new MapStore(root);
  const answer = ((): unknown => {
    switch (action) {
      case "records": { const { tasks, missing } = store.checkedTasks(); return { tasks, missingTasks: missing, findings: store.findings(), runs: store.runs() }; }
      case "baseline": {
        const { from, before, code } = store.changes({ since: input.since, map: input.map });
        return { label: `${from.commit.slice(0, 7)} ${from.subject}`, nodes: before.nodes, relationships: before.relationships, code };
      }
      case "tools": { const { statuses, advice } = store.tools(); return { statuses, advice, presets: HARNESS_PRESETS.map(({ id, title, summary }) => ({ id, title, summary })) }; }
      case "tools-map": return { file: store.refreshTools().file };
      case "harness": return store.addHarness(String(input.preset));
      case "changes": { const { from, changeset, after } = store.changes(); const names = new Map(after.nodes.map(node => [node.id, node.sources?.[0]?.path ?? node.title])); return { text: `Since ${from.commit.slice(0, 7)} ${from.subject}:\n${describeChangeset(changeset, { nameOf: id => names.get(id) ?? id, limit: 40, code: false })}` }; }
      case "select": store.share(input.references, input.objective); return {};
      case "work-start": return { id: store.startTask(String(input.request).replace(/\s+/g, " ").trim(), "Claude Code", String(input.request), { nodeId: input.nodeId }).id };
      case "work-drop": store.dropTask(String(input.id)); return {};
      case "work-finish": { const { task, document } = store.finish(input.id, input.map, input.report); return { lines: checkWork(task.changeset!, new GraphIndex(document), input.nodeId) }; }
      case "inspect": { const { findings, omitted } = store.inspect(input.map); return { found: findings.length + omitted }; }
      case "import": { const { runs, coverage } = store.importFile(String(input.file)); return { ...(coverage ? { coverage: { ...coverage, outdated: coverage.outdated.length } } : {}), runs: runs.map(run => ({ tool: run.tool, findings: run.findings.length, placed: run.findings.filter(item => item.path).length, passed: run.passed })) }; }
      default: throw new Error(`Unknown request ${action}`);
    }
  })();
  process.stdout.write(JSON.stringify(answer));
}

async function ask(question: string): Promise<boolean | undefined> {
  if (!process.stdin.isTTY) return undefined;
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try { return /^y(?:es)?$/i.test((await terminal.question(`${question} [y/N] `)).trim()); } finally { terminal.close(); }
}

const LEVELS: Array<[keyof LanguageSupport["levels"], string]> = [["symbols", "definitions"], ["links", "links between files"], ["framework", "addresses it serves"], ["semantics", "particular concepts"], ["crossLanguage", "links to other languages"]];
function languages(rest: string[]): void {
  const { options, positional } = readOptions(rest, ["check"], ["json"]);
  if (options.check) {
    const set = languageSet([{ path: options.check, content: fs.readFileSync(options.check, "utf8") }]);
    if (set.problems.length) throw new Error(set.problems[0].message);
    const [language] = set.languages, sample = positional[0];
    console.log(`${language.name} can be used. Put the file in ${LANGUAGE_FOLDER}/ at the top of a project.`);
    if (!sample) return;
    if (set.of(sample)?.id !== language.id) throw new Error(`${sample} does not match the files that ${language.name} names`);
    if (fs.statSync(sample).size > MAX_SOURCE_BYTES) throw new Error("The sample is larger than 2 MB");
    const facts = language.inspect(sample, fs.readFileSync(sample, "utf8")), list = (title: string, items: string[]) => console.log(`${title}: ${items.length ? items.slice(0, 40).join(", ") : "none"}`);
    list("Defines", facts.symbols.map(item => `${item.name} (line ${item.line})`)); list("Imports", facts.imports.map(item => `${item.specifier} (line ${item.line})`));
    list("Concepts", (facts.concepts ?? []).map(item => `${item.name} (line ${item.line})`)); if (facts.package) console.log(`Belongs to: ${facts.package}`);
    return;
  }
  const set = positional[0] ? projectLanguages(fs.realpathSync(positional[0])) : undefined, all = (set?.languages ?? LANGUAGES).map(supportOf);
  if (options.json) { console.log(JSON.stringify({ languages: all, notRead: [...new Set(Object.values(UNREAD))], data: DATA, problems: set?.problems ?? [] }, null, 2)); return; }
  for (const format of [false, true]) {
    console.log(`\n${format ? "Layout, interfaces, infrastructure and builds" : "Programming languages"}`);
    for (const item of all.filter(language => language.format === format).sort((a, b) => a.name.localeCompare(b.name))) console.log(`  ${item.name.padEnd(30)} ${LEVELS.filter(([level]) => item.levels[level] !== "no").map(([, text]) => text).join(", ")}`);
  }
  console.log(`\nRecognised, not read yet: ${[...new Set(Object.values(UNREAD))].join(", ")}.\nNot drawn, because they hold data: ${DATA}.\nRevim reads text. Only TypeScript and JavaScript are read with their own parser, and no program is ever run.`);
  for (const problem of set?.problems ?? []) console.log(`${problem.path}: ${problem.message}`);
}

function tools(rest: string[]): void {
  const { options, positional } = readOptions(rest, [], ["all", "json", "map", "computer"]);
  const store = new MapStore(positional[0] ?? process.cwd());
  if (options.map) {
    const { file, changed, parts, problems } = store.refreshTools({ computer: options.computer });
    console.log(`${changed ? "Wrote" : "Already up to date:"} ${file} (${parts} parts)`);
    problems.forEach(problem => console.log(`Left out ${problem}`));
    return;
  }
  const { statuses, advice, problems } = store.tools();
  if (options.json) { console.log(JSON.stringify({ tools: statuses, advice, problems }, null, 2)); return; }
  for (const state of Object.keys(TOOL_STATES) as ToolState[]) {
    const items = statuses.filter(item => item.state === state);
    if (!items.length || !options.all && state !== "in-project" && state !== "installed") continue;
    console.log(`\n${TOOL_STATES[state].label}`);
    for (const { tool, reason } of items) console.log(`  ${tool.name} (${TOOL_KINDS[tool.kind]}): ${tool.does.map(job => TOOL_JOBS[job]).join(", ")}${state === "available" ? "" : `. ${reason}`}`);
  }
  console.log(advice.length ? "\nAdvice, from the map and the names above" : store.exists() ? "\nNothing to add, replace or remove stands out." : "\nRun revim in this folder first to get advice that fits the code.");
  for (const item of advice) console.log(`  ${item.text}. ${item.why}`);
  problems.forEach(problem => console.log(`Left out ${problem}`));
  if (!options.all) console.log("\n--all also lists tools that were not found. Tools were found by name; none was started.");
}

async function updates(rest: string[]): Promise<void> {
  const { options, positional } = readOptions(rest, [], ["json"]);
  // Only descriptions that come with Revim are looked up. A project's own could name an address of its choice.
  const known = new Set(toolRegistry().map(tool => tool.id));
  const found = new MapStore(positional[0] ?? process.cwd()).tools().statuses.filter(item => (item.state === "in-project" || item.state === "installed") && known.has(item.tool.id)).map(item => item.tool);
  if (!found.length) { console.log("None of the tools that Revim knows was found here."); return; }
  if (!options.json) console.log(`Asking GitHub about ${found.length} ${found.length === 1 ? "tool" : "tools"}. GitHub sees your internet address and which tools you ask about, and nothing about the project.\n`);
  const result = await checkUpdates(found);
  console.log(options.json ? JSON.stringify(result, null, 2) : describeUpdates(result));
}

async function run(rest: string[]): Promise<void> {
  const { options, positional } = readOptions(rest, ["do", "approve", "image", "agent-image", "reach", "pass"], ["here", "show", "sandbox", "install"]);
  if (!positional[0]) throw new Error("Name a harness. List them with: revim harness");
  const store = new MapStore(positional[1] ?? process.cwd()), harness = store.harness(positional[0]);
  const objective = options.do ?? "", where = options.here ? "here" as const : "copy" as const;
  if (!options.sandbox && (options.image !== undefined || options.install)) throw new Error("--image and --install belong to --sandbox");
  if (!options.sandbox && options["agent-image"] !== undefined) throw new Error("--agent-image, --reach and --pass belong to --sandbox");
  if (options["agent-image"] === undefined && (options.reach !== undefined || options.pass !== undefined)) throw new Error("--reach and --pass need --agent-image, the image that contains the agent");
  if (options.sandbox && options.here) throw new Error("A sandbox always works on a separate copy, so it cannot be combined with --here");
  const programs = harness.steps.flatMap(node => node.step && belongsInside(node.step) && Array.isArray(node.step.run) ? [String(node.step.run[0])] : []);
  const asked = harness.steps.flatMap(node => node.step?.type === "agent" && Array.isArray(node.step.run) ? [String(node.step.run[0])] : []), agentImage = options["agent-image"];
  if (agentImage !== undefined && !asked.length) throw new Error("This harness has no agent, so --agent-image has nothing to do");
  const access = agentImage === undefined ? undefined : agentAccess(asked, options.reach, options.pass);
  if (options.sandbox && !programs.length && !access) throw new Error("This harness has no checks that run project code, so there is nothing to put in a sandbox");
  const found = options.sandbox ? findSandbox(options.image ?? defaultImage(programs), options.install === true) : undefined;
  const sandbox = found && access ? withAgents(found, agentImage!, access) : found;
  const digest = harnessDigest(harness, objective, where, sandbox);
  console.log(describeRun(harness, objective, where, sandbox));
  if (options.show) { console.log(`\nNothing ran. To run exactly this without a question, for example from a schedule: --approve ${digest}`); return; }
  if (options.approve !== undefined) { if (options.approve !== digest) throw new Error(`The approval ${options.approve} is not for these commands`); }
  else {
    const answer = await ask("\nRun these commands?");
    if (answer !== true) { console.log(answer === undefined ? `Nothing ran, because nobody can answer here. After reading the commands above, add --approve ${digest}` : "Nothing ran."); process.exitCode = 1; return; }
  }
  const record = await store.run({ harness, objective, where, sandbox, approvedDigest: digest, confirm: ask, echo: text => { process.stdout.write(text); } });
  console.log(`\n${{ passed: "Every step passed", failed: "A step failed", blocked: "Stopped before the end" }[record.state]}.`);
  for (const step of record.steps) console.log(`  ${{ passed: "passed", failed: "failed", blocked: "stopped", "not-run": "not run" }[step.state]}: ${step.title}${step.attempt > 1 ? ` (try ${step.attempt})` : ""}${step.reason ? `. ${step.reason}` : ""}`);
  if (record.summary) console.log(`\n${record.summary}`);
  if (record.patch) console.log(`\nYour files are unchanged. The change is in ${record.patch}. Look at it, then apply it with: git apply ${record.patch}`);
  if (record.state !== "passed") process.exitCode = 1;
}

async function main(args: string[]): Promise<void> {
  if (args.includes("--help") || args.includes("-h")) { console.log(HELP); return; }
  const [command, ...rest] = args;
  if (command === "mcp") {
    if (rest.length > 1) throw new Error("Provide at most one project folder.");
    serve(new MapStore(rest[0] ?? process.cwd()), REVIM_VERSION);
    return;
  }
  if (command === "bridge") { bridge(rest[0], rest[1]); return; }
  if (command === "tools") { tools(rest); return; }
  if (command === "run") { await run(rest); return; }
  if (command === "updates") { await updates(rest); return; }
  if (command === "harness") {
    const adding = rest[0] === "add", folder = rest[adding ? 2 : 0] ?? process.cwd();
    const store = new MapStore(folder);
    if (adding) {
      if (!rest[1]) throw new Error(`Choose from ${HARNESS_PRESETS.map(item => item.id).join(", ")}.`);
      const { flowId, missing } = store.addHarness(rest[1]);
      missing.forEach(item => console.log(`Not included: ${item}`));
      console.log(`Added to engineering.revim. Nothing ran. See its commands with: revim run ${flowId.replace(/^flow:/, "")} --show`);
      return;
    }
    const found = store.harnesses();
    for (const { flow, steps, problems } of found) { console.log(`${flow.id.replace(/^flow:/, "")}: ${steps.map(node => node.title).join(", then ")}`); problems.forEach(item => console.log(`  ${item.level === "error" ? "Problem" : "Note"}: ${item.text}`)); }
    if (!found.length) console.log("There is no harness yet. You can add:");
    for (const preset of HARNESS_PRESETS.filter(item => !found.some(({ flow }) => flow.id === `flow:${item.id}`))) console.log(`  revim harness add ${preset.id}: ${preset.summary}`);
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
  if (command === "review") {
    const { options, positional } = readOptions(rest, ["since", "until", "for"], ["json", "strict"]);
    if (positional.length > 1) throw new Error("Provide at most one project folder.");
    const { from, to, changeset, now } = new MapStore(positional[0] ?? process.cwd()).changes({ since: options.since, until: options.until, request: options.for }), findings = changeset.review ?? [], { open, aside } = sortReview(now, findings);
    if (options.json) console.log(JSON.stringify({ from, to, findings: [...open, ...aside].map(({ finding, state, decision }) => ({ ...finding, status: state, ...(decision ? { setAside: { reason: decision.reason, by: decision.statedBy, at: decision.statedAt } } : {}) })), ...(changeset.asked ? { asked: changeset.asked } : {}), limits: [REVIEW_LIMIT, ...changeset.limits] }, null, 2));
    else console.log(`Since ${from.commit.slice(0, 9)} (${from.subject})${to ? ` up to ${to.commit.slice(0, 9)} (${to.subject})` : ""}. ${changeset.headline}\n\n${describeReview(findings, { document: now, asked: changeset.asked })}${changeset.limits.length ? `\n\n${changeset.limits.join("\n")}` : ""}`);
    if (options.strict && open.some(item => item.finding.level === "error")) process.exitCode = 1;
    return;
  }
  if (command === "outline" || command === "explain") {
    const { options, positional } = readOptions(rest, ["folder"], []);
    if (positional.length > 1) throw new Error("Name at most one part.");
    const { document } = new MapStore(options.folder ?? process.cwd()).read();
    let scopeId: string | undefined;
    if (positional[0]) {
      const { reference, candidates } = resolveReference(document, positional[0]);
      if (reference?.type !== "part") throw new Error(candidates.length ? `"${positional[0]}" could be ${candidates.join(", ")}. Name one of them.` : `"${positional[0]}" is not on the map.`);
      scopeId = reference.id;
    }
    if (command === "explain") {
      const { title, steps } = scopeId ? explainNode(document, scopeId, "explain") : explainProject(document);
      const marks = { confirmed: "", inferred: " (inferred)", proposed: " (planned)", unknown: " (unknown)" };
      console.log([title, ...steps.map(step => `${step.text.replace("\n", `${marks[step.certainty]}\n`)}${step.text.includes("\n") ? "" : marks[step.certainty]}`)].join("\n\n"));
      return;
    }
    console.log(outlineMap(document, { scopeId }));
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
    if (!rest[0]) throw new Error("Name a report: SARIF, JUnit XML, a stack trace, or coverage as LCOV or Cobertura XML.");
    if (fs.statSync(rest[0]).size > 50 * 1024 * 1024) throw new Error("The report is larger than 50 MB.");
    const { runs, coverage } = new MapStore(rest[1] ?? process.cwd()).importFile(rest[0]);
    if (coverage) console.log(`${coverage.format} coverage: ${coverage.files} file${coverage.files === 1 ? "" : "s"} placed${coverage.omitted ? `, ${coverage.omitted} not in the project` : ""}.${coverage.outdated.length ? ` Out of date, because they changed after the report was written: ${coverage.outdated.slice(0, 8).join(", ")}${coverage.outdated.length > 8 ? ` and ${coverage.outdated.length - 8} more` : ""}. Run the tests again.` : ""} "revim changes" now says which changed lines ran.`);
    for (const run of runs) {
      const placed = run.findings.filter(item => item.path).length;
      console.log(`${run.tool}: ${run.findings.length} results, ${placed} placed on the map${run.passed === undefined ? "" : `, ${run.passed} tests passed`}${run.omitted ? `, ${run.omitted} left out` : ""}.`);
    }
    console.log("Kept in .revim on this computer. Git ignores that folder.");
    return;
  }
  if (command === "inspect") {
    const { findings, omitted, limits } = new MapStore(rest[0] ?? process.cwd()).inspect();
    for (const item of findings) console.log(`${item.path}:${item.line}  ${item.name}. ${item.text}`);
    console.log(`${findings.length ? `\n${findings.length + omitted} to look at. They also show on the map` : "Nothing stood out"}. ${limits}`);
    return;
  }
  if (command === "records") {
    const { options, positional } = readOptions(rest, [], ["accept"]), store = new MapStore(positional[0] ?? process.cwd()), { tasks, warning } = store.checkedTasks();
    const notes = { changed: "This record was changed outside Revim", added: "Revim did not write this record", unchecked: "Not checked: from before Revim kept receipts here" };
    for (const task of tasks) console.log(`${task.startedAt.slice(0, 16).replace("T", " ")}  ${task.title} (${task.author})${task.finishedAt ? "" : ", not finished"}${task.changeset ? `\n    ${task.changeset.headline}` : ""}${task.record ? `\n    ${notes[task.record]}` : ""}`);
    if (!tasks.length) console.log("No work is recorded here.");
    if (warning) { console.log(`\n${warning.replace(/ A person can.*/, "")}`); process.exitCode = 1; }
    if (options.accept) {
      if (await ask("Accept the records as they are now?")) { store.acceptTasks(); console.log("Accepted."); process.exitCode = 0; } else console.log("Nothing was accepted. This asks a person in a terminal.");
    }
    return;
  }
  if (command === "gaps") {
    const { document } = new MapStore(rest[0] ?? process.cwd()).read(), { vision, requirements } = visionReport(document);
    console.log(vision ? `Goal${vision.approval === "suggested" ? " (suggested, not approved)" : isVisionSigned(document, vision) ? "" : " (marked as approved, not verified here)"}: ${vision.statement}` : "No vision is recorded yet.");
    if (!requirements.length) console.log("No requirements are recorded yet. Add them in the map's Vision panel.");
    for (const { requirement, status } of requirements) {
      console.log(`\n${REQUIREMENT_STATES[status.state].label}: ${requirement.title} (${requirement.priority ?? "should"})${requirement.approval === "approved" && !status.approvalSigned && status.state !== "unsigned" ? ". Its approval is not verified here" : ""}`);
      for (const criterion of status.criteria) console.log(`  ${{ passed: "confirmed", failed: "failed", recheck: "check again", unsigned: "marked as confirmed, not verified here", "test-linked": "test linked, result unknown", unchecked: "not checked" }[criterion.state]}: ${criterion.text}`);
    }
    return;
  }
  if (command === "costs") {
    const { document } = new MapStore(rest[0] ?? process.cwd()).read(), costs = document.costs ?? [];
    if (!costs.length) console.log("No costs are recorded yet. That does not mean the project is free to run. Add them in the map's Vision panel.");
    for (const cost of costs) console.log(costLine(document, cost, new Date()));
    const { totals, leftOut, advice } = summarizeCosts(document);
    if (totals.length) console.log(`\nTogether\n${totals.map(total => `  ${totalLine(total)}`).join("\n")}`);
    if (leftOut.length) console.log(`\nNot counted\n${leftOut.map(item => `  ${item.title}: ${item.why}`).join("\n")}`);
    if (advice.length) console.log(`\nTo look at\n${advice.map(item => `  ${item}`).join("\n")}`);
    const { results, lowest } = compareScenarios(document);
    if (results.length) console.log(`\nWhat if. Quantities are assumptions, amounts are the recorded ones\n${results.map(result => scenarioLines(result).map((line, index) => `${index ? "    " : "  "}${line}`).join("\n")).join("\n")}`);
    if (lowest) console.log(`  Lowest: ${results.find(result => result.id === lowest)!.title}`);
    return;
  }
  if (command === "memory") {
    const { document } = new MapStore(rest[0] ?? process.cwd()).read(), index = new GraphIndex(document), notes = document.memory ?? [];
    if (!notes.length) console.log("Nothing is recorded yet. Add a decision, a rule or something you learned in the map's Vision panel.");
    for (const state of Object.keys(MEMORY_STATES) as MemoryState[]) {
      const found = notes.filter(note => memoryStatus(index, note).state === state);
      if (found.length) console.log(`${MEMORY_STATES[state].label}\n${found.map(note => `  ${memoryLine(index, note)}`).join("\n")}`);
    }
    return;
  }
  if (command === "edit") {
    if (!rest[0]) throw new Error("Name a JSON file of edits, or - to read standard input.");
    const result = new MapStore(rest[1] ?? process.cwd()).edit(JSON.parse(fs.readFileSync(rest[0] === "-" ? 0 : rest[0], "utf8")), { author: "Command line", reason: "Edited from the command line" });
    result.changes.forEach(change => console.log(change));
    return;
  }
  if (command === "program") {
    const { options, positional: [input, target] } = readOptions(rest, [], ["force"]);
    if (!input) throw new Error("Name a graph written with: anvil graph file.mend > graph.json. Use - to read standard input.");
    if (input === "-" && !target) throw new Error("Name the file to write as well: revim program - out.revim");
    const output = target ?? input.replace(/(?:\.json)?$/, ".revim");
    if (fs.existsSync(output) && !options.force) throw new Error(`${output} exists already. Use --force to replace it.`);
    const { document, findings } = readProgram(JSON.parse(fs.readFileSync(input === "-" ? 0 : input, "utf8")));
    fs.writeFileSync(output, serializeRevim(document));
    console.log(`Wrote ${output}: ${document.nodes.length} functions, ${document.relationships.length} calls.`);
    for (const item of findings.flatMap(run => run.findings)) console.log(`  ${item.level === "error" ? "Broken" : "  because"}: ${item.text}, line ${item.line}`);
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
  if (command === "languages") { languages(rest); return; }
  if (command === "scan") args = rest;
  const force = args.includes("--force");
  const paths = args.filter(argument => argument !== "--force");
  if (paths.length > 1) throw new Error("Provide at most one workspace folder.");
  const result = new MapStore(paths[0] ?? process.cwd()).refresh({ force });
  console.log(`${result.changed ? "Created" : "Already up to date:"} ${result.file}`);
  console.log(`Analyzed ${result.files} source files; found ${result.imports} import relationships${result.unimported ? ` and ${result.unimported} between files that use each other without an import` : ""}.`);
  if (result.warning) console.log(`\nWarning: ${result.warning}\n`);
  result.summary.forEach(line => console.log(line));
  if (result.truncated) console.log(`Analysis was limited to the first ${MAX_SOURCE_FILES} files.`);
  if (result.skipped.length) console.log(`Skipped ${result.skipped.length} files larger than 2 MB: ${result.skipped.slice(0, 5).join(", ")}`);
  if (result.unlisted) console.log(`${result.unlisted} layout and settings files are left out, because a map holds at most ${MAX_FORMAT_FILES} of them.`);
  for (const problem of result.problems.slice(0, 10)) console.log(`Partly read ${problem.path}:${problem.line}: ${problem.message}`);
  if (result.problems.length > 10) console.log(`${result.problems.length - 10} more files have syntax errors.`);
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(`Revim failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
