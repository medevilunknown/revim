// Runs a harness. Every program is started directly, without a shell, after a person has approved these exact commands.
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { redact, type Harness, type RevimStep } from "@revim/core";
import { SAFE, headCommit } from "./git.js";

export type StepState = "passed" | "failed" | "blocked" | "not-run";
export interface StepResult { nodeId: string; title: string; type: RevimStep["type"]; state: StepState; attempt: number; seconds: number; exitCode?: number; reason?: string; /** End of what it printed, with likely credentials removed. */ output?: string }
export interface RunRecord { id: string; flowId: string; title: string; objective: string; digest: string; startedAt: string; finishedAt: string; revision?: string; where: "copy" | "here"; state: "passed" | "failed" | "blocked"; steps: StepResult[]; patch?: string; /** The change as statements about the product. */ summary?: string }

const OUTPUT_LIMIT = 6000;
/** What a program needs to start and find its own sign-in. Everything else must be named by the step. */
const BASIC_ENV = ["PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "TERM", "TMPDIR", "TMP", "TEMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "SystemRoot", "ComSpec", "PATHEXT", "ProgramFiles", "ProgramData", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME"];

/** Identifies exactly what would run. If any command, limit or order changes, an earlier approval no longer fits. */
export function harnessDigest({ steps, retry }: Harness, objective: string, where: RunRecord["where"]): string {
  return createHash("sha256").update(JSON.stringify([where, objective, steps.map(node => [node.id, node.step, retry.get(node.id)])])).digest("hex").slice(0, 16);
}
const commandOf = (step: RevimStep, objective: string) => (step.run ?? []).map((part, index) => index ? part.replaceAll("{objective}", () => objective) : part);
export function describeRun(harness: Harness, objective: string, where: RunRecord["where"]): string {
  return [
    `${harness.flow.title}: ${objective || "(no request)"}`,
    where === "copy" ? "Runs in a separate Git copy of the last commit. Changes you have not committed are not in it." : "Runs in this folder, so it can change your files.",
    "This is not a sandbox: these programs can read your files, use the network and use your sign-ins.", "",
    ...harness.steps.flatMap((node, index) => {
      const step = node.step!;
      return [`${index + 1}. ${node.title}`, ...(step.type === "approval" ? ["   waits for your yes"] : [`   ${commandOf(step, objective).map(part => /^[\w./:=@-]+$/.test(part) ? part : JSON.stringify(part)).join(" ")}`]),
        ...(step.type === "approval" ? [] : [`   stops after ${step.timeoutMinutes ?? 15} minutes${harness.retry.has(node.id) ? `; on failure goes back to step ${harness.steps.findIndex(item => item.id === harness.retry.get(node.id)) + 1}, at most ${step.retries ?? 0} times` : ""}${step.env?.length ? `; also sees ${step.env.join(", ")}` : ""}`])];
    }), ...harness.problems.map(problem => `${problem.level === "error" ? "Problem" : "Note"}: ${problem.text}`)
  ].join("\n");
}

function start(command: string[], cwd: string, minutes: number, env: string[], echo: (text: string) => void): Promise<{ code: number | null; output: string; reason?: string }> {
  return new Promise(resolve => {
    const visible = Object.fromEntries([...BASIC_ENV, ...env].flatMap(name => process.env[name] === undefined ? [] : [[name, process.env[name]!]]));
    // Its own process group, so that a time limit also ends what the program started.
    const child = spawn(command[0], command.slice(1), { cwd, env: visible, shell: false, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32", windowsHide: true });
    let output = "", reason: string | undefined, settled = false;
    const kill = (signal: NodeJS.Signals) => { try { if (process.platform === "win32") child.kill(signal); else if (child.pid) process.kill(-child.pid, signal); } catch { /* It already ended. */ } };
    const timer = setTimeout(() => { reason = `Stopped after ${minutes} minutes`; kill("SIGTERM"); setTimeout(() => kill("SIGKILL"), 5000).unref(); }, minutes * 60_000);
    const interrupted = () => { reason = "Stopped by you"; kill("SIGTERM"); };
    process.once("SIGINT", interrupted);
    const take = (chunk: Buffer) => { const text = chunk.toString(); output = (output + text).slice(-OUTPUT_LIMIT * 4); echo(text); };
    child.stdout.on("data", take); child.stderr.on("data", take);
    const done = (code: number | null, problem?: string) => { if (settled) return; settled = true; clearTimeout(timer); process.off("SIGINT", interrupted); resolve({ code, output, ...(problem ?? reason ? { reason: problem ?? reason } : {}) }); };
    child.on("error", error => done(null, (error as NodeJS.ErrnoException).code === "ENOENT" ? `${command[0]} was not found on this computer` : error.message));
    child.on("close", code => done(code));
  });
}

const git = (cwd: string, args: string[]) => execFileSync("git", [...SAFE, ...args], { cwd, maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });

export interface RunOptions {
  root: string; harness: Harness; objective: string; where: RunRecord["where"]; approvedDigest: string;
  confirm: (question: string) => Promise<boolean | undefined>; echo: (text: string) => void;
  /** Called with the folder that holds the result, before a separate copy is deleted. */
  summarize?: (folder: string) => string;
}
export async function runHarness({ root, harness, objective, where, approvedDigest, confirm, echo, summarize }: RunOptions): Promise<RunRecord> {
  const errors = harness.problems.filter(problem => problem.level === "error");
  if (errors.length) throw new Error(`This harness cannot run yet:\n- ${errors.map(item => item.text).join("\n- ")}`);
  const digest = harnessDigest(harness, objective, where);
  if (digest !== approvedDigest) throw new Error("The commands are not the ones that were approved. Look at them again");
  if (objective.startsWith("-")) throw new Error("A request cannot start with a dash, because a program could read it as an option");
  if (!objective.trim() && harness.steps.some(node => node.step!.run?.some(part => part.includes("{objective}")))) throw new Error("Say what should be done: --do \"...\"");
  const revision = headCommit(root);
  if (where === "copy" && !revision) throw new Error("A separate copy needs a Git repository with at least one commit. Use --here to run in this folder");
  const startedAt = new Date(), id = `run-${startedAt.getTime().toString(36)}`;
  const parent = where === "copy" ? fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "revim-run-")) : undefined;
  const folder = parent ? path.join(parent, path.basename(root)) : root;
  const record: RunRecord = { id, flowId: harness.flow.id, title: harness.flow.title, objective: redact(objective).text, digest, startedAt: startedAt.toISOString(), finishedAt: "", ...(revision ? { revision } : {}), where, state: "passed", steps: [] };
  try {
    if (parent) git(root, ["worktree", "add", "--detach", "--quiet", folder, revision!]);
    const attempts = new Map<string, number>();
    for (let at = 0; at < harness.steps.length;) {
      const node = harness.steps[at], step = node.step!, began = Date.now(), attempt = (attempts.get(node.id) ?? 0) + 1;
      attempts.set(node.id, attempt);
      echo(`\n[${at + 1}/${harness.steps.length}] ${node.title}\n`);
      const result: StepResult = { nodeId: node.id, title: node.title, type: step.type, state: "passed", attempt, seconds: 0 };
      if (step.type === "approval") {
        const answer = await confirm(`${node.title}. Continue?`);
        if (answer !== true) { result.state = "blocked"; result.reason = answer === false ? "You said no" : "Nobody was there to answer"; }
      } else {
        const { code, output, reason } = await start(commandOf(step, objective), folder, step.timeoutMinutes ?? 15, step.env ?? [], echo);
        const clean = redact(output).text.slice(-OUTPUT_LIMIT);
        Object.assign(result, { ...(code === null ? {} : { exitCode: code }), ...(reason ? { reason } : {}), ...(clean ? { output: clean } : {}) });
        if (code !== 0 || reason) result.state = "failed";
      }
      result.seconds = Math.round((Date.now() - began) / 100) / 10;
      record.steps.push(result);
      if (result.state === "passed") { at += 1; continue; }
      if (result.state === "failed" && result.reason !== "Stopped by you" && attempt <= (step.retries ?? 0)) {
        const back = harness.retry.get(node.id);
        at = back ? harness.steps.findIndex(item => item.id === back) : at;
        echo(`It failed. Trying again from step ${at + 1}.\n`);
        continue;
      }
      record.state = result.state === "blocked" ? "blocked" : "failed";
      for (const rest of harness.steps.slice(at + 1)) record.steps.push({ nodeId: rest.id, title: rest.title, type: rest.step!.type, state: "not-run", attempt: 0, seconds: 0 });
      break;
    }
    if (parent) {
      git(folder, ["add", "--all"]);
      const patch = git(folder, ["diff", "--cached", "--binary", "--no-ext-diff", "--no-textconv", revision!]);
      if (patch.length) {
        const kept = path.join(root, ".revim", `${id}.patch`);
        fs.writeFileSync(kept, patch, { flag: "wx", mode: 0o600 });
        record.patch = `.revim/${id}.patch`;
      }
    }
    if (summarize && (record.patch || where === "here")) try { record.summary = summarize(folder); } catch { /* A change that cannot be read as a map is still in the patch. */ }
  } finally {
    // Only the copy made above. The patch already holds everything that was changed in it.
    if (parent) { try { git(root, ["worktree", "remove", "--force", folder]); } catch { /* Git reports it with "git worktree list". */ } fs.rmSync(parent, { recursive: true, force: true }); }
  }
  record.finishedAt = new Date().toISOString();
  return record;
}
