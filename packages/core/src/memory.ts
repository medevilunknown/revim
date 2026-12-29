// What people decided and learned about the project. A note says what it rests on, so that it stops counting when that changes.
import { redact } from "./redact.js";
import { isMemorySigned, signatureProblem, type RevimSignature } from "./approvals.js";
import { GraphIndex } from "./graph.js";
import type { RevimDocument } from "./index.js";
import { basisHolds, concerns, type RevimApproval } from "./vision.js";

export type MemoryKind = "decision" | "rule" | "fact" | "failed";
/** `rests` is true for what the code can make untrue. A decision stays a decision, whatever the code does. */
export const MEMORY_KINDS: Record<MemoryKind, { label: string; detail: string; rests: boolean }> = {
  decision: { label: "Decision", detail: "Something people chose. It holds until they choose again.", rests: false },
  rule: { label: "Rule", detail: "Something that work here has to keep to.", rests: false },
  fact: { label: "Learned", detail: "Something found out about this code. It counts only while that code stays as it was.", rests: true },
  failed: { label: "Did not work", detail: "Something that was tried and failed. It counts only while the code stays as it was.", rests: true }
};
export interface RevimMemory {
  id: string;
  kind: MemoryKind;
  text: string;
  why?: string;
  /** Where this was learned: a test run, a commit, a conversation, a document. */
  source?: string;
  approval: RevimApproval;
  statedBy: string;
  /** When it was written, or when a person last said that it still holds. */
  statedAt: string;
  /** Parts of the map this is about. Without any it is about the whole project. */
  nodeIds?: string[];
  /** Shape of those parts when this was written or last confirmed. */
  basis?: string;
  /** Notes that this one takes the place of, once a person has approved it. */
  replaces?: string[];
  signature?: RevimSignature;
}

export type MemoryState = "current" | "recheck" | "lost" | "replaced" | "suggested" | "unsigned";
export const MEMORY_STATES: Record<MemoryState, { label: string; detail: string }> = {
  current: { label: "Counts", detail: "Approved by a person, and nothing it rests on has changed." },
  recheck: { label: "Check again", detail: "The code it is about, or code that this uses, changed since. It may no longer be true." },
  lost: { label: "Part is gone", detail: "A part it is about is no longer on the map." },
  replaced: { label: "Replaced", detail: "A later note took its place." },
  suggested: { label: "Suggested", detail: "Written by an AI. It does not count until a person approves it." },
  unsigned: { label: "Not verified here", detail: "The file says a person approved this, but no key that this computer trusts has signed it. It does not count until it is approved again." }
};
export interface MemoryStatus {
  state: MemoryState;
  /** The linked code is different from when this was written. For a decision that is only worth knowing. */
  changed: boolean;
  lostNodeIds: string[];
  /** Notes that say otherwise and wait for a person, because they are suggested or their approval is not verified here. */
  questionedBy: string[];
}

const filled = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const strings = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === "string");
/** What stops a record from being a valid note. Used for stored documents and for edits. */
export function memoryProblems(value: unknown): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return ["must be an object"];
  const note = value as Record<string, unknown>, problems: string[] = [];
  if (!filled(note.text)) problems.push("text is required");
  if (typeof note.kind !== "string" || !Object.hasOwn(MEMORY_KINDS, note.kind)) problems.push(`kind must be one of ${Object.keys(MEMORY_KINDS).join(", ")}`);
  if (!["approved", "suggested"].includes(String(note.approval))) problems.push("approval is invalid");
  if (typeof note.statedBy !== "string") problems.push("statedBy must be a string");
  if (typeof note.statedAt !== "string" || !Number.isFinite(Date.parse(note.statedAt))) problems.push("statedAt must be a date");
  for (const key of ["why", "source", "basis"]) if (note[key] !== undefined && !filled(note[key])) problems.push(`${key} must be a non-empty string`);
  for (const key of ["nodeIds", "replaces"]) if (note[key] !== undefined && !strings(note[key])) problems.push(`${key} must contain strings`);
  const unsigned = signatureProblem(note.signature);
  if (unsigned) problems.push(unsigned);
  return problems;
}
/** Stricter rules for something newly written, on top of `memoryProblems`. */
export function newMemoryProblems(note: RevimMemory): string[] {
  const problems = memoryProblems(note);
  if (!problems.length && MEMORY_KINDS[note.kind].rests && !note.nodeIds?.length) problems.push(`name the part this is about in nodeIds. Without it nobody could tell when a ${note.kind === "fact" ? "fact" : "failed attempt"} is out of date`);
  if ([note.text, note.why, note.source].some(value => typeof value === "string" && redact(value).count)) problems.push("the note contains something that looks like a credential. Leave it out");
  return problems;
}

