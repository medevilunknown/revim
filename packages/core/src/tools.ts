// Describes tools around a project (agents, models, scanners, design systems) in one form, without running any of them.
import type { RevimDocument, RevimEvidence, RevimNode, RevimRelationship } from "./index.js";

export const TOOL_KINDS = {
  agent: "Coding agents", "model-runtime": "Local models", instructions: "Instructions and skills", "mcp-server": "Tools for agents", scanner: "Security",
  quality: "Quality", library: "Libraries", service: "Services", "design-system": "Interface parts", cli: "Command line", script: "Project scripts", hook: "Hooks", workflow: "Automation"
} as const;
export type ToolKind = keyof typeof TOOL_KINDS;
export const TOOL_INTERFACES = ["cli", "mcp", "sdk", "http", "process", "instructions", "hook", "script"] as const;
export const TOOL_PERMISSIONS = {
  "read-source": "Reads source files", "write-source": "Changes source files", execute: "Runs project code or configuration", network: "Uses the network",
  credentials: "Holds keys or tokens", "send-source": "Sends source code to a provider"
} as const;
export type ToolPermission = keyof typeof TOOL_PERMISSIONS;
/** What a tool is good for. Two tools that do the same thing are alternatives. */
export const TOOL_JOBS = {
  "write-code": "Write code", review: "Review changes", "keep-changes-small": "Keep changes small", "plan-from-spec": "Plan from a specification", "find-code": "Find code by meaning", "edit-code": "Change code by structure",
  "library-docs": "Look up library documentation", "parse-code": "Parse code", "run-local-models": "Run models on this computer", "route-models": "Switch between model providers", "static-scan": "Look for unsafe code", "dependency-scan": "Look for vulnerable packages",
  "config-scan": "Look for unsafe settings", "secret-scan": "Look for leaked keys", policy: "Decide what is allowed", "list-dependencies": "List what a product contains", "evaluate-agents": "Evaluate models and agents", lint: "Check code style and mistakes",
  format: "Format code", "find-unused": "Find unused code", "upgrade-dependencies": "Keep packages up to date", "enforce-structure": "Keep the structure as agreed", "test-the-tests": "Check that tests notice mistakes", "observe-running": "See what running programs do",
  "build-agents": "Build agents into a product", "interface-parts": "Build interfaces", animation: "Animate interfaces", "run-tests": "Run tests", build: "Build the product", types: "Check types", automate: "Run steps on a server"
} as const;
export type ToolJob = keyof typeof TOOL_JOBS;

