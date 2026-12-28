// Runs a check in a Docker container that cannot reach the network, this computer's files or its settings. An agent can go into one too, with a way out to the hosts a person named.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { isKnownScan, type RevimStep } from "@revim/core";

/** What a check may use. These are part of what a person approves. */
export const LIMITS = { memoryMb: 2048, cpus: 2, processes: 512, temporaryMb: 512, diskMb: 4096 } as const;
export interface Sandbox { image: string; /** The exact image that was looked up, so that a new one under the same name is not used unseen. */ imageId: string; engine: string; install: boolean; agents?: AgentSandbox }
/** How agents run inside. Every part of it is approved. */
export interface AgentSandbox { image: string; imageId: string; /** The image of the gate, the only container with a way out. */ gateId: string; /** Hosts it may talk to, over HTTPS. */ reach: string[]; /** Names of the variables it gets, usually one key. Never their values. */ pass: string[] }

/** What the Docker program itself needs. None of it is passed on to the container. */
export const ENGINE_ENV = ["DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_CONFIG"];
const docker = (args: string[]) => execFileSync("docker", args, { encoding: "utf8", timeout: 20_000, stdio: ["ignore", "pipe", "pipe"], windowsHide: true }).trim();
/** The checks that run project code. The scans Revim itself suggests only read files, so they run as before, and the approval says so. */
export const belongsInside = (step: RevimStep): boolean => step.type === "check" && !isKnownScan(step);
const NODE_PROGRAMS = new Set(["node", "npm", "npx"]);

/** The image to use when nobody named one. Only Node projects have an obvious choice: the version that is used here. */
export function defaultImage(programs: string[]): string {
  const other = programs.find(program => !NODE_PROGRAMS.has(program));
  if (other) throw new Error(`Name a Docker image that contains ${other}: --image <name>`);
  return `node:${process.versions.node.split(".")[0]}-bookworm-slim`;
}

const imageIdOf = (image: string): string => {
  if (!/^[a-z0-9][\w.:/@-]{0,250}$/i.test(image)) throw new Error(`Not an image name: ${image}`);
  try { return docker(["image", "inspect", "--format", "{{.Id}}", image]); }
  catch { throw new Error(`The image ${image} is not on this computer. Get it with: docker pull ${image}`); }
};
/** Where each agent's own service lives, from its maker's documentation. */
const SERVICES: Record<string, string> = { claude: "api.anthropic.com", codex: "api.openai.com", gemini: "generativelanguage.googleapis.com" };
/** Checks what a person allows an agent, before Docker is asked anything. */
export function agentAccess(programs: string[], reach: string | undefined, pass: string | undefined): Pick<AgentSandbox, "reach" | "pass"> {
  const list = (text: string) => [...new Set(text.split(",").map(item => item.trim()).filter(Boolean))];
  const hosts = reach === undefined ? [...new Set(programs.flatMap(program => SERVICES[path.basename(program)] ?? []))] : list(reach).map(host => host.toLowerCase());
  if (!hosts.length) throw new Error("Say which host the agent's service has: --reach api.example.com");
  const wrong = hosts.find(host => host.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host));
  if (wrong) throw new Error(`"${wrong}" is not a full host name, such as api.example.com. An address, a port or a wildcard is not possible`);
  const names = list(pass ?? ""), odd = names.find(name => !/^[A-Za-z_]\w{0,99}$/.test(name));
  if (odd) throw new Error("--pass takes the name of a variable, such as ANTHROPIC_API_KEY, never its value");
  const unset = names.find(name => !process.env[name]);
  if (unset) throw new Error(`${unset} is not set here, so the agent could not sign in`);
  return { reach: hosts, pass: names };
}
/** Adds what agents need to a sandbox that was found. */
export function withAgents(sandbox: Sandbox, image: string, access: Pick<AgentSandbox, "reach" | "pass">): Sandbox {
  // Older versions leave this computer reachable from a network that has no other way out.
  const version = Number(/(\d+)\./.exec(sandbox.engine)?.[1]);
  if (!(version >= 28)) throw new Error(`Isolating an agent needs Docker 28 or newer. This is ${sandbox.engine}. Nothing ran`);
  return { ...sandbox, agents: { image, imageId: imageIdOf(image), gateId: imageIdOf(defaultImage([])), ...access } };
}

