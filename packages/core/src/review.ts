// What in a change deserves a second look, and why. Rules over the two versions; no AI, and nothing the author said about the work is used.
// A request can add findings about work that it does not cover. It never takes one away.
import type { CodeByPath, Changeset, PartChange } from "./changes.js";
import { outletGroups, outletName, userName, wayText, type CodeChange, type CodeOutlet, type CodeUser } from "./code.js";
import type { FindingLevel } from "./findings.js";
import { GraphIndex } from "./graph.js";
import type { RevimCertainty, RevimDocument } from "./index.js";
import { askedAbout, askedText, type Asked, type Beyond } from "./scope.js";
import { sha256 } from "./digest.js";
import { reviewState, sortReview } from "./setaside.js";

/** A place where the later version refuses less, hides more or checks less. Found in the text of both versions. */
export interface CodeSignal { rule: "guard-removed" | "protection-off" | "error-hidden" | "check-silenced"; line: number; text: string; in?: string; /** A comment beside it gives a reason. */ reason?: true; outlets?: CodeOutlet[]; moreOutlets?: number }

export const REVIEW_RULES = {
  "access-rule": { title: "A rule about access changed", why: "Someone who was refused before may be let in now, or the other way round.", fix: "If this was not asked for, put the earlier rule back.", check: "Try it as someone who should be let in, and as someone who should not." },
  "guard-removed": { title: "A check was taken out", why: "Input or people that were refused here may now get through.", fix: "Put the check back, or make sure that it now happens before this code is reached.", check: "Run this code with what the check used to refuse." },
  "protection-off": { title: "A protection was switched off", why: "Connections or requests that are not genuine may now be accepted.", fix: "Remove the setting, or limit it to tests.", check: "Find out whether this can run outside of tests." },
  "error-hidden": { title: "An error is now ignored", why: "When this fails, nobody will be told, and what follows runs as if it had worked.", fix: "Handle the error, report it, or say in a comment why it does not matter.", check: "Make this step fail and look at what the program does." },
  "check-silenced": { title: "A warning was silenced", why: "A tool that reports problems here now keeps quiet about this place.", fix: "Solve what the tool reported, or write down why it is wrong.", check: "Remove the comment, run the tool, and read what it says." },
  "test-weaker": { title: "A test checks less than before", why: "A fault that this test used to find may now go unnoticed.", fix: "Put the checks back, or test the same elsewhere.", check: "Run the earlier version of this test against the new code." },
  "money-value": { title: "A figure used for money changed", why: "Amounts that are worked out with it will be different from now on.", fix: "If this figure was not asked for, put the earlier one back.", check: "Work out one real example by hand and compare it." },
  "opposite": { title: "A condition now says the opposite", why: "What happened before in one case now happens in the other.", fix: "If the case was not meant to be turned around, put the condition back.", check: "Try both cases." },
  "new-package": { title: "A new package is used", why: "Code from outside the project now runs in it, with what it may do and the faults it has.", fix: "If the project can do without it, leave it out.", check: "Look at who publishes it, its license, and whether it has known faults." },
  "document-behind": { title: "A document was left behind", why: "Whoever follows it, a person or an agent, will do or expect something that is no longer so.", fix: "Correct the document. If it was right, the change to the code is the mistake.", check: "Read the sentence next to the code as it is now." },
  "outside-request": { title: "Was this asked for?", why: "Work that nobody asked for is easily missed, and nobody expects what it changes.", fix: "Take it out, or make it a piece of work of its own.", check: "Ask whoever made the change what this is for." },
  "confirmed-before": { title: "Something that was confirmed needs another look", why: "It was confirmed for code that is different now.", fix: "Check it again and confirm it, or change the code.", check: "Go through its criteria with the new version." }
} as const;
export type ReviewRule = keyof typeof REVIEW_RULES;
export interface ReviewFinding {
  /** Digest of all that the finding says. Stays the same when lines above it move. */
  id: string;
  rule: ReviewRule;
  /** How much depends on it if it was a mistake, not how likely that is. */
  level: FindingLevel;
  /** How sure it is that the change is what `text` says. What follows from it is always only possible. */
  certainty: RevimCertainty;
  text: string;
  path?: string;
  nodeId?: string;
  line?: number;
  /** The line belongs to the earlier version. */
  earlier?: true;
  before?: string;
  after?: string;
  /** The line of a document that no longer fits the code. */
  says?: string;
  /** Digest of both versions of the file, comments included, where the words above do not say everything about the change. */
  basis?: string;
  users?: CodeUser[];
  /** Routes and pages where the changed code comes out, nearest first, with the way there. */
  outlets?: CodeOutlet[];
  moreOutlets?: number;
  /** Tests that reach this code by imports. Revim has not run them. */
  tests: string[];
}
/**
 * Whether two different changes could be described with the same words: only the name of the test is given, only the empty
 * `catch`, or the text was cut or hidden. Setting one of them aside must not cover the other.
 */