export interface ToolManifest {
  manifest: "revim.tool/1";
  id: string;
  name: string;
  kind: ToolKind;
  interface: typeof TOOL_INTERFACES[number];
  does: ToolJob[];
  summary: string;
  homepage: string;
  repository?: string;
  /** SPDX identifier, or LicenseRef-Proprietary. */
  licence: string;
  /** Names that show the tool is present. Finding one never runs it. */
  detect: { commands?: string[]; packages?: string[]; files?: string[]; mcp?: string[]; skills?: string[] };
  permissions: ToolPermission[];
  cost: { kind: "free" | "usage" | "subscription" | "unknown"; note?: string };
  platforms?: Array<"macos" | "linux" | "windows">;
  needs?: Array<"memory" | "gpu" | "container">;
  /** Report format that `revim import` can read. */
  reports?: string;
  /** Harmless command that shows it works. Revim displays it and does not run it. */
  verify?: string[];
  deprecated?: string;
  limits: string[];
  /** When and where the facts above were looked up. */
  checked: { date: string; version?: string; released?: string; source: string };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const KEYS = ["manifest", "id", "name", "kind", "interface", "does", "summary", "homepage", "repository", "licence", "detect", "permissions", "cost", "platforms", "needs", "reports", "verify", "deprecated", "limits", "checked"];
/** Manifests come from strangers. Unknown fields are refused, so that nothing can claim to have an effect it does not have. */
export function validateTool(value: unknown): string[] {
  if (!isRecord(value)) return ["a manifest must be a JSON object"];
  const errors: string[] = [];
  const text = (key: string, limit: number, item: unknown = value[key]) => { if (typeof item !== "string" || !item.trim() || item.length > limit || /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(item)) errors.push(`${key} must be plain text of 1 to ${limit} characters`); };
  const all = (key: string, item: unknown, allowed?: readonly string[], limit = 40) => { if (!Array.isArray(item) || item.length > limit || item.some(entry => typeof entry !== "string" || !entry || entry.length > 200 || allowed && !allowed.includes(entry))) errors.push(`${key} must be a list${allowed ? ` with only ${allowed.join(", ")}` : " of short texts"}`); };
  const link = (key: string, item: unknown) => { let ok = false; try { const url = new URL(String(item)); ok = url.protocol === "https:" && !url.username && !url.password; } catch { /* Reported below. */ } if (!ok) errors.push(`${key} must be an https address`); };
  for (const key of Object.keys(value)) if (!KEYS.includes(key)) errors.push(`unknown field ${key}`);
  if (value.manifest !== "revim.tool/1") errors.push('manifest must be "revim.tool/1"');
  if (typeof value.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,60}$/.test(value.id)) errors.push("id may use only lowercase letters, digits and dashes");
  text("name", 60); text("summary", 200); text("licence", 60);
  if (!Object.hasOwn(TOOL_KINDS, String(value.kind))) errors.push(`kind must be one of ${Object.keys(TOOL_KINDS).join(", ")}`);
  if (!(TOOL_INTERFACES as readonly string[]).includes(String(value.interface))) errors.push(`interface must be one of ${TOOL_INTERFACES.join(", ")}`);
  if (value.kind === "instructions" && value.interface !== "instructions") errors.push("instructions are text for an agent, so their interface is instructions");
  all("does", value.does, Object.keys(TOOL_JOBS)); all("permissions", value.permissions, Object.keys(TOOL_PERMISSIONS)); all("limits", value.limits);
  if (Array.isArray(value.does) && !value.does.length) errors.push("does must name at least one job");
  link("homepage", value.homepage); if (value.repository !== undefined) link("repository", value.repository);
  if (!isRecord(value.detect) || Object.entries(value.detect).some(([key]) => !["commands", "packages", "files", "mcp", "skills"].includes(key))) errors.push("detect may name commands, packages, files, mcp and skills");
  else {
    for (const [key, item] of Object.entries(value.detect)) all(`detect.${key}`, item);
    if ([value.detect.commands].flat().some(item => item !== undefined && !/^[\w.+-]+$/.test(String(item)))) errors.push("detect.commands must be plain command names");
    if ([value.detect.files].flat().some(item => item !== undefined && (/^[\\/~]|^[a-z]:/i.test(String(item)) || String(item).split(/[\\/]/).includes("..")))) errors.push("detect.files must stay inside the project");
  }
  if (!isRecord(value.cost) || !["free", "usage", "subscription", "unknown"].includes(String(value.cost.kind)) || value.cost.note !== undefined && typeof value.cost.note !== "string") errors.push("cost needs a kind: free, usage, subscription or unknown");
  if (value.platforms !== undefined) all("platforms", value.platforms, ["macos", "linux", "windows"]);
  if (value.needs !== undefined) all("needs", value.needs, ["memory", "gpu", "container"]);
  if (value.verify !== undefined) all("verify", value.verify);
  for (const key of ["reports", "deprecated"]) if (value[key] !== undefined) text(key, 200);
  if (!isRecord(value.checked) || !/^\d{4}-\d\d-\d\d$/.test(String(value.checked.date))) errors.push("checked needs the date the facts were looked up");
  else { link("checked.source", value.checked.source); for (const key of ["version", "released"]) if (value.checked[key] !== undefined) text(`checked.${key}`, 60, value.checked[key]); }
  return errors;
}

