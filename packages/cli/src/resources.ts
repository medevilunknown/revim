// What this computer already offers. Looks at names only: no program is started, nothing is sent, no credential is read.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const TOOLS = {
  "Coding agents": { claude: "Claude Code", codex: "Codex", gemini: "Gemini CLI", copilot: "Copilot CLI", opencode: "OpenCode", aider: "Aider", cursor: "Cursor", code: "VS Code" },
  "Local models": { ollama: "Ollama", "llama-server": "llama.cpp", lms: "LM Studio", vllm: "vLLM", "mlx_lm.generate": "MLX LM" },
  Languages: { node: "Node.js", bun: "Bun", deno: "Deno", python3: "Python", go: "Go", rustc: "Rust", java: "Java", kotlinc: "Kotlin", dotnet: ".NET", ruby: "Ruby", php: "PHP", swift: "Swift" },
  "Containers and sandboxes": { docker: "Docker", podman: "Podman", colima: "Colima", orb: "OrbStack", wasmtime: "Wasmtime" },
  "Data and media": { psql: "PostgreSQL client", sqlite3: "SQLite", mysql: "MySQL client", "redis-cli": "Redis client", ffmpeg: "FFmpeg", mediamtx: "MediaMTX" },
  "Quality and security": { semgrep: "Semgrep", opengrep: "OpenGrep", trivy: "Trivy", gitleaks: "Gitleaks", "osv-scanner": "OSV-Scanner", syft: "Syft", ruff: "Ruff" },
  "Source and hosting": { git: "Git", gh: "GitHub CLI", supabase: "Supabase CLI", vercel: "Vercel CLI", wrangler: "Cloudflare Wrangler", terraform: "Terraform", aws: "AWS CLI", gcloud: "Google Cloud CLI", az: "Azure CLI" }
} as const;

export interface Inventory {
  computer: { system: string; processor: string; cores: number; memoryGB: number; freeDiskGB?: number };
  tools: Record<string, string[]>;
  localModels: string[];
  notes: string[];
}

export function onPath(): (name: string) => boolean {
  const folders = (process.env.PATH ?? "").split(path.delimiter).filter(folder => path.isAbsolute(folder));
  const endings = process.platform === "win32" ? [".exe", ".cmd", ".bat", ".ps1"] : [""];
  return name => folders.some(folder => endings.some(ending => {
    try { const file = path.join(folder, name + ending); if (!fs.statSync(file).isFile()) return false; fs.accessSync(file, fs.constants.X_OK); return true; } catch { return false; }
  }));
}
/** Ollama keeps one folder level per registry, owner, model and tag. Only those names are read. */
function ollamaModels(): string[] {
  const root = path.join(process.env.OLLAMA_MODELS ?? path.join(os.homedir(), ".ollama", "models"), "manifests");
  const list = (folder: string) => { try { return fs.readdirSync(folder, { withFileTypes: true }).filter(entry => !entry.name.startsWith(".")); } catch { return []; } };
  return list(root).flatMap(registry => list(path.join(root, registry.name)).flatMap(owner => list(path.join(root, registry.name, owner.name)).flatMap(model =>
    list(path.join(root, registry.name, owner.name, model.name)).map(tag => `${owner.name === "library" ? "" : `${owner.name}/`}${model.name}:${tag.name}`)))).slice(0, 100);
}

export function inventory(folder: string): Inventory {
  const has = onPath();
  let freeDiskGB: number | undefined;
  try { const disk = fs.statfsSync(folder); freeDiskGB = Math.round(disk.bavail * disk.bsize / 1e9); } catch { /* Not every file system reports it. */ }
  const system = { darwin: "macOS", win32: "Windows", linux: "Linux" }[process.platform as string] ?? process.platform;
  return {
    computer: { system: `${system} (${os.arch()})`, processor: os.cpus()[0]?.model.trim() ?? "Unknown", cores: os.cpus().length, memoryGB: Math.round(os.totalmem() / 2 ** 30), ...(freeDiskGB === undefined ? {} : { freeDiskGB }) },
    tools: Object.fromEntries(Object.entries(TOOLS).map(([group, names]) => [group, Object.entries(names).filter(([command]) => has(command)).map(([, label]) => label)]).filter(([, found]) => found.length)),
    localModels: ollamaModels(),
    notes: [
      "Found by name on this computer. Versions, sign-ins, subscriptions and remaining usage were not checked.",
      "Not listed does not mean not installed: apps without a command, and tools outside PATH, are not seen.",
      "Graphics hardware is not detected."
    ]
  };
}

export function describeInventory({ computer, tools, localModels, notes }: Inventory): string {
  return [
    "# What this computer offers", "",
    `- System: ${computer.system}`, `- Processor: ${computer.processor}, ${computer.cores} cores`, `- Memory: ${computer.memoryGB} GB`,
    ...(computer.freeDiskGB === undefined ? [] : [`- Free disk space: ${computer.freeDiskGB} GB`]), "",
    ...Object.entries(tools).flatMap(([group, names]) => [`## ${group}`, "", ...names.map(name => `- ${name}`), ""]),
    ...(localModels.length ? ["## Models stored by Ollama", "", ...localModels.map(name => `- ${name}`), ""] : []),
    ...notes.map(note => `${note}`)
  ].join("\n");
}
