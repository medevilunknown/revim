// Reads what other tools report (scans, test runs, crashes) and places it on the map. Report text is untrusted data.
import { redact } from "./redact.js";
import type { RevimDocument } from "./index.js";
import { fileFingerprint } from "./renames.js";

export type FindingLevel = "error" | "warning" | "note";
export interface Finding {
  id: string;
  /** Rule, test or exception name, as the tool gave it. */
  name: string;
  level: FindingLevel;
  text: string;
  path?: string;
  line?: number;
  /** The part of the map this is about, when the tool knows it more exactly than by file. */
  nodeId?: string;
  /** Digest of the file when this was imported. A different digest now means the result may be out of date. */
  fingerprint?: string;
}
export interface FindingRun {
  id: string;
  tool: string;
  /** A scan suspects, a test run observed, a crash happened once. None of them proves the opposite. */
  kind: "scan" | "tests" | "crash";
  importedAt: string;
  revision?: string;
  /** Test cases that passed, for test runs only. */
  passed?: number;
  skipped?: number;
  findings: Finding[];
  /** What this tool cannot see, in its own words. */
  limits?: string;
  /** Results left out because of the limit, or because they were outside the project. */
  omitted: number;
}
export const FINDING_LIMIT = 2000;

type Raw = Omit<Finding, "id" | "fingerprint" | "nodeId">;
interface Parsed { tool: string; kind: FindingRun["kind"]; findings: Raw[]; passed?: number; skipped?: number }
const record = (value: unknown): Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
const items = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.map(record) : [];
const string = (value: unknown): string => typeof value === "string" ? value : "";
const positive = (value: unknown): number | undefined => Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : undefined;
const decoded = (value: string) => { try { return decodeURIComponent(value); } catch { return value; } };