export const needsBasis = ({ rule, text, before, after, says }: Pick<ReviewFinding, "rule" | "text" | "before" | "after" | "says">): boolean =>
  rule !== "new-package" && (["outside-request", "test-weaker", "error-hidden", "check-silenced", "protection-off"].includes(rule) || rule === "guard-removed" && !text.includes(" in ") || [text, before, after, says].some(item => item !== undefined && /…|\[(?:hidden|removed)\]| and \d+ more/.test(item)));
export const REVIEW_LEVELS: Record<FindingLevel, string> = { error: "Look at this first", warning: "Look at this", note: "Good to know" };
const LEVELS: FindingLevel[] = ["error", "warning", "note"];
const MAX_REVIEW = 200;
/** Modules that come with a language. They are not somebody else's package. */
const PYTHON = new Set("abc argparse array ast asyncio atexit base64 bisect builtins bz2 calendar cmath codecs collections colorsys concurrent configparser contextvars copy copyreg csv ctypes dataclasses datetime decimal difflib dis email enum errno fcntl filecmp fileinput fnmatch fractions ftplib functools gc getopt getpass gettext glob graphlib grp gzip hashlib heapq hmac html http imaplib importlib inspect io ipaddress itertools json keyword linecache locale logging lzma mailbox marshal math mimetypes mmap msvcrt multiprocessing netrc numbers operator os pathlib pickle pkgutil platform plistlib poplib posixpath pprint profile pstats pty pwd py_compile queue quopri random re readline reprlib resource runpy sched secrets select selectors shelve shlex shutil signal site smtplib socket socketserver sqlite3 ssl stat statistics string stringprep struct subprocess symtable sys sysconfig syslog tarfile tempfile termios textwrap threading time timeit tkinter token tokenize tomllib trace traceback tracemalloc tty types typing unicodedata unittest urllib uuid venv warnings wave weakref webbrowser winreg wsgiref xml xmlrpc zipapp zipfile zipimport zlib zoneinfo __future__".split(" "));
const NODE = new Set("assert async_hooks buffer child_process cluster console constants crypto dgram diagnostics_channel dns domain events fs http http2 https inspector module net os path perf_hooks process punycode querystring readline repl stream string_decoder sys timers tls trace_events tty url util v8 vm wasi worker_threads zlib".split(" "));
const comesWithLanguage = (name: string, user: string): boolean => /\.pyi?$/.test(user) ? PYTHON.has(name.split(".")[0]) : /\.go$/.test(user) ? !name.split("/")[0].includes(".") : /\.rs$/.test(user) ? /^(?:std|core|alloc)\b/.test(name) : /\.(?:java|kts?)$/.test(user) ? /^(?:javax?|kotlin)\b/.test(name) : /\.cs$/.test(user) ? /^System\b/.test(name) : /^(?:node:|#)/.test(name) || NODE.has(name.split("/")[0]);

const wordsOf = (text: string) => text.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/);
const says = (words: Set<string>, ...texts: Array<string | undefined>) => texts.some(text => text !== undefined && wordsOf(text).some(word => words.has(word) || words === ACCESS && /auth$/.test(word)) || words === ACCESS && OWNER.test(text!));
const ACCESS = new Set("admin admins superuser staff auth authorize authorized authorise authorised authorization authorisation authenticate authenticated authentication unauthorized unauthenticated permission permissions permitted permit role roles allowed forbidden deny denies denied privilege privileges privileged acl login logged signed csrf entitled entitlement entitlements tenant moderator".split(" "));
/** An owner can also be a person that the program is about, so the word alone is not enough. */
const OWNER = /\bis_?owner|\bowns\b|owner_?id\b|\bowner\s*[!=]==?|[!=]==?\s*[\w.]*\bowner\b(?!\s*[.(])/i;
const MONEY = new Set("price prices pricing commission commissions fee fees tax taxes vat discount discounts surcharge refund refunds payout payouts invoice salary interest currency amount amounts cost costs charge margin royalty tariff".split(" "));

/** `a && b` that became `a || b`, in any of the languages that are read as text. */
const loosened = (change: CodeChange): boolean => {
  if (change.note?.startsWith("Needed all of these") || change.note?.startsWith("No longer needs") || change.note?.startsWith("Now also accepts")) return true;
  const plain = (text: string) => text.replace(/\s+/g, " ").replace(/&&/g, "and").replace(/\|\|/g, "or"), [was, is] = [plain(change.before ?? ""), plain(change.after ?? "")];
  return was !== is && / and /.test(was) && was.replace(/ and /g, " or ") === is.replace(/ and /g, " or ") && (is.match(/ or /g) ?? []).length > (was.match(/ or /g) ?? []).length;
};

export function reviewChanges(changeset: Pick<Changeset, "areas" | "requirements">, code: CodeByPath, index: GraphIndex, request?: { asked: Asked; beyond: Array<Beyond & { /** Digest of all versions of its files. */ basis: string }> }): ReviewFinding[] {
  const found: ReviewFinding[] = [], taken = new Map<string, number>(), tests = new Map<string, string[]>();
  const testsOf = (id: string): string[] => {
    let known = tests.get(id);
    if (!known) {
      const seen = new Set([id]), queue = [id];
      for (let at = 0; at < queue.length; at += 1) for (const edge of index.incoming(queue[at])) if (edge.kind !== "contains" && edge.certainty !== "proposed" && !edge.id.startsWith("group-dependency:") && !seen.has(edge.source)) { seen.add(edge.source); queue.push(edge.source); }
      known = queue.slice(1).filter(item => index.nodes.get(item)?.kind === "software:test").slice(0, 20); tests.set(id, known);
    }
    return known;
  };
  const add = (rule: ReviewRule, level: FindingLevel, certainty: RevimCertainty, text: string, part: Pick<PartChange, "nodeId" | "path"> | undefined, rest: Partial<ReviewFinding> = {}) => {
    // A package is the same decision whoever uses it.
    const about = [rule, part?.path ?? part?.nodeId ?? null, ...(rule === "new-package" ? [] : [text, rest.before ?? null, rest.after ?? null]), ...(rest.says === undefined ? [] : [rest.says])], key = JSON.stringify(about), again = taken.get(key) ?? 0; taken.set(key, again + 1);
    const basis = part?.path !== undefined && needsBasis({ rule, text, ...rest }) && Object.hasOwn(code, part.path) ? code[part.path].version : undefined;
    found.push({ id: `review-${sha256(JSON.stringify([...about, again]))}`, rule, level, certainty, text, ...(part?.path ? { path: part.path } : {}), ...(part && index.nodes.has(part.nodeId) ? { nodeId: part.nodeId } : {}), ...rest, ...(basis === undefined ? {} : { basis }), tests: part && index.nodes.has(part.nodeId) ? testsOf(part.nodeId) : [] });
  };
  /** Tests and examples may do what a program should not. A weaker test is told on its own. */
  const isTest = (part: Pick<PartChange, "nodeId" | "path">) => index.nodes.get(part.nodeId)?.kind === "software:test" || /(?:^|\/)(?:tests?|__tests__|spec|fixtures?|examples?|benchmarks?)\//i.test(part.path ?? "") || /[._-](?:test|spec)\.\w+$|_test\.go$/i.test(part.path ?? "");
  const reach = ({ outlets, moreOutlets }: Pick<CodeChange, "outlets" | "moreOutlets">) => outlets?.length ? { outlets, ...(moreOutlets ? { moreOutlets } : {}) } : {};
  const parts: PartChange[] = [], collect = (areas: Changeset["areas"]) => { for (const area of areas) { parts.push(...area.parts); collect(area.areas); } };
  collect(changeset.areas);
  for (const part of parts) {
    const node = index.nodes.get(part.nodeId), test = isTest(part);
    if (part.nodeId.startsWith("external:") || node?.kind === "external") { if (part.facts.some(fact => fact.kind === "dependency" && fact.text === "Newly used")) { const from = index.incoming(part.nodeId).map(edge => edge.source.replace(/^file:/, "")).filter(id => !id.startsWith("group:") && !isTest({ nodeId: `file:${id}`, path: id })); if (from.length && !comesWithLanguage(part.title, from[0])) add("new-package", "note", "confirmed", `${part.title} is used for the first time, by ${from.slice(0, 2).join(" and ")}${from.length > 2 ? ` and ${from.length - 2} more` : ""}`, part); } continue; }
    const weaker = part.facts.find(fact => fact.kind === "weaker");
    if (weaker) add("test-weaker", "warning", weaker.certainty, weaker.text, part);
    const removedPolicy = part.facts.find(fact => fact.kind === "access" && /^Removes the access rule|no longer switched on/.test(fact.text));
    if (removedPolicy) add("access-rule", "error", removedPolicy.certainty, removedPolicy.text, part);
    if (test) continue;
    const seen = new Set<string>();
    for (const item of part.code ?? []) {
      if (item.secret) continue;
      const place = item.in ? ` in ${item.in}` : "", certainty: RevimCertainty = item.read === "parser" ? "confirmed" : "inferred", detail: Partial<ReviewFinding> = { line: item.line, ...(item.before === undefined ? {} : { before: item.before }), ...(item.after === undefined ? {} : { after: item.after }), ...(item.users?.length ? { users: item.users } : {}), ...reach(item) };
      if (item.kind === "condition" || item.kind === "formula" && loosened(item)) {
        const access = says(ACCESS, item.before, item.after);
        if (access) add("access-rule", loosened(item) || item.note === "The opposite of before" ? "error" : "warning", certainty, `${item.note ?? (loosened(item) ? "Needed all of these, now needs any one" : "The rule is different")}${place}`, part, detail);
        else if (item.note === "The opposite of before") add("opposite", "warning", certainty, `The opposite of before${place}`, part, detail);
      } else if ((item.kind === "value" || item.kind === "formula") && item.before !== undefined && item.after !== undefined && /\d/.test(item.before + item.after) && says(MONEY, item.name, item.in) && !seen.has(`${item.name} ${item.in}`)) {
        seen.add(`${item.name} ${item.in}`);
        add("money-value", "warning", certainty, `${item.name ?? item.in} was ${item.before} and is now ${item.after}${item.note ? `. ${item.note}` : ""}`, part, detail);
      }
    }
  }
  // Asked of the files themselves: a comment that silences a tool changes nothing on the map.
  for (const [path, { signals }] of Object.entries(code)) {
    const part = { nodeId: `file:${path}`, path };
    if (signals && !isTest(part)) for (const signal of signals) {
      const place = signal.in ? ` in ${signal.in}` : "";
      if (signal.rule === "guard-removed") add("guard-removed", says(ACCESS, signal.text) ? "error" : "warning", "inferred", `No longer checked${place}`, part, { line: signal.line, earlier: true, before: signal.text, ...reach(signal) });
      else add(signal.rule, signal.rule === "protection-off" ? "error" : signal.rule === "check-silenced" || signal.reason ? "note" : "warning", "inferred", signal.rule === "protection-off" ? `Protection switched off${place}` : signal.rule === "error-hidden" ? `A failure is dropped${place}${signal.reason ? ", with a reason beside it" : ""}` : `Silenced${place}`, part, { line: signal.line, after: signal.text, ...reach(signal) });
    }
  }
  // Read from documents, which are not on the map.
  const GONE = { name: "", route: "The route ", option: "The option ", file: "The file ", command: "The command ", value: "" };
  for (const [path, { stale }] of Object.entries(code)) for (const item of stale ?? []) {
    const place = `${item.path}${item.codeLine ? `, line ${item.codeLine}` : ""}`, again = item.more ? `. ${item.more} more line${item.more === 1 ? " says" : "s say"} the same` : "";
    add("document-behind", item.loose ? "note" : "warning", "inferred", item.what === "value" ? `Says ${item.before}${item.loose ? ", which may be about" : " for"} ${item.name}. In the code it is ${item.after} now (${place})${again}` : `${GONE[item.what]}${item.name} is no longer in the ${item.what === "file" ? "project" : `code. It was in ${place}`}${again}`, { nodeId: `file:${path}`, path }, { line: item.line, says: item.text });
  }
  for (const { parts: own, basis } of request?.beyond ?? []) {
    const names = own.map(part => part.path!), main = own.find(part => !isTest(part)) ?? own[0], others = names.filter(name => name !== main.path);
    add("outside-request", request!.asked.shared ? "note" : "warning", "inferred", `${others.length ? `Changed together with ${others.slice(0, 5).join(", ")}${others.length > 5 ? ` and ${others.length - 5} more` : ""}. ` : ""}Revim found nothing in the change that connects ${others.length ? "them" : "it"} with ${askedAbout(request!.asked)}${request!.asked.shared ? ". Another task was open at the same time, so it may belong to that one" : ""}`, main, { basis });
  }
  for (const item of changeset.requirements) if (item.effect === "check-again" || item.effect === "link-lost") add("confirmed-before", "warning", "confirmed", `${item.title}: ${item.effect === "link-lost" ? "the part it was linked to is gone" : "confirmed for an earlier version"}`, undefined);
  return found.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || (a.path ?? "").localeCompare(b.path ?? "") || (a.line ?? 0) - (b.line ?? 0)).slice(0, MAX_REVIEW);
}

