// One command from a fresh copy to a working Revim: npm run setup [project folder]
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const windows = process.platform === "win32";
const fail = message => { console.error(`\nRevim setup stopped: ${message}`); process.exit(1); };
const step = message => console.log(`\n> ${message}`);
function run(command, args, cwd = root) {
  // Windows can start .cmd files only through its shell, which needs its own quoting.
  const shell = windows && /\.cmd$/i.test(command);
  const { status, error } = spawnSync(shell ? `"${command}"` : command, shell ? args.map(arg => `"${arg}"`) : args, { cwd, stdio: "inherit", shell });
  if (error || status) fail(error?.message ?? `"${command} ${args.join(" ")}" did not finish.`);
}

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 20 || (major === 20 && minor < 11)) fail(`Node.js 20.11 or newer is needed. This is ${process.versions.node}.`);
const npm = process.env.npm_execpath;
if (!npm) fail("start it with: npm run setup");

// npm changes to the repository folder, and INIT_CWD remembers where the command was typed.
const project = resolve(process.env.INIT_CWD ?? process.cwd(), process.argv[2] ?? ".");
if (!existsSync(project) || !statSync(project).isDirectory()) fail(`there is no folder at ${project}`);

function findEditor() {
  if (process.env.VSCODE_CLI) return process.env.VSCODE_CLI;
  const name = windows ? "code.cmd" : "code";
  const mac = "Applications/Visual Studio Code.app/Contents/Resources/app/bin/code";
  return [
    ...(process.env.PATH ?? "").split(delimiter).filter(Boolean).map(folder => join(folder, name)),
    ...(process.platform === "darwin" ? [join("/", mac), join(homedir(), mac)] : []),
    ...(windows ? [process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs"), process.env.ProgramFiles].filter(Boolean).map(folder => join(folder, "Microsoft VS Code", "bin", name)) : [])
  ].find(existsSync);
}
const editor = findEditor();
if (!editor || !existsSync(editor)) fail("VS Code was not found. Install it from https://code.visualstudio.com, or set VSCODE_CLI to the full path of its \"code\" command.");

if (!existsSync(join(root, "node_modules", ".package-lock.json"))) { step("Installing build tools"); run(process.execPath, [npm, "ci"]); }
step("Building Revim");
run(process.execPath, [npm, "run", "build"]);
step("Packaging");
const extension = join(root, "apps", "vscode-extension");
const packaged = join(extension, "out", "revim-vscode.vsix");
// Each setup gets a version of its own. With the same number, VS Code replaces the files under a Revim that is
// still running, and open maps go blank until the window is reloaded. With a new one, both copies stay whole.
const [release, feature] = JSON.parse(readFileSync(join(extension, "package.json"), "utf8")).version.split(".");
const version = `${release}.${feature}.${Math.floor(Date.now() / 1000)}`;
run(process.execPath, [join(root, "node_modules", "@vscode", "vsce", "vsce"), "package", version, "--no-git-tag-version", "--no-update-package-json", "--no-dependencies", "--no-yarn", "--out", packaged], extension);
step("Installing into VS Code");
run(editor, ["--install-extension", packaged, "--force"]);

const map = join(project, "architecture.revim");
if (existsSync(map)) step(`Keeping the map that is already in ${project}`);
else { step(`Drawing a map of ${project}`); run(process.execPath, [join(extension, "out", "revim.cjs"), "scan", project]); }
step("Opening it in VS Code");
run(editor, [project, map]);
console.log("\nRevim is ready. If an older Revim was already running, it keeps working and the new one starts the next time you open VS Code.");