/** Names found on this computer and in this project. Versions, settings and secrets are not looked at. */
export interface ToolSightings {
  platform: "macos" | "linux" | "windows" | "other";
  memoryGB?: number;
  commands: string[];
  packages: Array<{ name: string; file: string }>;
  files: string[];
  mcp: Array<{ name: string; file: string }>;
  skills: Array<{ name: string; file: string }>;
  /** Named commands the project defines for itself, such as package.json scripts. */
  scripts: Array<{ name: string; file: string; job?: ToolJob }>;
  workflows: Array<{ name: string; file: string }>;
  /** Moments at which an agent runs something by itself, by name. */
  hooks: Array<{ name: string; file: string }>;
}
export type ToolState = "in-project" | "installed" | "available" | "incompatible" | "deprecated";
export const TOOL_STATES: Record<ToolState, { label: string; detail: string }> = {
  "in-project": { label: "In this project", detail: "The project names it in its files. Revim did not check that it works." },
  installed: { label: "On this computer", detail: "Its command was found by name. Revim did not run it." },
  available: { label: "Not found", detail: "Neither the project nor this computer shows it. It may still be installed in a way Revim cannot see." },
  incompatible: { label: "Does not fit", detail: "This computer lacks something it needs." },
  deprecated: { label: "Retired", detail: "Its makers no longer recommend it." }
};
export interface ToolStatus { tool: ToolManifest; state: ToolState; reason: string; files: string[]; /** Days since the facts in the manifest were looked up. */ age: number }

export function toolStatuses(tools: ToolManifest[], seen: ToolSightings, now = new Date()): ToolStatus[] {
  const order: ToolState[] = ["in-project", "installed", "available", "incompatible", "deprecated"];
  return tools.map((tool): ToolStatus => {
    const { detect } = tool, age = Math.max(0, Math.floor((now.getTime() - Date.parse(tool.checked.date)) / 86_400_000));
    const match = <T extends { name: string }>(list: T[], names: string[] | undefined) => list.filter(item => names?.includes(item.name));
    const inProject = [...match(seen.packages, detect.packages), ...match(seen.mcp, detect.mcp), ...match(seen.skills, detect.skills)];
    const files = [...new Set([...inProject.map(item => item.file), ...seen.files.filter(file => detect.files?.includes(file))])];
    const command = detect.commands?.find(name => seen.commands.includes(name));
    if (tool.deprecated) return { tool, state: "deprecated", reason: tool.deprecated, files, age };
    if (files.length) return { tool, state: "in-project", reason: `Named in ${files.slice(0, 3).join(", ")}`, files, age };
    if (command) return { tool, state: "installed", reason: `The command ${command} exists on this computer`, files, age };
    if (tool.platforms && seen.platform !== "other" && !tool.platforms.includes(seen.platform)) return { tool, state: "incompatible", reason: `Made for ${tool.platforms.join(" and ")}`, files, age };
    if (tool.needs?.includes("memory") && seen.memoryGB !== undefined && seen.memoryGB < 8) return { tool, state: "incompatible", reason: `This computer has ${seen.memoryGB} GB of memory, which is little for a model`, files, age };
    return { tool, state: "available", reason: TOOL_STATES.available.detail, files, age };
  }).sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || a.tool.name.localeCompare(b.tool.name));
}

