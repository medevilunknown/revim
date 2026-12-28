// A harness is a short chain of steps: ask an agent, run checks, stop for a person. This file describes and checks one; it runs nothing.
import type { RevimDocument, RevimNode, RevimRelationship } from "./index.js";
import type { ToolJob, ToolStatus } from "./tools.js";

export type StepType = "agent" | "check" | "approval";
export interface RevimStep {
  type: StepType;
  /** Program and arguments, never a shell line. "{objective}" is replaced, as one argument, by what the person asked for, and "{feedback}" by what a later step found when it sent the work back. */
  run?: string[];
  timeoutMinutes?: number;
  /** How often the step, or the step it sends work back to, may be tried again. */
  retries?: number;
  /** The agent only reads, and its last line must say whether the work is good. Anything else counts as a failure. */
  verdict?: boolean;
  /** Names of environment variables it may see besides the basics. Values are never stored. */
  env?: string[];
}
export const STEP_TYPES: Record<StepType, { label: string; detail: string }> = {
  agent: { label: "Agent", detail: "Asks a coding agent you already have. Uses your plan or keys with that agent." },
  check: { label: "Check", detail: "Runs a command and stops the chain if it fails." },
  approval: { label: "Your approval", detail: "Waits until you say yes." }
};
export interface HarnessProblem { level: "error" | "warning"; nodeId: string; text: string }
export interface Harness { flow: RevimNode; steps: RevimNode[]; /** Step id to the step that gets the work back when it fails. */ retry: Map<string, string>; problems: HarnessProblem[] }

export const harnessFlows = (document: RevimDocument): RevimNode[] => document.nodes.filter(node => node.kind === "harness:flow");
const nameOf = (node: RevimNode) => node.presentation?.title ?? node.title;
const SHELLS = /^(?:.*[\\/])?(?:sh|bash|zsh|fish|dash|cmd|powershell|pwsh)(?:\.exe)?$/i;

/** Puts the steps in order and lists what would stop or weaken the chain. Steps come from a file, so nothing about them is assumed. */
export function readHarness(document: RevimDocument, flowId: string, statuses: ToolStatus[] = []): Harness {
  const flow = document.nodes.find(node => node.id === flowId && node.kind === "harness:flow");
  if (!flow) throw new Error(`There is no harness ${flowId}`);
  const members = document.nodes.filter(node => node.parentId === flowId && node.kind === "harness:step");
  const ids = new Set(members.map(node => node.id)), problems: HarnessProblem[] = [];
  const say = (level: HarnessProblem["level"], nodeId: string, text: string) => problems.push({ level, nodeId, text });
  const next = document.relationships.filter(edge => edge.kind === "harness:next" && ids.has(edge.source) && ids.has(edge.target));
  const after = new Map<string, string>(), reached = new Set<string>();
  for (const edge of next) {
    if (after.has(edge.source)) say("error", edge.source, "It leads to two steps. Revim runs one step after another.");
    if (reached.has(edge.target)) say("error", edge.target, "Two steps lead to it. Revim runs one step after another.");
    after.set(edge.source, edge.target); reached.add(edge.target);
  }
  const starts = members.filter(node => !reached.has(node.id));
  if (!members.length) say("error", flowId, "It has no steps yet.");
  else if (starts.length !== 1) say("error", flowId, starts.length ? `${starts.map(nameOf).join(" and ")} are not connected into one chain.` : "Its steps form a circle, so there is no first step.");
  const steps: RevimNode[] = [];
  for (let cursor: string | undefined = starts[0]?.id; cursor && !steps.some(node => node.id === cursor); cursor = after.get(cursor)) steps.push(members.find(node => node.id === cursor)!);
  const place = new Map(steps.map((node, index) => [node.id, index]));
  const retry = new Map<string, string>();
  for (const edge of document.relationships.filter(item => item.kind === "harness:retry" && ids.has(item.source))) {
    if (!place.has(edge.target) || place.get(edge.target)! >= (place.get(edge.source) ?? -1)) say("error", edge.source, "It can only send work back to an earlier step.");
    else retry.set(edge.source, edge.target);
  }
  for (const node of steps) {
    const step = node.step as RevimStep | undefined;
    if (!step || !Object.hasOwn(STEP_TYPES, String(step.type))) { say("error", node.id, "It does not say what kind of step it is."); continue; }
    if (step.type !== "approval") {
      if (!Array.isArray(step.run) || !step.run.length || step.run.length > 100 || step.run.some(item => typeof item !== "string" || item.length > 4000 || item.includes("\0")) || !step.run[0]) say("error", node.id, "It has no command to run.");
      else {
        if (SHELLS.test(step.run[0])) say("warning", node.id, "It starts a shell, which can do anything. Name the program itself if you can.");
        if (step.run[0].includes("{objective}")) say("error", node.id, "The program to run cannot come from the request.");
        const tool = statuses.find(item => item.tool.detect.commands?.includes(step.run![0]));
        if (tool && tool.state !== "installed" && tool.state !== "in-project") say("error", node.id, `${tool.tool.name} was not found on this computer.`);
        if (step.type === "agent" && !step.run.some(item => item.includes("{objective}"))) say("warning", node.id, "It never passes on what you asked for.");
      }
    }
    for (const [key, most] of [["timeoutMinutes", 240], ["retries", 5]] as const) if (step[key] !== undefined && (typeof step[key] !== "number" || !(step[key]! >= 0) || step[key]! > most)) say("error", node.id, `${key === "retries" ? "Retries" : "The time limit"} must be between 0 and ${most}.`);
    if (step.verdict !== undefined && (step.verdict !== true || step.type !== "agent")) say("error", node.id, "Only an agent can give a verdict.");
    if (step.env !== undefined && (!Array.isArray(step.env) || step.env.some(item => !/^[A-Za-z_]\w{0,99}$/.test(String(item))))) say("error", node.id, "It may list only names of environment variables, never values.");
  }
  const typeOf = (node: RevimNode) => (node.step as RevimStep | undefined)?.type;
  // A review changes nothing, so nothing has to be checked after it.
  const lastAgent = steps.map(node => typeOf(node) === "agent" && !node.step?.verdict).lastIndexOf(true);
  if (lastAgent >= 0) {
    if (!steps.slice(lastAgent + 1).some(node => typeOf(node) === "check")) say("warning", steps[lastAgent].id, "Nothing checks the work after this agent.");
    if (!steps.some(node => typeOf(node) === "approval")) say("warning", flowId, "No step waits for you. The result is still only a patch until you apply it.");
  }
  return { flow, steps, retry, problems };
}