/** Finds Docker and the image. Without them nothing may run, because it could not be isolated. Nothing is downloaded. */
export function findSandbox(image: string, install: boolean): Sandbox {
  if (!/^[a-z0-9][\w.:/@-]{0,250}$/i.test(image)) throw new Error(`Not an image name: ${image}`);
  let endpoint: string, engine: string;
  try { endpoint = process.env.DOCKER_HOST || docker(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]); }
  catch (error) { throw new Error((error as NodeJS.ErrnoException).code === "ENOENT" ? "A sandbox needs Docker, which was not found on this computer. Nothing ran" : "Docker did not answer, so nothing can be isolated. Nothing ran"); }
  if (!/^(?:unix|npipe):\/\//.test(endpoint)) throw new Error("Docker is set to run on another computer, so your code would leave this one. Nothing ran");
  try { engine = docker(["version", "--format", "{{.Server.Os}} {{.Server.Version}}"]); }
  catch { throw new Error("Docker is installed but not running. Start it and try again. Nothing ran"); }
  if (!engine.startsWith("linux ")) throw new Error("Docker is set to Windows containers. The sandbox needs Linux containers. Nothing ran");
  return { image, imageId: imageIdOf(image), engine: `Docker ${engine.slice(6)}`, install };
}

/** Everything Docker is told. No host folder except `folder`, and no variable of this computer. */
export function containerArgs({ imageId }: Pick<Sandbox, "imageId">, name: string, folder: string, command: string[], network = "none", more: string[] = []): string[] {
  if (/[,"\n]/.test(folder)) throw new Error("The temporary folder has a comma or quote in its name, which Docker cannot use");
  // On Linux the files keep their real owner. Elsewhere Docker translates, and 1000 is the ordinary user most images know by name.
  const user = process.platform === "linux" && process.getuid ? `${process.getuid()}:${process.getgid!()}` : "1000:1000";
  return ["run", "--rm", "--init", "--name", name, "--pull", "never", "--log-driver", "none",
    "--network", network, "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", user,
    "--memory", `${LIMITS.memoryMb}m`, "--memory-swap", `${LIMITS.memoryMb}m`, "--cpus", String(LIMITS.cpus), "--pids-limit", String(LIMITS.processes),
    "--tmpfs", `/tmp:rw,exec,nosuid,nodev,size=${LIMITS.temporaryMb}m`, "--mount", `type=bind,source=${folder},target=/work`, "--workdir", "/work",
    "--env", "HOME=/tmp", "--env", "CI=1", "--env", "npm_config_cache=/tmp/.npm", "--env", "npm_config_update_notifier=false", ...more,
    "--entrypoint", command[0], imageId, ...command.slice(1)];
}
/** Ends a container that did not end by itself. Stopping the Docker program alone would leave it running. */
export function endContainer(name: string): void { try { docker(["rm", "--force", name]); } catch { /* It already ended. */ } }

const PORT = 3128;
/** The gate. It opens a connection to an allowed host on port 443 and nothing else. Addresses inside a private network are refused, also when a public name leads to one. */
const GATE = `
const net = require("net"), http = require("http"), dns = require("dns").promises, allowed = new Set(process.argv.slice(1));
const inside = new net.BlockList(); for (const [at, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16], ["224.0.0.0", 3]]) inside.addSubnet(at, bits);
const server = http.createServer((_, answer) => { answer.writeHead(403); answer.end(); });
server.on("connect", async (request, client, head) => {
  client.on("error", () => {});
  const refuse = (code, why) => { console.log(why + " " + JSON.stringify(String(request.url).slice(0, 200))); client.end("HTTP/1.1 " + code + " Refused\\r\\n\\r\\n"); };
  const [, host, port] = /^([^:]+):(\\d+)$/.exec(request.url) || [];
  if (!host || port !== "443" || !allowed.has(host.toLowerCase())) return refuse(403, "REFUSED");
  let address; try { address = (await dns.lookup(host, { family: 4 })).address; } catch { return refuse(502, "UNKNOWN"); }
  if (inside.check(address)) return refuse(403, "REFUSED");
  const out = net.connect(443, address, () => { client.write("HTTP/1.1 200 OK\\r\\n\\r\\n"); out.write(head); out.pipe(client); client.pipe(out); });
  out.on("error", () => client.destroy()); client.on("close", () => out.destroy()); out.on("close", () => client.destroy());
});
server.listen(${PORT}, "0.0.0.0", () => console.log("READY"));`;

export interface Gate { network: string; env: string[]; /** What it turned away so far. */ refused: () => string[]; close: () => void }
/** Makes a network without a way out, and a gate on it. The caller closes it. */
export async function openGate(agents: AgentSandbox, name: string): Promise<Gate> {
  const inner = `${name}-in`, outer = `${name}-out`, gate = `${name}-gate`, refused = new Set<string>();
  let child: ChildProcess | undefined;
  const close = () => { endContainer(gate); child?.kill(); for (const network of [inner, outer]) try { docker(["network", "rm", network]); } catch { /* It was not made, or is gone. */ } };
  try {
    // "isolated" also takes this computer off the network. Without it, its own services would be in reach.
    docker(["network", "create", "--internal", "--opt", "com.docker.network.bridge.gateway_mode_ipv4=isolated", inner]);
    docker(["network", "create", outer]);
    child = spawn("docker", ["run", "--rm", "--init", "--name", gate, "--pull", "never", "--log-driver", "none", "--network", outer, "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", "1000:1000",
      "--memory", "256m", "--memory-swap", "256m", "--pids-limit", "64", "--entrypoint", "node", agents.gateId, "-e", GATE, ...agents.reach], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    let rest = "";
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("The gate of the sandbox did not start. Nothing ran")), 30_000);
      child!.on("error", reject); child!.on("exit", () => { clearTimeout(timer); reject(new Error("The gate of the sandbox ended early. Nothing ran")); });
      child!.stdout!.on("data", (chunk: Buffer) => {
        const lines = (rest + chunk.toString()).split("\n"); rest = lines.pop()!.slice(-1000);
        for (const line of lines) if (line === "READY") { clearTimeout(timer); resolve(); } else if (line.startsWith("REFUSED ") && refused.size < 50) try { refused.add(JSON.parse(line.slice(8)) as string); } catch { /* Not a line of the gate. */ }
      });
    });
    docker(["network", "connect", "--alias", "gate", inner, gate]);
  } catch (error) { close(); throw error; }
  const proxy = `http://gate:${PORT}`;
  return {
    network: inner, refused: () => [...refused], close,
    // The resolver of the container has nobody to ask, so names cannot carry data out either.
    env: ["--dns", "192.0.2.1", ...["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"].flatMap(key => ["--env", `${key}=${proxy}`]), "--env", "NODE_USE_ENV_PROXY=1", "--env", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1",
      // The copy belongs to another user inside, which Git would refuse.
      "--env", "GIT_CONFIG_COUNT=1", "--env", "GIT_CONFIG_KEY_0=safe.directory", "--env", "GIT_CONFIG_VALUE_0=*", ...agents.pass.flatMap(key => ["--env", key])]
  };
}