export interface ToolAdvice { action: "keep" | "use" | "consider" | "overlap" | "remove"; job?: ToolJob; toolIds: string[]; text: string; why: string }
const NEEDS: Array<{ job: ToolJob; when: (document: RevimDocument, seen: ToolSightings) => string | undefined }> = [
  { job: "secret-scan", when: (_document, seen) => seen.files.some(file => /^\.env(?:\.|$)/.test(file)) ? "The project keeps settings in .env files" : undefined },
  { job: "dependency-scan", when: document => { const count = document.nodes.filter(node => node.kind === "external" && !node.id.includes("node:")).length; return count >= 5 ? `The project relies on ${count} outside packages` : undefined; } },
  { job: "static-scan", when: document => document.nodes.some(node => node.tags?.some(tag => tag.startsWith("route:"))) ? "The project answers web requests" : undefined },
  { job: "config-scan", when: (_document, seen) => seen.files.some(file => /^(?:Dockerfile|docker-compose\.ya?ml|compose\.ya?ml)$|\.tf$/.test(file)) ? "The project describes its own infrastructure" : undefined }
];
/** Reasons come only from the map and from names that were found. What a person already has goes first, and "nothing" is a normal answer. */
export function adviseTools(document: RevimDocument, statuses: ToolStatus[], seen: ToolSightings): ToolAdvice[] {
  const advice: ToolAdvice[] = [];
  const has = (state: ToolStatus) => state.state === "in-project" || state.state === "installed";
  const doing = (job: ToolJob) => statuses.filter(item => item.tool.does.includes(job));
  for (const { job, when } of NEEDS) {
    const why = when(document, seen);
    if (!why) continue;
    const used = doing(job).filter(item => item.state === "in-project"), here = doing(job).filter(item => item.state === "installed");
    if (used.length) advice.push({ action: "keep", job, toolIds: used.map(item => item.tool.id), text: `Keep ${used.map(item => item.tool.name).join(" and ")}`, why: `${why}, and this already covers it.` });
    else if (here.length) advice.push({ action: "use", job, toolIds: here.map(item => item.tool.id), text: `Use ${here[0].tool.name}, which this computer already has`, why: `${why}, and nothing in the project covers this.` });
    else {
      const options = doing(job).filter(item => item.state === "available" && item.tool.cost.kind === "free").sort((a, b) => a.tool.permissions.length - b.tool.permissions.length || a.tool.name.localeCompare(b.tool.name)).slice(0, 3);
      if (options.length) advice.push({ action: "consider", job, toolIds: options.map(item => item.tool.id), text: `Consider ${options.map(item => item.tool.name).join(" or ")}`, why: `${why}. Those asking for the fewest permissions come first.` });
    }
  }
  for (const job of ["lint", "format", "library-docs", "plan-from-spec", "animation", "secret-scan", "static-scan"] as const) {
    const both = doing(job).filter(item => item.state === "in-project");
    if (both.length > 1) advice.push({ action: "overlap", job, toolIds: both.map(item => item.tool.id), text: `${both.map(item => item.tool.name).join(" and ")} do the same job`, why: `${TOOL_JOBS[job]}. Two can be right during a move from one to the other; otherwise removing one means less to maintain.` });
  }
  for (const item of statuses.filter(item => has(item) && item.state === "in-project" && item.tool.deprecated)) advice.push({ action: "remove", toolIds: [item.tool.id], text: `Plan to replace ${item.tool.name}`, why: item.tool.deprecated! });
  return advice;
}

