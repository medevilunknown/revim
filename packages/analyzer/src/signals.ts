// Finds places where a later version refuses less, hides more or checks less than the earlier one. Text only; nothing is executed.
import { redact, type CodeSignal } from "@revim/core";
import type { Masking } from "./facts.js";
import { cut, flatten, secretText } from "./pieces.js";

type Rule = CodeSignal["rule"];
interface Seen { rule: Rule; /** Equal for the same thing on another line. */ key: string; line: number; /** What stands before it, to tell equal ones apart. */ near: string; text: string; in?: string; /** A reason is written beside it. */ reason?: true }

/** A setting that turns a protection off. Each is named by the library or tool that has it. */
const OPEN = new RegExp([
  String.raw`\brejectUnauthorized["']?\s*[:=]\s*false\b`, String.raw`\bNODE_TLS_REJECT_UNAUTHORIZED\b["'\]]*\s*[:=]\s*["']?0`, String.raw`\bstrictSSL["']?\s*[:=]\s*false\b`,
  String.raw`\bverify\s*=\s*False\b`, String.raw`\bverify_ssl\s*=\s*False\b`, String.raw`\bcheck_hostname\s*=\s*False\b`, String.raw`\bCERT_NONE\b`, String.raw`\b_create_unverified_context\b`, String.raw`@csrf_exempt\b`,
  String.raw`\bInsecureSkipVerify\s*[:=]\s*true\b`, String.raw`\bdanger_accept_invalid_(?:certs|hostnames)\(\s*true`, String.raw`\bcsrf\(?\)?\s*\.\s*disable\(`, String.raw`\bcsrf\s*\(\s*\w+\s*->\s*\w+\.disable\(`,
  String.raw`\bNoopHostnameVerifier\b`, String.raw`\bDangerousAcceptAnyServerCertificateValidator\b`, String.raw`\bVERIFY_NONE\b`, String.raw`\bCURLOPT_SSL_VERIFYPEER\b\s*(?:,|=>)\s*(?:false|0)\b`, String.raw`\bignoreExpiration["']?\s*:\s*true\b`,
  String.raw`\bDISABLE\s+ROW\s+LEVEL\s+SECURITY\b`, String.raw`\bbadCertificateCallback\s*=\s*\([^)]*\)\s*=>\s*true\b`
].join("|"), "g");
/** Words in a comment that make a linter, compiler, scanner or coverage tool look away. */
const SILENT_COMMENT = /\beslint-disable(?:-next-line|-line)?\b|@ts-(?:ignore|nocheck|expect-error)\b|\bbiome-ignore\b|\boxlint-disable\b|\bnoqa\b|\btype:\s*ignore\b|\bpyright:\s*ignore\b|\bpylint:\s*disable\b|\bnosec\b|\bnolint\b|\bNOSONAR\b|\bnosemgrep\b|\bnoinspection\b|\b(?:istanbul|c8|v8)\s+ignore\b|\bpragma:\s*no cover\b|\brubocop:disable\b|\bphpcs:(?:ignore|disable)\b|@phpstan-ignore\b|\bignore_for_file:|^\/\/\s*ignore:/g;
const SILENT_CODE = /@SuppressWarnings\b|@Suppress\(|#!?\[allow\(|#pragma\s+warning\s+disable\b/g, ANNOTATED = /\.(?:java|kts?|scala|rs|cs|c|cc|cpp|h|hpp)$/i;
/** An error that is caught and dropped, or a step whose failure no longer counts. */
const HIDDEN = [/\bcatch\s{0,50}(?:\([^)]{0,200}\)\s{0,50})?\{\s*\}/g, /\.catch\(\s*(?:\(\s*\w*\s*\)|\w+)\s*=>\s*\{\s*\}\s*\)/g, /^[ \t]*except\b[^\n:]*:\s*(?:pass|\.\.\.)[ \t]*$/gm, /^[ \t]*rescue\b[^\n]*\n\s*(?:nil\s*\n\s*)?end\b/gm];
const HIDDEN_STEP = /\|\|\s*(?:true|:)(?=\s*(?:$|["'#;)]))|\bcontinue-on-error:\s*true\b|^\s*set\s+\+e\b/gm;
const SHELL = /\.(?:sh|bash|zsh|ya?ml)$|(?:^|\/)(?:Makefile|Dockerfile)$/i;

const ASKS = /^(?:\}\s*)?(?:else\s+)?(?:if|unless|guard)\b\s*(?:let\b.*,)?(.*)$/;
/** Leaving with a refusal. A plain `return` is an early exit, not necessarily a check. */
const REFUSES = /^(?:throw|raise|panic!?|abort|bail!|ensure!|reject|die|exit|process\.exit|sys\.exit|os\.Exit|log\.Fatal\w*)\b|^return\b.*(?:\b(?:4\d\d|errors?|err\w*|Err\w*|fail(?:ed|ure)?|false|False|forbidden|unauthori[sz]ed|denied|invalid)\b|Error\b|Exception\b|Err\(|reject\()|^(?:\w+\.)*(?:res|resp|response|reply|ctx|c|w|http)\b.*\b(?:40[0139]|422|Forbidden|Unauthorized|BadRequest|StatusForbidden|StatusUnauthorized|StatusBadRequest)\b/;
/** A call on a line of its own whose name says that it checks or cleans something. */
const CHECKING = /^(?:await\s+|yield\s+)?(?:[\w$]+(?:\.|::|->))*((?:validate|verify|authori[sz]e|authenticate|requires?[A-Z_]|ensure[A-Z_]|assert[A-Z_]|check[A-Z_]|saniti[sz]e)[\w$]*)\s*\(.*\)\s*[;?]*$/;
const GUARDED = /^@((?:\w+\.)*(?:login_required|permission_required|user_passes_test|requires?_\w+|authenticated|PreAuthorize|Secured|RolesAllowed|Authorize|UseGuards|Valid|Validated)\b.*)$|^\[(Authorize\b.*)\]$/;
const HEADER = /\b(?:function|def|func|fn|fun|sub)\s+(?:\([^)]*\)\s*)?([\w$]+)|\b([\w$]+)\s*[:=]\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|\w+\s*=>)|^(?:(?:public|private|protected|internal|static|async|override|final|export|suspend)\s+)*(?:[\w<>[\],.?]+\s+)?([\w$]+)\s*\([^;]*\)\s*(?::[^{]+|throws [^{]+|->[^{]+)?\{\s*$/;
/** A longer line was written by a program. Looking inside it could take very long and tells a reader nothing. */
const MAX_LINE = 1000, MAX_ASKED = 100;
const NOT_NAMES = new Set(["if", "for", "while", "switch", "catch", "return", "else", "with", "match", "do", "try"]);

/** The same text with comments blanked, at the same offsets. Text in quotes stays. */
function withoutComments(content: string, style: Masking): string {
  const quotes = [...(style.triple ?? []), ...style.quotes];
  let result = "", at = 0;
  while (at < content.length) {
    let stop = -1, blank = false;
    const quote = quotes.find(token => content.startsWith(token, at));
    if (style.block && content.startsWith(style.block[0], at)) { const end = content.indexOf(style.block[1], at + style.block[0].length); stop = end < 0 ? content.length : end + style.block[1].length; blank = true; }
    else if (style.line.some(token => content.startsWith(token, at) && !(token === "#" && /[\w$]/.test(content[at - 1] ?? "")))) { const end = content.indexOf("\n", at); stop = end < 0 ? content.length : end; blank = true; }
    else if (quote) { stop = at + quote.length; while (stop < content.length && !content.startsWith(quote, stop) && (quote.length > 1 || quote === "`" || content[stop] !== "\n")) stop += content[stop] === "\\" ? 2 : 1; stop = Math.min(content.length, stop + quote.length); }
    if (stop < 0) { result += content[at]; at += 1; continue; }
    const part = content.slice(at, stop);
    result += blank ? part.replace(/[^\n]/g, " ") : part; at = stop;
  }
  return result;
}

const shown = (text: string) => /[\w+/=-]{24,}/.test(text) && text.split(/[^\w+/=-]+/).some(secretText) ? "[hidden]" : cut(redact(text).text);
function read(content: string, style: Masking, path: string): Seen[] {
  const code = withoutComments(content, style), lines = code.split("\n"), raw = content.split("\n"), found: Seen[] = [];
  const starts = [0]; for (const line of lines) starts.push(starts[starts.length - 1] + line.length + 1);
  const lineAt = (offset: number) => { let low = 0, high = lines.length - 1; while (low < high) { const middle = low + high + 1 >> 1; if (starts[middle] <= offset) low = middle; else high = middle - 1; } return low; };
  const indent = (line: string) => line.length - line.trimStart().length;
  /** The function around a line, by indentation. */
  const around = (at: number): string | undefined => {
    let depth = indent(lines[at]);
    for (let up = at - 1; up >= 0 && depth > 0; up -= 1) {
      if (!lines[up].trim() || lines[up].length > MAX_LINE || indent(lines[up]) >= depth) continue;
      depth = indent(lines[up]);
      const match = HEADER.exec(lines[up].trim()), name = match?.[1] ?? match?.[2] ?? match?.[3];
      if (name && !NOT_NAMES.has(name)) return name;
    }
    return undefined;
  };
  const nearby = (at: number) => { const before: string[] = []; for (let up = at - 1; up >= 0 && before.length < 2; up -= 1) if (lines[up].trim()) before.push(lines[up].trim()); return before.join("\n"); };
  const add = (rule: Rule, at: number, key: string, text: string, reason = false) => { const place = around(at); found.push({ rule, key: `${rule} ${flatten(key)}`, line: at + 1, near: nearby(at), text: shown(text), ...(place ? { in: place } : {}), ...(reason ? { reason: true } : {}) }); };
  /** A pattern inside quotes is data, for example in a linter's own source. */
  const quoted = (offset: number) => { const at = lineAt(offset), before = code.slice(starts[at], offset); if (lines[at].length > MAX_LINE) return true; return (["\"", "'", "`"]).some(mark => before.split(mark).length % 2 === 0 && !/[:=[(]\s*["']$/.test(before)); };
  const scan = (pattern: RegExp, text: string, use: (match: RegExpExecArray) => void) => { pattern.lastIndex = 0; for (let match = pattern.exec(text); match; match = pattern.exec(text)) { use(match); if (!match[0]) pattern.lastIndex += 1; } };
  scan(OPEN, code, match => { if (!quoted(match.index)) { const at = lineAt(match.index); add("protection-off", at, match[0], lines[at].trim()); } });
  scan(SILENT_COMMENT, content, match => { const at = lineAt(match.index); if (raw[at].length > MAX_LINE || code.slice(match.index, match.index + match[0].length).trim()) return; add("check-silenced", at, raw[at].slice(match.index - starts[at]), raw[at].slice(match.index - starts[at]).replace(/\s*(?:\*\/|-->)\s*$/, "")); });
  if (ANNOTATED.test(path)) scan(SILENT_CODE, code, match => { if (!quoted(match.index)) { const at = lineAt(match.index); add("check-silenced", at, lines[at], lines[at].trim()); } });
  for (const pattern of HIDDEN) scan(pattern, code, match => { if (quoted(match.index)) return; const at = lineAt(match.index + match[0].length - match[0].trimStart().length), there = content.slice(match.index, match.index + match[0].length); add("error-hidden", at, `${around(at) ?? ""} ${match[0]}`, match[0].trim(), there !== match[0]); });
  if (SHELL.test(path)) scan(HIDDEN_STEP, code, match => { const at = lineAt(match.index); add("error-hidden", at, lines[at], lines[at].trim()); });
  lines.forEach((line, at) => {
    if (line.length > MAX_LINE) return;
    const text = line.trim(), asks = ASKS.exec(text);
    if (asks) {
      const next = lines.slice(at + 1, at + 4).map(item => item.trim()).filter(Boolean)[0] ?? "", exit = REFUSES.test(next) ? next : undefined;
      const same = /^\(?.*?\)\s*\{?\s*((?:throw|return|reject|panic|abort|res|reply)\b.*)$/.exec(asks[1])?.[1] ?? /:\s*((?:raise|return)\b.*)$/.exec(asks[1])?.[1];
      const refusal = same ? REFUSES.test(same) ? same : undefined : exit;
      // In Go, `if err != nil` hands an error on. It is not a rule of the program.
      if (refusal && !/^\(?\s*err\w*\s*(?:!=|:=)/.test(asks[1]) && !/;\s*err\w*\s*!=\s*nil/.test(asks[1])) {
        const rule = flatten(same ? asks[1].slice(0, asks[1].lastIndexOf(same)) : asks[1]).replace(/\s*(?:[:{]|then)\s*$/, "").replace(/^\((.*)\)$/, "$1");
        add("guard-removed", at, rule, same ? text : `${text} ${refusal}`);
      }
    } else if (CHECKING.test(text) || GUARDED.test(text)) add("guard-removed", at, text.replace(/;$/, ""), text);
  });
  return found;
}

export interface SignalInput { path: string; before?: string; after?: string; style: Masking }
/** What a change set adds or takes away, by the path in the later version. Something that only moved, also to another file, is not in it. */
export function signalsOf(files: SignalInput[]): Map<string, CodeSignal[]> {
  const result = new Map<string, CodeSignal[]>(), came = new Map<string, number>(), gone = new Map<string, number>();
  const count = (map: Map<string, number>, key: string, by = 1) => map.set(key, (map.get(key) ?? 0) + by);
  const read2 = files.map(file => ({ ...file, old: file.before === undefined ? [] : read(file.before, file.style, file.path), now: file.after === undefined ? [] : read(file.after, file.style, file.path) }));
  const without = (list: Seen[], other: Seen[]) => {
    // Of several equal ones, those with the same lines before them are the same, so that the new one is named and not an old one.
    const near = new Map<string, number>(), rest = new Map<string, number>();
    for (const item of other) { count(near, `${item.key}\n${item.near}`); count(rest, item.key); }
    const unlike = list.filter(item => { const key = `${item.key}\n${item.near}`, left = near.get(key) ?? 0; if (!left) return true; near.set(key, left - 1); count(rest, item.key, -1); return false; });
    return unlike.filter(item => { const left = rest.get(item.key) ?? 0; if (left > 0) rest.set(item.key, left - 1); return left <= 0; });
  };
  const differences = read2.map(file => ({ file, added: without(file.now, file.old), removed: without(file.old, file.now) }));
  for (const { added, removed } of differences) { for (const item of added) count(came, item.key); for (const item of removed) count(gone, item.key); }
  const moved = (map: Map<string, number>, key: string) => { const left = map.get(key) ?? 0; if (left) map.set(key, left - 1); return left > 0; };
  const pack = (text: string | undefined) => (text ?? "").replace(/\s+/g, ""), old = differences.map(({ file }) => pack(file.before)), now = differences.map(({ file }) => pack(file.after));
  const times = (texts: string[], part: string) => texts.reduce((sum, text) => sum + text.split(part).length - 1, 0);
  // In a very large change, only the file itself is asked whether a check still stands in it.
  const large = differences.reduce((sum, { removed }) => sum + removed.length, 0) > MAX_ASKED;
  for (const [place, { file, added, removed }] of differences.entries()) {
    if (file.after === undefined) continue;
    const list: CodeSignal[] = [];
    for (const item of added) if (item.rule !== "guard-removed" && !moved(gone, item.key)) list.push({ rule: item.rule, line: item.line, text: item.text, ...(item.in ? { in: item.in } : {}), ...(item.reason ? { reason: true } : {}) });
    // A check in the same function that is new now is the earlier one with another rule. The comparison of conditions tells about that.
    const instead = new Map<string, number>(); for (const item of added) if (item.rule === "guard-removed") count(instead, item.in ?? "");
    for (const item of removed) {
      if (item.rule !== "guard-removed" || moved(came, item.key)) continue;
      // The function went with its checks, or the same rule now stands in another form.
      if (item.in && !new RegExp(`(?<![\\w$])${item.in.replace(/\$/g, "\\$")}(?![\\w$])`).test(file.after)) continue;
      if (moved(instead, item.in ?? "")) continue;
      const rule = item.key.slice("guard-removed ".length).replace(/\s+/g, "");
      if (large ? times([now[place]], rule) >= times([old[place]], rule) : times(now, rule) >= times(old, rule)) continue;
      list.push({ rule: item.rule, line: item.line, text: item.text, ...(item.in ? { in: item.in } : {}) });
    }
    if (list.length) result.set(file.path, list.sort((a, b) => a.line - b.line).slice(0, 40));
  }
  return result;
}