/** Names that Git, on any system, could take for its own folder. */
const isGit = (name: string) => /^(?:\.git|git~\d+)[. ]*$/i.test(name.normalize("NFKC").replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "").split(":")[0]!);
const MOST_FILES = 200_000;
/** Puts what an agent left in its copy into the working copy: plain files, folders and links as links. Whatever contains one of the secrets is refused as a whole. */
export function takeWork(from: string, to: string, secrets: Array<{ name: string; value: string }>): void {
  const files: Array<{ relative: string; kind: "file" | "folder" | "link" }> = [];
  const marks = secrets.filter(item => item.value.length >= 8).flatMap(({ name, value }) => [value, Buffer.from(value).toString("base64").replace(/=+$/, ""), Buffer.from(value).toString("hex")].map(text => ({ name, bytes: Buffer.from(text) })));
  const refuse = (content: Buffer) => { const mark = marks.find(item => content.includes(item.bytes)); if (mark) throw new Error(`The result contains the value of ${mark.name}, so nothing was taken over`); };
  const walk = (folder: string) => {
    for (const entry of fs.readdirSync(path.join(from, folder), { withFileTypes: true })) {
      const relative = folder ? path.join(folder, entry.name) : entry.name;
      if (isGit(entry.name)) continue;
      if (files.length >= MOST_FILES) throw new Error(`The result has more than ${MOST_FILES} files, so nothing was taken over`);
      refuse(Buffer.from(entry.name));
      if (entry.isSymbolicLink()) { refuse(Buffer.from(fs.readlinkSync(path.join(from, relative)))); files.push({ relative, kind: "link" }); }
      else if (entry.isDirectory()) { files.push({ relative, kind: "folder" }); walk(relative); }
      else if (entry.isFile()) { if (marks.length) scan(path.join(from, relative), refuse); files.push({ relative, kind: "file" }); }
    }
  };
  walk("");
  for (const name of fs.readdirSync(to)) if (name !== ".git") fs.rmSync(path.join(to, name), { recursive: true, force: true });
  for (const { relative, kind } of files) {
    const source = path.join(from, relative), target = path.join(to, relative);
    if (kind === "folder") fs.mkdirSync(target);
    else if (kind === "link") fs.symlinkSync(fs.readlinkSync(source), target);
    else { fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL); fs.chmodSync(target, fs.lstatSync(source).mode & 0o100 ? 0o755 : 0o644); }
  }
}
/** Reads a file in pieces that overlap, so that a large one needs little memory and nothing hides between two pieces. */
function scan(file: string, look: (content: Buffer) => void): void {
  const handle = fs.openSync(file, "r"), overlap = 8192, block = Buffer.alloc((4 << 20) + overlap);
  try { for (let kept = 0; ;) { const got = fs.readSync(handle, block, kept, block.length - kept, null); if (!got) return; const end = kept + got; look(block.subarray(0, end)); kept = Math.min(overlap, end); block.copy(block, 0, end - kept, end); } } finally { fs.closeSync(handle); }
}