/** What the rules cannot see. Said with every review, also one that found nothing. */
export const REVIEW_LIMIT = "Revim compared the two versions by fixed rules. It does not know whether the request was met, and it cannot see a wrong calculation, a missing feature or a rule that was always missing. No findings does not mean that the change is right.";
export function describeReview(all: ReviewFinding[], options: { limit?: number; /** The map, for what a person set aside. */ document?: Pick<RevimDocument, "project" | "setAside">; asked?: Asked } = {}): string {
  const { limit = 30, document } = options, lines: string[] = [], sorted = document && sortReview(document, all), findings = sorted ? sorted.open.map(item => item.finding) : all, aside = sorted?.aside ?? [];
  const request = options.asked ? [askedText(options.asked), ""] : [];
  if (!all.length) return ["Nothing stood out.", "", ...request, REVIEW_LIMIT].join("\n");
  lines.push(`${findings.length || "No"} thing${findings.length === 1 ? "" : "s"} to look at${aside.length ? `, ${aside.length} set aside by a person` : ""}.`);
  const listed = findings.slice(0, limit);
  for (const level of LEVELS) {
    const list = listed.filter(item => item.level === level);
    if (list.length) lines.push("", `${REVIEW_LEVELS[level]}:`);
    for (const item of list) {
      const rule = REVIEW_RULES[item.rule], where = item.path ? `${item.path}${item.line ? `, line ${item.line}${item.earlier ? " before the change" : ""}` : ""}` : "";
      lines.push("", `  ${rule.title}${where ? ` (${where})` : ""}`, `    ${item.text}${item.certainty === "inferred" ? " (read from the text)" : ""}.`);
      if (item.says !== undefined) lines.push(`    It says: ${item.says}`);
      if (item.before !== undefined) lines.push(`    Before: ${item.before}`);
      if (item.after !== undefined) lines.push(`    Now:    ${item.after}`);
      lines.push(`    Possible effect: ${rule.why}`);
      if (item.users?.length) lines.push(`    Used by ${item.users.slice(0, 3).map(userName).join(", ")}${item.users.length > 3 ? ` and ${item.users.length - 3} more` : ""}.`);
      const { sure, could, more } = outletGroups(item, 3);
      for (const [label, list] of [["Comes out at", sure], ["Could come out at", could]] as const) list.forEach((outlet, at) => lines.push(`    ${at ? "And at" : label} ${outletName(outlet)} (${outlet.path}, line ${outlet.line})${outlet.through.length ? `, through ${wayText(outlet)}` : ""}.`));
      if (more) lines.push(`    ${more} more ${more === 1 ? "address is" : "addresses are"} not listed.`);
      lines.push(`    To check: ${rule.check}${item.tests.length ? ` Tests that reach it: ${item.tests.slice(0, 3).map(id => id.replace(/^file:/, "")).join(", ")}${item.tests.length > 3 ? ` and ${item.tests.length - 3} more` : ""}.` : ""}`, `    If it is wrong: ${rule.fix}`);
      const { state, decision } = document ? reviewState(document, item) : { state: "open" as const };
      if (state === "changed") lines.push(`    ${decision!.statedBy} set this aside for an earlier version of the file, on ${decision!.statedAt.slice(0, 10)}: ${decision!.reason.replace(/\s+/g, " ")}`);
      if (state === "unsigned") lines.push("    The map says that this was set aside. That is not verified here, so it counts as open.");
    }
  }
  if (findings.length > limit) lines.push("", `And ${findings.length - limit} more.`);
  if (aside.length) lines.push("", "Set aside by a person:", ...aside.slice(0, limit).map(({ finding, decision }) => `  ${REVIEW_RULES[finding.rule].title}${finding.path ? ` (${finding.path}${finding.line ? `, line ${finding.line}${finding.earlier ? " before the change" : ""}` : ""})` : ""}\n    ${finding.text}.\n    ${decision!.statedBy}, ${decision!.statedAt.slice(0, 10)}: ${decision!.reason.replace(/\s+/g, " ")}`), ...(aside.length > limit ? [`  And ${aside.length - limit} more.`] : []));
  lines.push("", ...request, REVIEW_LIMIT);
  return lines.join("\n");
}