export interface HarnessPreset { id: string; title: string; summary: string; /** Jobs it wants covered by a scanner or a quality tool. */ jobs: ToolJob[]; approval: "none" | "before" | "after"; review?: boolean; localOnly?: boolean; retries: number }
export const HARNESS_PRESETS: HarnessPreset[] = [
  { id: "minimal", title: "Minimal", summary: "One agent, then the project's own tests.", jobs: [], approval: "none", retries: 0 },
  { id: "careful", title: "Careful", summary: "One agent, tests and type checks, one more try if they fail, then you decide.", jobs: ["types", "lint"], approval: "after", retries: 1 },
  { id: "security-first", title: "Security first", summary: "Adds scans for unsafe code, vulnerable packages and leaked keys. Scans suspect; they do not prove safety.", jobs: ["types", "static-scan", "dependency-scan", "secret-scan"], approval: "after", retries: 1 },
  { id: "checks-only", title: "Checks only", summary: "No agent and no model cost. Runs what the project and this computer already offer.", jobs: ["types", "lint", "secret-scan", "dependency-scan"], approval: "none", retries: 0 },
  { id: "second-opinion", title: "Second opinion", summary: "One agent writes and a second one reviews. What it finds goes back to the first, at most once. Then you decide. Uses your plan more than once.", jobs: ["types"], approval: "after", review: true, retries: 1 }
];
/** Non-interactive forms from each maker's own documentation. */
const AGENT_COMMANDS: Record<string, { write: string[]; read: string[] }> = {
  "claude-code": { write: ["claude", "--permission-mode", "acceptEdits", "-p"], read: ["claude", "--permission-mode", "plan", "-p"] },
  codex: { write: ["codex", "exec", "--sandbox", "workspace-write"], read: ["codex", "exec", "--sandbox", "read-only"] },
  "gemini-cli": { write: ["gemini", "--approval-mode", "auto_edit", "-p"], read: ["gemini", "--approval-mode", "plan", "-p"] }
};
const SCAN_COMMANDS: Record<string, string[]> = {
  // Named rules, so that Semgrep does not need its usage reporting switched on.
  semgrep: ["semgrep", "scan", "--error", "--config", "p/default", "--metrics", "off"], gitleaks: ["gitleaks", "dir", "."], "osv-scanner": ["osv-scanner", "scan", "source", "-r", "."], trivy: ["trivy", "fs", "--exit-code", "1", "."]
};
/** One of the scans above, word for word. They only read files, need the network for their rules or live outside most images, and never run the project's code. */
export const isKnownScan = (step: RevimStep): boolean => step.type === "check" && Object.values(SCAN_COMMANDS).some(command => JSON.stringify(command) === JSON.stringify(step.run));
const SCAN_JOBS: Partial<Record<ToolJob, string[]>> = { "static-scan": ["semgrep"], "dependency-scan": ["osv-scanner", "trivy"], "secret-scan": ["gitleaks"] };

