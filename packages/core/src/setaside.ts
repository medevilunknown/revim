// Findings that a person looked at and set aside, with the reason. Never an agent: the review does not listen to the author of a change.
import { isSetAsideSigned, signatureProblem, type RevimSignature } from "./approvals.js";
import type { RevimDocument } from "./index.js";
import { redact } from "./redact.js";
import { REVIEW_RULES, needsBasis, type ReviewFinding, type ReviewRule } from "./review.js";

export interface RevimSetAside {
  /** Id of the finding: a digest of all that it says. The lines of code themselves are not kept in the map. */
  id: string;
  rule: ReviewRule;
  path?: string;
  /** Digest of both versions of the file, where the finding does not say everything about the change. */
  basis?: string;
  reason: string;
  statedBy: string;
  statedAt: string;
  signature?: RevimSignature;
}

export type ReviewState = "open" | "set-aside" | "changed" | "unsigned";
export const REVIEW_STATES: Record<ReviewState, { label: string; detail: string }> = {
  open: { label: "Open", detail: "Nobody has set this aside." },
  "set-aside": { label: "Set aside", detail: "A person looked at exactly this change and gave a reason." },
  changed: { label: "Look again", detail: "A person set this aside for an earlier version of the file. It changed since, so it counts as open." },
  unsigned: { label: "Not verified here", detail: "The map says that this was set aside, but no key that this computer trusts has signed it. It counts as open." }
};

/** A confirmed requirement is settled by confirming it again. Where even the file version is unknown, nobody could tell what the reason was about. */
export const canSetAside = (finding: ReviewFinding): boolean => finding.rule !== "confirmed-before" && (!needsBasis(finding) || finding.basis !== undefined);

/** The decision is given only when a person's signature stands behind it, so that nobody reads the reason of a forged one. */
export function reviewState(document: Pick<RevimDocument, "project" | "setAside">, finding: ReviewFinding): { state: ReviewState; decision?: RevimSetAside } {
  const entry = canSetAside(finding) ? document.setAside?.find(item => item.id === finding.id) : undefined;
  if (!entry) return { state: "open" };
  if (!isSetAsideSigned(document, entry)) return { state: "unsigned" };
  return { state: entry.basis === finding.basis ? "set-aside" : "changed", decision: entry };
}
/** What still has to be looked at, and what a person has dealt with. */
export function sortReview(document: Pick<RevimDocument, "project" | "setAside">, findings: ReviewFinding[]) {
  const all = findings.map(finding => ({ finding, ...reviewState(document, finding) }));
  return { open: all.filter(item => item.state !== "set-aside"), aside: all.filter(item => item.state === "set-aside") };
}

const filled = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
/** What stops a record from being valid. Used for stored documents and for edits. */
export function setAsideProblems(value: unknown): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return ["must be an object"];
  const item = value as Record<string, unknown>, problems: string[] = [];
  if (typeof item.id !== "string" || !/^review-[0-9a-f]{64}$/.test(item.id)) problems.push("id must be the id of a finding");
  if (typeof item.rule !== "string" || !Object.hasOwn(REVIEW_RULES, item.rule)) problems.push("rule must be a rule of the review");
  if (!filled(item.reason)) problems.push("a reason is required");
  if (typeof item.statedBy !== "string") problems.push("statedBy must be a string");
  if (typeof item.statedAt !== "string" || !Number.isFinite(Date.parse(item.statedAt))) problems.push("statedAt must be a date");
  for (const key of ["path", "basis"]) if (item[key] !== undefined && !filled(item[key])) problems.push(`${key} must be a non-empty string`);
  const unsigned = signatureProblem(item.signature);
  if (unsigned) problems.push(unsigned);
  return problems;
}
/** Stricter rules for something newly written. */
export const newSetAsideProblems = (item: RevimSetAside): string[] => [...setAsideProblems(item), ...(redact(item.reason).count ? ["the reason contains something that looks like a credential. Leave it out"] : [])];