/** Watches the disk while a container runs, because Docker does not limit a folder of this computer. */
export function watchDisk(folder: string, full: (reason: string) => void): () => void {
  const free = () => { const { bavail, bsize } = fs.statfsSync(folder); return bavail * bsize / 1024 ** 2; }, before = free();
  const timer = setInterval(() => { if (before - free() > LIMITS.diskMb) { clearInterval(timer); full(`This computer lost more than ${LIMITS.diskMb / 1024} GB of free disk space while it ran, so it was ended`); } }, 500);
  return () => clearInterval(timer);
}

/** Copies the project for a check. Without `.git`, a check cannot change what Git on this computer does next. Links are copied as links, never followed. */
export function copyProject(from: string, to: string): void {
  const git = path.join(from, ".git");
  fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true, filter: source => source !== git });
}

export const INSTALL = ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"];
const isPlain = (root: string, relative: string, kind: "isFile" | "isDirectory"): boolean => {
  const parts = relative.split("/").filter(Boolean);
  // Every step of the way is looked at, because a link in the middle could lead out of the folder.
  return parts.every((_, index) => { const found = fs.lstatSync(path.join(root, ...parts.slice(0, index + 1)), { throwIfNoEntry: false }); return found !== undefined && (index === parts.length - 1 ? found[kind]() : found.isDirectory()); });
};
/** Copies only the files that name packages, so that the one step with a network has no code to give away. Returns their folders. */
export function copyPackageFiles(from: string, to: string, files: string[]): string[] {
  if (!isPlain(from, "package-lock.json", "isFile")) throw new Error("--install needs a package-lock.json in the project's main folder. Other package managers are not supported yet");
  const wanted = files.filter(file => /(?:^|\/)package\.json$/.test(file) && !/(?:^|\/)node_modules\//.test(file) && isPlain(from, file, "isFile"));
  for (const file of [...wanted, "package-lock.json"]) { fs.mkdirSync(path.dirname(path.join(to, file)), { recursive: true }); fs.copyFileSync(path.join(from, file), path.join(to, file)); }
  return wanted.map(file => path.posix.dirname(file));
}
/** Moves what was installed next to the code. */
export function takePackages(from: string, to: string, folders: string[]): void {
  for (const folder of folders) {
    const modules = path.posix.join(folder, "node_modules"), target = path.join(to, modules);
    if (!isPlain(from, modules, "isDirectory") || fs.lstatSync(target, { throwIfNoEntry: false }) || folder !== "." && !isPlain(to, folder, "isDirectory")) continue;
    fs.renameSync(path.join(from, modules), target);
  }
}
