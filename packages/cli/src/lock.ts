// Lets one process at a time read, change and write a file. Every agent has its own Revim process, so memory cannot do this.
import * as fs from "node:fs";
import { randomUUID } from "node:crypto";

/** How long to wait for another process. Holding the lock takes milliseconds, because nothing is analyzed meanwhile. */
const PATIENCE = 10_000;
/** A process number may belong to another program by now, so age counts too. */
const ABANDONED = 5 * 60_000, UNSIGNED = 2000;

export const pause = (milliseconds: number): void => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds); };
export function isRunning(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code !== "ESRCH"; }
}

/** The signature in a lock whose owner is gone, or nothing while it may still be held. */
function abandoned(file: string): string | undefined {
  try {
    const age = Date.now() - fs.lstatSync(file).mtimeMs, signature = fs.readFileSync(file, "utf8"), pid = Number(signature.split(" ")[0]);
    return age > ABANDONED || (pid ? !isRunning(pid) : age > UNSIGNED) ? signature : undefined;
  } catch { return undefined; }
}
/**
 * Takes away a lock whose owner is gone. Only one process at a time may do that: otherwise a second one, which saw the old
 * lock a moment ago, would take away the new lock of the first. The right to do it is a lock too, and its owner may die as well.
 */
function remove(file: string, signature: string, depth = 0): void {
  const right = `${file}.takeover`;
  try { fs.writeFileSync(right, `${process.pid} ${randomUUID()}`, { flag: "wx", mode: 0o600 }); }
  catch { const old = depth < 3 ? abandoned(right) : undefined; if (old !== undefined) remove(right, old, depth + 1); else pause(1 + Math.random() * 4); return; }
  // Nobody can replace the lock between these two steps: making one needs the place to be free.
  try { if (fs.readFileSync(file, "utf8") === signature) fs.rmSync(file, { force: true }); } catch { /* Someone else was faster. */ }
  finally { fs.rmSync(right, { force: true }); }
}

export function exclusively<T>(file: string, work: () => T): T {
  const signature = `${process.pid} ${randomUUID()}`, until = Date.now() + PATIENCE;
  for (;;) {
    try { fs.writeFileSync(file, signature, { flag: "wx", mode: 0o600 }); break; }
    catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      // Windows reports a file that is just being deleted as not permitted.
      if (code !== "EEXIST" && !(process.platform === "win32" && (code === "EPERM" || code === "EBUSY"))) throw error;
    }
    const old = abandoned(file);
    if (old !== undefined) { remove(file, old); continue; }
    if (Date.now() > until) throw new Error("Another program is still saving this file. Nothing was changed; try again");
    pause(3 + Math.random() * 15);
  }
  try { return work(); }
  finally { try { if (fs.readFileSync(file, "utf8") === signature) fs.rmSync(file, { force: true }); } catch { /* Already gone. */ } }
}
