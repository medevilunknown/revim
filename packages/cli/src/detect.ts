// Finds the tools around a project by name. Starts no program, and reads no setting or value beyond the names it reports.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { IGNORED_DIRECTORIES } from "@revim/analyzer";
import { validateTool, type ToolJob, type ToolManifest, type ToolSightings } from "@revim/core";
import registry from "../../../registry/index.json" with { type: "json" };
import { onPath } from "./resources.js";

const MAX_BYTES = 2 * 1024 * 1024;
const JOBS: Array<[RegExp, ToolJob]> = [[/^test(?::(?:unit|all|ci))?$/, "run-tests"], [/^build$/, "build"], [/^(?:type-?check|check[:-]types|types|tsc)$/, "types"], [/^lint$/, "lint"], [/^(?:format|fmt)$/, "format"]];
/** A project can add its own manifests here. They get the same checks as those that ship with Revim. */
export const PROJECT_TOOLS = "revim-tools";

/** Only the descriptions that come with Revim. */
export const toolRegistry = (): ToolManifest[] => [...registry.tools] as unknown as ToolManifest[];
export function loadTools(root: string): { tools: ToolManifest[]; problems: string[] } {
  const tools = toolRegistry(), problems: string[] = [];
  const names = list(root, PROJECT_TOOLS).filter(entry => entry.isFile() && entry.name.endsWith(".json")).slice(0, 200);
  for (const { name } of names) {
    const file = `${PROJECT_TOOLS}/${name}`;
    try {
      const value: unknown = JSON.parse(read(root, file) ?? "");
      const errors = validateTool(value);
      if (errors.length) problems.push(`${file}: ${errors.join("; ")}`);
      else if (tools.some(tool => tool.id === (value as ToolManifest).id)) problems.push(`${file}: the id ${(value as ToolManifest).id} is already taken`);
      else tools.push(value as ToolManifest);
    } catch { problems.push(`${file}: not readable as JSON`); }
  }
  return { tools, problems };
}

/** Links are not followed, so a project cannot make Revim read a file elsewhere. */
function real(root: string, relative: string): string | undefined {
  const file = path.join(root, relative);
  try { return fs.realpathSync(file) === file ? file : undefined; } catch { return undefined; }
}
function read(root: string, relative: string): string | undefined {
  const file = real(root, relative);
  try { return file && fs.statSync(file).size <= MAX_BYTES ? fs.readFileSync(file, "utf8") : undefined; } catch { return undefined; }
}
function list(root: string, relative: string): fs.Dirent[] {
  const folder = real(root, relative);
  try { return folder ? fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)) : []; } catch { return []; }
}
const keys = (value: unknown): string[] => value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : [];
const json = (text: string | undefined): Record<string, unknown> => { try { const value: unknown = JSON.parse(text ?? ""); return value && typeof value === "object" ? value as Record<string, unknown> : {}; } catch { return {}; } };

function manifests(root: string): string[] {
  const found: string[] = [];
  const visit = (relative: string, depth: number) => {
    for (const entry of list(root, relative)) {
      if (found.length >= 200) return;
      const file = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) { if (depth < 4 && !entry.name.startsWith(".") && !IGNORED_DIRECTORIES.includes(entry.name)) visit(file, depth + 1); }
      else if (entry.isFile() && /^(?:package\.json|pyproject\.toml|requirements[\w.-]*\.txt)$/.test(entry.name)) found.push(file);
    }
  };
  visit("", 0);
  return found;
}

export function detectTools(folder: string, tools: ToolManifest[]): ToolSightings {
  const root = fs.realpathSync(folder), has = onPath();
  const seen: ToolSightings = {
    platform: ({ darwin: "macos", linux: "linux", win32: "windows" } as const)[process.platform as "darwin"] ?? "other", memoryGB: Math.round(os.totalmem() / 2 ** 30),
    commands: [...new Set(tools.flatMap(tool => tool.detect.commands ?? []))].filter(has), packages: [], files: [], mcp: [], skills: [], scripts: [], workflows: [], hooks: []
  };
  const wanted = new Set([...tools.flatMap(tool => tool.detect.files ?? []), "CLAUDE.md", "AGENTS.md", "GEMINI.md", ".cursorrules", ".github/copilot-instructions.md", "Dockerfile", "docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"]);
  seen.files = [...wanted].filter(file => real(root, file)).concat(list(root, "").filter(entry => entry.isFile() && /^\.env(?:\.|$)|\.tf$/.test(entry.name)).map(entry => entry.name));
  for (const file of manifests(root)) {
    const text = read(root, file);
    if (!text) continue;
    if (file.endsWith("package.json")) {
      const value = json(text);
      for (const name of new Set(["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"].flatMap(key => keys(value[key])))) seen.packages.push({ name, file });
      for (const name of keys(value.scripts)) seen.scripts.push({ name, file, job: JOBS.find(([pattern]) => pattern.test(name))?.[1] });
    } else {
      const names = file.endsWith(".txt") ? text.split("\n").map(line => /^\s*([A-Za-z0-9][\w.-]*)/.exec(line)?.[1]) : [...text.matchAll(/["']([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?\s*(?:[<>=!~][^"']*)?["']/g)].map(match => match[1]);
      for (const name of new Set(names)) if (name) seen.packages.push({ name: name.toLowerCase().replace(/_/g, "-"), file });
    }
  }
  // Only the names of servers. Their commands, addresses and environment can hold secrets.
  for (const [file, key] of [[".mcp.json", "mcpServers"], [".cursor/mcp.json", "mcpServers"], [".vscode/mcp.json", "servers"], [".gemini/settings.json", "mcpServers"]] as const) for (const name of keys(json(read(root, file))[key])) seen.mcp.push({ name, file });
  for (const match of (read(root, ".codex/config.toml") ?? "").matchAll(/^\s*\[mcp_servers\.(?:"([^"\]]+)"|([\w-]+))\]/gm)) seen.mcp.push({ name: match[1] ?? match[2], file: ".codex/config.toml" });
  for (const home of [".claude/skills", ".agents/skills", ".codex/skills", ".gemini/skills"]) for (const entry of list(root, home)) if (entry.isDirectory() && real(root, `${home}/${entry.name}/SKILL.md`)) seen.skills.push({ name: entry.name, file: `${home}/${entry.name}/SKILL.md` });
  for (const name of keys(json(read(root, ".claude/settings.json")).hooks)) seen.hooks.push({ name, file: ".claude/settings.json" });
  for (const entry of list(root, ".github/workflows")) if (entry.isFile() && /\.ya?ml$/.test(entry.name)) {
    const file = `.github/workflows/${entry.name}`;
    seen.workflows.push({ name: /^name:\s*["']?([^"'\n#]{1,80})/m.exec(read(root, file) ?? "")?.[1].trim() || entry.name, file });
  }
  const plain = (name: string) => name.length <= 120 && !/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(name);
  for (const key of ["mcp", "skills", "scripts", "workflows", "hooks", "packages"] as const) (seen as unknown as Record<string, Array<{ name: string }>>)[key] = seen[key].filter(item => plain(item.name)).slice(0, 5000);
  return seen;
}