/** SARIF 2.1.0, which most scanners can write. */
function readSarif(value: Record<string, unknown>): Parsed[] {
  return items(value.runs).map(run => {
    const driver = record(record(run.tool).driver);
    const rules = items(driver.rules);
    const levels = new Map(rules.map(rule => [string(rule.id), string(record(rule.defaultConfiguration).level)]));
    const findings = items(run.results).filter(result => !items(result.suppressions).some(item => item.status === undefined || item.status === "accepted") && !["pass", "notApplicable"].includes(string(result.kind))).map((result): Raw => {
      const place = record(record(items(result.locations)[0]).physicalLocation);
      const name = string(result.ruleId) || string(record(result.rule).id) || string(rules[Number(result.ruleIndex)]?.id) || "Finding";
      const level = string(result.level) || levels.get(name) || "warning";
      return { name, level: level === "error" ? "error" : level === "note" || level === "none" ? "note" : "warning", text: string(record(result.message).text) || name, path: decoded(string(record(place.artifactLocation).uri)) || undefined, line: positive(record(place.region).startLine) };
    });
    return { tool: string(driver.name) || "Scanner", kind: "scan", findings };
  });
}

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const unescapeXml = (text: string) => text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, decimal, hex, name) => {
  const code = decimal ? Number(decimal) : hex ? parseInt(hex, 16) : 0;
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ENTITIES[name] ?? all;
});
const attributes = (tag: string) => Object.fromEntries([...tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(match => [match[1], unescapeXml(match[2] ?? match[3])]));
/** JUnit XML, which most test runners can write. No external entity is ever resolved. */
function readJunit(text: string): Parsed[] {
  const findings: Raw[] = [];
  let passed = 0, skipped = 0, suite: Record<string, string> = {};
  const token = /<testsuite\b([^>]*)>|<testcase\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  for (const [, suiteTag, caseTag, , body = ""] of text.matchAll(token)) {
    if (suiteTag !== undefined) { suite = attributes(suiteTag); continue; }
    const test = attributes(caseTag);
    const failure = /<(failure|error)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/.exec(body);
    if (/<skipped\b/.test(body)) { skipped += 1; continue; }
    if (!failure) { passed += 1; continue; }
    const detail = unescapeXml(failure[3] ?? "");
    const frame = framesIn(detail)[0];
    findings.push({ name: test.name || "Test", level: "error", text: attributes(failure[2]).message || detail.split("\n").find(line => line.trim()) || "Failed", path: test.file || suite.file || frame?.path, line: positive(test.line) ?? (test.file || suite.file ? undefined : frame?.line) });
  }
  return [{ tool: "Test run", kind: "tests", findings, passed, skipped }];
}

interface Frame { path: string; line: number; where: string }
/** Stack frames of JavaScript, Python, Java or Kotlin, and Go, in the order written. */
export function framesIn(text: string): Frame[] {
  const frames: Array<Frame & { at: number }> = [];
  const collect = (pattern: RegExp, read: (match: RegExpMatchArray) => Frame) => { for (const match of text.matchAll(pattern)) frames.push({ ...read(match), at: match.index! }); };
  collect(/^[ \t]*at (?:(.+?) \()?((?:file:\/\/|[A-Za-z]:[\\/]|\/|\.{0,2}[\w@.-])[^():\n]*):(\d+):\d+\)?/gm, match => ({ where: match[1] ?? "", path: match[2], line: Number(match[3]) }));
  collect(/^[ \t]*File "([^"\n]+)", line (\d+)(?:, in (.+))?/gm, match => ({ where: match[3] ?? "", path: match[1], line: Number(match[2]) }));
  collect(/^[ \t]*at ([\w$.]+)\.([\w$<>]+)\((\w+\.(?:java|kt)):(\d+)\)/gm, match => ({ where: match[2], path: `${match[1].split(".").slice(0, -1).join("/")}/${match[3]}`, line: Number(match[4]) }));
  collect(/^[ \t]+(\/?[^\s:]+\.go):(\d+)(?: \+0x[\da-f]+)?/gm, match => ({ where: "", path: match[1], line: Number(match[2]) }));
  return frames.sort((a, b) => a.at - b.at).map(({ at: _at, ...frame }) => frame);
}
function readCrash(text: string): Parsed[] {
  const frames = framesIn(text);
  if (!frames.length) return [];
  const python = /^Traceback \(most recent call last\)/m.test(text);
  const lines = text.split("\n").map(line => line.trim()).filter(Boolean);
  const named = lines.filter(line => /^(?:Uncaught )?(?:[\w$.]*(?:Error|Exception|Panic|Fault)\b|panic:)/.test(line));
  const message = (python ? named.at(-1) : named[0]) ?? lines[0];
  // Python writes the innermost call last; the others write it first.
  const ordered = python ? [...frames].reverse() : frames;
  return [{ tool: "Stack trace", kind: "crash", findings: ordered.map((frame, position) => ({ name: message.split(/[:(]/)[0].slice(0, 120), level: position ? "note" : "error", text: `${message}${frame.where ? `, in ${frame.where}` : ""}${position ? ` (call ${position + 1} from the top)` : ""}`, path: frame.path, line: frame.line })) }];
}

/** Matches a path from a report to a file on the map: exactly, or as the only file with that ending. */
export function placer(files: string[], root = ""): (path: string) => string | undefined {
  const known = new Set(files);
  const base = root.replace(/\\/g, "/").replace(/\/$/, "");
  return given => {
    let path = decoded(given.replace(/^file:\/\/(?:localhost)?/, "")).replace(/\\/g, "/").replace(/^\/([A-Za-z]:)/, "$1");
    if (base && path.startsWith(`${base}/`)) path = path.slice(base.length + 1);
    path = path.replace(/^(?:\.\/)+/, "");
    if (known.has(path)) return path;
    if (path.split("/").includes("..") || path.split("/").includes("node_modules")) return undefined;
    const short = path.replace(/^\/+/, "");
    const matches = files.filter(file => short.endsWith(`/${file}`) || short.includes("/") && file.endsWith(`/${short}`));
    return matches.length === 1 ? matches[0] : undefined;
  };
}

/** Reads a report in SARIF, JUnit XML or stack trace form. Throws when it is none of them. */
export function readReport(text: string, document: RevimDocument, options: { root?: string; revision?: string; now?: Date } = {}): FindingRun[] {
  const trimmed = text.replace(/^\uFEFF/, "").trimStart();
  let parsed: Parsed[] = [];
  if (trimmed.startsWith("{")) {
    let value: unknown;
    try { value = JSON.parse(trimmed); } catch { throw new Error("The report is not complete JSON"); }
    if (!Array.isArray(record(value).runs)) throw new Error("Only SARIF is understood among JSON reports. Most scanners write it with an option such as --format sarif. For coverage, choose LCOV or Cobertura");
    parsed = readSarif(record(value));
  } else if (/^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<testsuites?\b/.test(trimmed)) parsed = readJunit(trimmed);
  else parsed = readCrash(text);
  if (!parsed.length) throw new Error("Revim reads SARIF, JUnit XML, stack traces, and coverage as LCOV or Cobertura XML. This looks like none of them");
  const place = placer(document.nodes.filter(node => node.id.startsWith("file:")).map(node => node.id.slice(5)), options.root);
  const nodes = new Map(document.nodes.map(node => [node.id, node]));
  const now = (options.now ?? new Date()).toISOString();
  return parsed.map((run, number) => {
    const findings: Finding[] = [];
    let omitted = 0;
    for (const raw of run.findings) {
      const path = raw.path ? place(raw.path) : undefined;
      // Frames in libraries and results in files that are not on the map cannot be shown on it.
      if (run.kind === "crash" && !path || findings.length >= FINDING_LIMIT) { omitted += 1; continue; }
      const fingerprint = path ? fileFingerprint(nodes.get(`file:${path}`)) : undefined;
      const clean = (value: string, limit: number) => redact(value.replace(/\s+/g, " ").trim()).text.slice(0, limit);
      findings.push({ id: `finding-${number + 1}-${findings.length + 1}`, name: clean(raw.name, 160), level: raw.level, text: clean(raw.text, 600), ...(path ? { path, ...(raw.line ? { line: raw.line } : {}) } : {}), ...(fingerprint ? { fingerprint } : {}) });
    }
    return { id: `run-${Date.parse(now)}-${number + 1}`, tool: run.tool.slice(0, 80), kind: run.kind, importedAt: now, ...(options.revision ? { revision: options.revision } : {}), ...(run.passed === undefined ? {} : { passed: run.passed }), ...(run.skipped ? { skipped: run.skipped } : {}), findings, omitted };
  });
}

export interface PlacedFinding extends Finding { run: FindingRun; stale: boolean }
/** The latest run of each tool, with results on files that changed since marked as out of date. */
export function currentFindings(document: RevimDocument, runs: FindingRun[]): PlacedFinding[] {
  const latest = new Map<string, FindingRun>();
  for (const run of runs) { const key = `${run.kind}:${run.tool}`; if (!latest.has(key) || latest.get(key)!.importedAt <= run.importedAt) latest.set(key, run); }
  const nodes = new Map(document.nodes.map(node => [node.id, node]));
  return [...latest.values()].flatMap(run => run.findings.map(finding => {
    const node = finding.nodeId ? nodes.get(finding.nodeId) : finding.path ? nodes.get(`file:${finding.path}`) : undefined;
    return { ...finding, run, ...(node ? { nodeId: node.id } : {}), stale: Boolean(finding.path) && (!node || finding.fingerprint !== undefined && finding.fingerprint !== fileFingerprint(node)) };
  }));
}