export function memoryStatus(index: GraphIndex, note: RevimMemory): MemoryStatus {
  const counts = (item: RevimMemory) => item.approval === "approved" && isMemorySigned(index.document, item);
  const others = (index.document.memory ?? []).filter(item => item.id !== note.id && item.replaces?.includes(note.id));
  const lostNodeIds = (note.nodeIds ?? []).filter(id => !index.nodes.has(id)), { rests } = MEMORY_KINDS[note.kind];
  const changed = Boolean(note.nodeIds?.length) && !(note.basis && basisHolds(index, note.nodeIds!, note.basis));
  const state: MemoryState = note.approval === "suggested" ? "suggested"
    : others.some(counts) ? "replaced"
    : !counts(note) ? "unsigned"
    : lostNodeIds.length || rests && !note.nodeIds?.length ? "lost"
    : rests && changed ? "recheck" : "current";
  return { state, changed, lostNodeIds, questionedBy: others.filter(item => !counts(item)).map(item => item.id) };
}

/** Notes about this part, something inside or around it, or the whole project. */
export const memoryFor = (document: RevimDocument, index: GraphIndex, nodeId: string): RevimMemory[] =>
  (document.memory ?? []).filter(note => note.nodeIds?.length ? concerns(index, note.nodeIds, nodeId) : !MEMORY_KINDS[note.kind].rests);

const flat = (text: string) => text.replace(/\s+/g, " ").trim();
/** One line for a terminal or an agent: what it says, then who said so and when. */
export function memoryLine(index: GraphIndex, note: RevimMemory): string {
  const { state, changed, questionedBy } = memoryStatus(index, note);
  return [
    `${MEMORY_KINDS[note.kind].label}: ${flat(note.text)}`, note.why ? `Because: ${flat(note.why)}` : "", note.source ? `Learned from: ${flat(note.source)}` : "", `${note.statedBy}, ${note.statedAt.slice(0, 10)}`,
    state !== "current" ? MEMORY_STATES[state].label : changed ? "The code changed since" : "", questionedBy.length ? "A suggestion that says otherwise waits for a person" : ""
  ].filter(Boolean).join(". ");
}
/** Everything recorded, for an agent, with whether it still counts. */
export function describeMemory(document: RevimDocument, index = new GraphIndex(document), notes = document.memory ?? []) {
  return notes.map(note => { const { basis: _basis, signature: _signature, ...rest } = note, { state, changed, lostNodeIds, questionedBy } = memoryStatus(index, note); return { ...rest, state, meaning: MEMORY_STATES[state].detail, codeChangedSince: changed, ...(lostNodeIds.length ? { lostNodeIds } : {}), ...(questionedBy.length ? { questionedBy } : {}) }; });
}
/** What an agent may rely on, and how much more there is that it may not. The text of the rest is left out, so that nobody acts on it. */
export function reliableMemory(document: RevimDocument, index: GraphIndex, nodeIds: string[]): string[] {
  const notes = [...new Set(nodeIds.length ? nodeIds.flatMap(id => memoryFor(document, index, id)) : (document.memory ?? []).filter(note => !note.nodeIds?.length && !MEMORY_KINDS[note.kind].rests))];
  const count = (...states: MemoryState[]) => notes.filter(note => states.includes(memoryStatus(index, note).state)).length;
  const left = [[count("recheck"), "about code that changed since"], [count("lost"), "about a part that is gone"], [count("suggested"), "suggested and not approved"], [count("unsigned"), "marked as approved, which is not verified here"]].filter(([number]) => number).map(([number, text]) => `${number} ${text}`);
  return [...notes.filter(note => memoryStatus(index, note).state === "current").map(note => `- ${memoryLine(index, note)} [${note.id}]`), ...(left.length ? [`- Left out, because they do not count now: ${left.join(", ")}. Read them with revim_memory`] : [])];
}