/** Marks a map of the tools around a project, so that it is never refreshed from source files. */
export const ENGINEERING = "engineering";
const KIND_ORDER = Object.keys(TOOL_KINDS) as ToolKind[];
/** Draws what surrounds the project as an ordinary map. `computer` adds tools that only this computer shows. */
export function engineeringMap(projectName: string, statuses: ToolStatus[], seen: ToolSightings, options: { computer?: boolean } = {}): RevimDocument {
  const nodes: RevimNode[] = [], relationships: RevimRelationship[] = [], evidence = new Map<string, RevimEvidence>();
  const file = (path: string) => { const id = `setup-file:${path}`; evidence.set(id, { id, kind: "source", summary: `Named in ${path}`, source: { path } }); return id; };
  const used = new Map<ToolKind, number>();
  const add = (id: string, kind: ToolKind, title: string, summary: string, files: string[], extra: Partial<RevimNode> = {}) => {
    const group = `kit:${kind}`;
    if (!used.has(kind)) nodes.push({ id: group, kind: "feature", title: TOOL_KINDS[kind], summary: "", position: { x: 0, y: 0 }, verified: "unknown", tags: ["auto-generated", "tool-group"], presentation: undefined });
    const place = used.get(kind) ?? 0;
    used.set(kind, place + 1);
    const refs = files.map(file);
    nodes.push({
      id, kind: `tool:${kind}`, title, summary, parentId: group, position: { x: 60 + place % 3 * 320, y: 60 + Math.floor(place / 3) * 250 }, verified: "unknown", tags: ["auto-generated", "tool"],
      ...(files.length ? { sources: files.map(path => ({ path })) } : {}),
      claims: [{ plane: "detected", certainty: refs.length ? "confirmed" : "inferred", text: refs.length ? "The project names it. Revim did not run it or check that it works." : "Its command exists on the computer that drew this map. Revim did not run it.", evidenceRefs: refs }], ...extra
    });
  };
  for (const { tool, state, files } of statuses) if (state === "in-project" || options.computer && state === "installed") {
    add(`tool:${tool.id}`, tool.kind, tool.name, `${tool.summary}${tool.permissions.length ? ` ${tool.permissions.map(item => TOOL_PERMISSIONS[item]).join(". ")}.` : ""}`, files, { tags: ["auto-generated", "tool", ...tool.does.map(job => `does:${job}`), ...tool.permissions.map(item => `may:${item}`)] });
  }
  const known = new Set(statuses.flatMap(item => [...(item.tool.detect.mcp ?? []), ...(item.tool.detect.skills ?? [])]));
  for (const item of seen.mcp) if (!known.has(item.name) && !nodes.some(node => node.id === `mcp:${item.name}`)) add(`mcp:${item.name}`, "mcp-server", item.name, item.name === "revim" ? "Lets agents read and change this project's maps." : "Set up for an agent in this project. It is not in the registry, so what it may do is unknown.", [item.file]);
  for (const item of seen.skills) if (!known.has(item.name) && !nodes.some(node => node.id === `skill:${item.name}`)) add(`skill:${item.name}`, "instructions", item.name, "Text that an agent reads when it fits the work. It does not run by itself.", [item.file]);
  for (const path of seen.files.filter(item => /^(?:CLAUDE|AGENTS|GEMINI)\.md$|^\.cursorrules$|^\.github\/copilot-instructions\.md$/.test(item))) add(`instructions:${path}`, "instructions", path, "Standing instructions for agents that work here.", [path]);
  for (const item of seen.scripts.filter(entry => entry.job)) add(`script:${item.file}:${item.name}`, "script", item.name, `${TOOL_JOBS[item.job!]}. Defined by the project itself.`, [item.file], { tags: ["auto-generated", "tool", `does:${item.job}`, "may:execute"] });
  for (const item of seen.hooks) add(`hook:${item.file}:${item.name}`, "hook", item.name, "Runs by itself at this moment of an agent's work. Open the file to see what it runs.", [item.file], { tags: ["auto-generated", "tool", "may:execute"] });
  for (const item of seen.workflows) add(`workflow:${item.file}`, "workflow", item.name, "Runs on the Git host when its conditions are met. Whether it last passed is not known here.", [item.file], { tags: ["auto-generated", "tool", "does:automate"] });

  const agentFiles: Record<string, RegExp> = { "tool:claude-code": /^\.mcp\.json$|^\.claude\/|^CLAUDE\.md$|^AGENTS\.md$/, "tool:codex": /^\.codex\/|^AGENTS\.md$/, "tool:gemini-cli": /^\.gemini\/|^GEMINI\.md$|^AGENTS\.md$/ };
  for (const [agent, pattern] of Object.entries(agentFiles)) {
    if (!nodes.some(node => node.id === agent)) continue;
    for (const node of nodes.filter(item => item.kind === "tool:mcp-server" || item.kind === "tool:instructions")) {
      const path = node.sources?.find(source => pattern.test(source.path))?.path;
      if (path) relationships.push({ id: `setup:${agent}->${node.id}`, source: agent, target: node.id, kind: "uses", label: node.kind === "tool:instructions" ? "reads" : "can call", certainty: "inferred", evidenceRefs: [file(path)] });
    }
  }
  const groups = nodes.filter(node => node.tags?.includes("tool-group")).sort((a, b) => KIND_ORDER.indexOf(a.id.slice(4) as ToolKind) - KIND_ORDER.indexOf(b.id.slice(4) as ToolKind));
  groups.forEach((group, place) => {
    delete group.presentation;
    const names = nodes.filter(node => node.parentId === group.id).map(node => node.title);
    group.summary = `${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}.`;
    group.position = { x: 60 + place % 4 * 320, y: 60 + Math.floor(place / 4) * 270 };
  });
  return {
    schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0", project: { name: projectName, map: ENGINEERING, description: "What surrounds the code: agents, their tools and instructions, checks and automation. Found by name in project files; nothing was run." },
    nodes: [...groups, ...nodes.filter(node => !node.tags?.includes("tool-group"))], relationships, evidence: [...evidence.values()].sort((a, b) => a.id.localeCompare(b.id)), views: [], annotations: []
  };
}