const REVIEW = "Review the uncommitted changes in this folder, including new files, against the request below. Do not change files. List only problems that make the result wrong, unsafe or incomplete, each with its file and line. End with one line that says exactly VERDICT: PASS or VERDICT: CHANGES NEEDED. Request: {objective}";
/** What a review ended with. A verdict that is only quoted in the middle is not one. */
export function verdictOf(output: string): "pass" | "changes" | undefined {
  const last = output.trim().split("\n").at(-1)?.replace(/[*_`#]/g, "").trim() ?? "", found = /^VERDICT:\s*(PASS|CHANGES NEEDED)\.?$/i.exec(last)?.[1].toUpperCase();
  return found === "PASS" ? "pass" : found ? "changes" : undefined;
}

/** Builds a harness from what is really here. What is missing is reported, not replaced by an imaginary step. */
export function composeHarness(preset: HarnessPreset, statuses: ToolStatus[], scripts: Array<{ name: string; file: string; job?: ToolJob }>): { nodes: RevimNode[]; relationships: RevimRelationship[]; missing: string[] } {
  const here = new Set(statuses.filter(item => item.state === "in-project" || item.state === "installed").map(item => item.tool.id));
  const missing: string[] = [], parts: Array<{ title: string; summary: string; step: RevimStep }> = [];
  const agents = preset.id === "checks-only" ? [] : Object.keys(AGENT_COMMANDS).filter(id => here.has(id));
  const titleOf = (id: string) => statuses.find(item => item.tool.id === id)!.tool.name;
  if (preset.id !== "checks-only") {
    if (agents[0]) parts.push({ title: `Ask ${titleOf(agents[0])}`, summary: "Does the work in a separate copy of the project.", step: { type: "agent", run: [...AGENT_COMMANDS[agents[0]].write, preset.review ? "{objective}{feedback}" : "{objective}"], timeoutMinutes: 30, retries: preset.retries } });
    else missing.push("No coding agent was found that can run without a window.");
  }
  // Only scripts of the project's main folder: a script elsewhere would need another working folder.
  const scriptFor = (job: ToolJob) => scripts.find(item => item.job === job && item.file === "package.json");
  const check = (title: string, summary: string, run: string[]) => parts.push({ title, summary, step: { type: "check", run, timeoutMinutes: 15, retries: preset.retries } });
  for (const [job, title] of [["types", "Check types"], ["lint", "Check style"], ["run-tests", "Run the tests"]] as const) {
    if (job !== "run-tests" && !preset.jobs.includes(job)) continue;
    const script = scriptFor(job);
    if (script) check(title, `The project's own ${script.name} script.`, ["npm", "run", script.name]);
    else if (job === "run-tests") missing.push("The project defines no test script, so nothing checks behaviour.");
  }
  for (const job of preset.jobs) {
    const candidates = SCAN_JOBS[job];
    if (!candidates) continue;
    const tool = candidates.find(id => here.has(id));
    if (tool) check(`Scan with ${titleOf(tool)}`, "A scan suspects problems. A clean scan does not prove safety.", SCAN_COMMANDS[tool]);
    else missing.push(`Nothing found for "${{ "static-scan": "unsafe code", "dependency-scan": "vulnerable packages", "secret-scan": "leaked keys" }[job as "static-scan"]}". ${candidates.join(" or ")} would cover it.`);
  }
  if (preset.review) {
    const second = agents[1] ?? agents[0];
    if (second) parts.push({ title: `Review with ${titleOf(second)}`, summary: second === agents[0] ? "The same agent in a new session reads the change. It may share the blind spots of the first. Its opinion is not a test." : "A second agent reads the change. Its opinion is not a test.",
      step: { type: "agent", run: [...AGENT_COMMANDS[second].read, REVIEW], timeoutMinutes: 15, retries: preset.retries, verdict: true } });
    if (second && second === agents[0]) missing.push(`A different agent for the review. Only ${titleOf(second)} was found, so the same agent in a new session does it.`);
  }
  if (preset.approval === "after" && parts.length) parts.push({ title: "You decide", summary: "Look at the change and the results before the patch is kept as accepted.", step: { type: "approval" } });
  const flowId = `flow:${preset.id}`;
  const nodes: RevimNode[] = [{ id: flowId, kind: "harness:flow", title: preset.title, summary: preset.summary, position: { x: 60, y: -230 }, verified: "proposed", tags: ["harness"] }];
  const relationships: RevimRelationship[] = [];
  parts.forEach((part, index) => {
    const id = `${flowId}:${index + 1}`;
    nodes.push({ id, kind: "harness:step", title: part.title, summary: part.summary, parentId: flowId, position: { x: 60 + index * 330, y: 60 }, verified: "proposed", tags: [`step:${part.step.type}`], step: part.step });
    if (index) relationships.push({ id: `${flowId}:next:${index}`, source: `${flowId}:${index}`, target: id, kind: "harness:next", label: "then", certainty: "proposed" });
    if ((part.step.type === "check" || part.step.verdict) && preset.retries && parts[0].step.type === "agent") relationships.push({ id: `${flowId}:retry:${index + 1}`, source: id, target: `${flowId}:1`, kind: "harness:retry", label: "if it fails", certainty: "proposed" });
  });
  return { nodes, relationships, missing };
}
