// Runs a check in a Docker container that cannot reach the network, this computer's files or its settings.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { isKnownScan, type RevimStep } from "@revim/core";

/** What a check may use. These are part of what a person approves. */
export const LIMITS = { memoryMb: 2048, cpus: 2, processes: 512, temporaryMb: 512 } as const;
export interface Sandbox { image: string; /** The exact image that was looked up, so that a new one under the same name is not used unseen. */ imageId: string; engine: string; install: boolean }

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
  let imageId: string;
  try { imageId = docker(["image", "inspect", "--format", "{{.Id}}", image]); }
  catch { throw new Error(`The image ${image} is not on this computer. Get it with: docker pull ${image}`); }
  return { image, imageId, engine: `Docker ${engine.slice(6)}`, install };
}

/** Everything Docker is told. No host folder except `folder`, and no variable of this computer. */
export function containerArgs({ imageId }: Pick<Sandbox, "imageId">, name: string, folder: string, command: string[], network: "none" | "bridge" = "none"): string[] {
  if (/[,"\n]/.test(folder)) throw new Error("The temporary folder has a comma or quote in its name, which Docker cannot use");
  // On Linux the files keep their real owner. Elsewhere Docker translates, and 1000 is the ordinary user most images know by name.
  const user = process.platform === "linux" && process.getuid ? `${process.getuid()}:${process.getgid!()}` : "1000:1000";
  return ["run", "--rm", "--init", "--name", name, "--pull", "never", "--log-driver", "none",
    "--network", network, "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", user,
    "--memory", `${LIMITS.memoryMb}m`, "--memory-swap", `${LIMITS.memoryMb}m`, "--cpus", String(LIMITS.cpus), "--pids-limit", String(LIMITS.processes),
    "--tmpfs", `/tmp:rw,exec,nosuid,nodev,size=${LIMITS.temporaryMb}m`, "--mount", `type=bind,source=${folder},target=/work`, "--workdir", "/work",
    "--env", "HOME=/tmp", "--env", "CI=1", "--env", "npm_config_cache=/tmp/.npm", "--env", "npm_config_update_notifier=false",
    "--entrypoint", command[0], imageId, ...command.slice(1)];
}
/** Ends a container that did not end by itself. Stopping the Docker program alone would leave it running. */
export function endContainer(name: string): void { try { docker(["rm", "--force", name]); } catch { /* It already ended. */ } }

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
