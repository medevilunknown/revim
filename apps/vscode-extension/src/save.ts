// Saves the map from the editor while coding agents write the same file. Nothing that either side saved may get lost.
import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { mergeDocuments, type RevimDocument } from "@revim/core";
import { parseRevim, serializeRevim } from "@revim/format";
import { lockOf, tryExclusively } from "../../../packages/cli/src/lock";

/** Version of each document whose unsaved text came only from Revim, so a change during a save is still saved. */
const ownVersions = new WeakMap<vscode.TextDocument, number>();
/** The text that the file and the editor last had in common, while the editor holds a newer one. */
const shared = new WeakMap<vscode.TextDocument, string>();
/** Changes to one document wait for each other. Two views of a map share its document. */
const queues = new WeakMap<vscode.TextDocument, Promise<unknown>>();
export const hasUserEdits = (document: vscode.TextDocument): boolean => document.isDirty && ownVersions.get(document) !== document.version;
const savesItself = (document: vscode.TextDocument): boolean => vscode.workspace.getConfiguration("revim", document.uri).get("saveAutomatically", true);
const wait = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));

function inTurn<T>(document: vscode.TextDocument, work: () => Promise<T>): Promise<T> {
  const turn = (queues.get(document) ?? Promise.resolve()).then(work);
  queues.set(document, turn.catch(() => undefined));
  return turn;
}
/** Puts text into the editor's buffer, which keeps VS Code's own undo. */
async function show(document: vscode.TextDocument, text: string): Promise<boolean> {
  if (text === document.getText()) return true;
  const edit = new vscode.WorkspaceEdit();
  edit.replace(document.uri, new vscode.Range(0, 0, document.lineCount, 0), text);
  if (!(await vscode.workspace.applyEdit(edit))) return false;
  ownVersions.set(document, document.version);
  return true;
}

/** Replaces the file in one step, as agents do, with `mine` and whatever they saved since `base`. Returns what the file holds now. */
async function store(file: string, base: string, mine: string): Promise<string> {
  const real = await fs.promises.realpath(file);
  for (let tries = 1; ; tries += 1) {
    try {
      const done = tryExclusively(lockOf(real), () => {
        const disk = fs.readFileSync(real, "utf8");
        const next = disk === base || disk === mine ? mine : serializeRevim(mergeDocuments(parseRevim(base), parseRevim(mine), parseRevim(disk)));
        if (next === disk) return next;
        const temporary = path.join(path.dirname(real), `.${path.basename(real)}.${process.pid}.${randomUUID()}.tmp`);
        try { fs.writeFileSync(temporary, next, { flag: "wx" }); fs.renameSync(temporary, real); } finally { fs.rmSync(temporary, { force: true }); }
        return next;
      });
      if (done) return done.value;
    } catch (error) { if (tries >= 20) throw error; /* Another program may be in the middle of writing it. */ }
    if (tries >= 400) throw new Error("Another program is still saving the map. Your change is in the editor and not saved yet");
    await wait(5 + Math.random() * 20);
  }
}
/** Brings the editor and the file to the same text. Typing by the person ends it: that is never saved for them. */
async function settle(document: vscode.TextDocument): Promise<void> {
  for (let round = 0; round < 20 && document.isDirty && !hasUserEdits(document); round += 1) {
    const mine = document.getText(), saved = await store(document.uri.fsPath, shared.get(document) ?? mine, mine);
    if (hasUserEdits(document)) return;
    shared.set(document, saved);
    // The buffer now equals the file, which is what lets VS Code accept it as saved.
    if (!await show(document, saved)) return;
    if (await document.save() && !document.isDirty) return;
    await wait(20);
  }
}

/**
 * Applies a change to the newest map in the editor, then saves it. A map with unsaved changes would not pick up what a
 * coding agent writes to disk. Unsaved typing by the person is never saved for them.
 */
export function changeMap(document: vscode.TextDocument, change: (current: RevimDocument, text: string) => RevimDocument): Promise<boolean> {
  return inTurn(document, async () => {
    const before = document.getText(), own = !hasUserEdits(document), next = serializeRevim(change(parseRevim(before), before));
    if (!document.isDirty) shared.set(document, before);
    if (next !== before && !await show(document, next)) return false;
    // `show` marks the text as Revim's own, which it is not when there is typing in it.
    if (!own) { ownVersions.delete(document); return true; }
    if (!savesItself(document)) return true;
    if (document.uri.scheme === "file") await settle(document); else await document.save();
    return true;
  });
}
/** An agent wrote the file. If the editor still holds something of Revim's own, both are brought together. */
export async function fileChanged(document: vscode.TextDocument): Promise<void> {
  if (document.isDirty && savesItself(document) && document.uri.scheme === "file") await inTurn(document, () => settle(document));
}
