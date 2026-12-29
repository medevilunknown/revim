// Reads which lines ran while the tests ran, and says it of the lines that changed. Report text is untrusted data. That a line ran does not mean that a test checks it.
export type LineRange = [from: number, to: number];
/** One file of an imported report. */
export interface FileCoverage {
  path: string;
  /** Digest of the text the report is about. Empty when that text was already gone at the import. */
  digest: string;
  importedAt: string;
  /** Lines the report counts, and those among them that did not run. */
  lines: LineRange[];
  missed: LineRange[];
}
/** What a report says about the changed lines of one file. */
export interface ChangedLines {
  importedAt: string;
  /** The file is not as it was when the report was made, so nothing can be said. */
  outdated?: true;
  /** Changed lines that the report counts. */
  lines: number;
  missed: LineRange[];
  /** Anything in the file ran, changed or not. */
  reached: boolean;
}
export const COVERAGE_LIMIT = 10_000;
const MAX_LINE = 1_000_000;

export function toRanges(lines: Iterable<number>): LineRange[] {
  const ranges: LineRange[] = [];
  for (const line of [...new Set(lines)].sort((a, b) => a - b)) { const last = ranges.at(-1); if (last && last[1] === line - 1) last[1] = line; else ranges.push([line, line]); }
  return ranges;
}
const isRange = (value: unknown): value is LineRange => Array.isArray(value) && value.length === 2 && value.every(item => Number.isInteger(item) && item > 0 && item <= MAX_LINE) && value[0] <= value[1];
export const isRanges = (value: unknown): value is LineRange[] => Array.isArray(value) && value.every(isRange);
/** Records lie in the project, where anything could have written them. */
export const isFileCoverage = (value: unknown): value is FileCoverage => {
  const item = value as FileCoverage | null;
  return typeof item === "object" && item !== null && [item.path, item.digest, item.importedAt].every(part => typeof part === "string") && isRanges(item.lines) && isRanges(item.missed);
};
export const rangesText = (ranges: LineRange[], limit = 6): string => `${ranges.slice(0, limit).map(([from, to]) => from === to ? `${from}` : `${from}–${to}`).join(", ")}${ranges.length > limit ? ` and ${ranges.length - limit} more places` : ""}`;

type Hits = Map<string, Map<number, number>>;
const add = (hits: Hits, path: string, line: number, count: number) => {
  if (!path || !Number.isInteger(line) || line < 1 || line > MAX_LINE || !Number.isFinite(count)) return;
  const file = hits.get(path) ?? new Map<number, number>();
  hits.set(path, file); file.set(line, Math.max(file.get(line) ?? 0, count));
};
export const isLcov = (text: string): boolean => /^SF:/m.test(text) && /^end_of_record\s*$/m.test(text);
export const isCobertura = (text: string): boolean => /^(?:\s|<\?xml[^>]*>|<!--[\s\S]*?-->|<!DOCTYPE[^>[]*>)*<coverage\b[^>]*\bline-rate=/.test(text.slice(0, 5000));

function readLcov(text: string): Hits {
  const hits: Hits = new Map();
  let path = "";
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("SF:")) path = line.slice(3).trim();
    else if (line === "end_of_record") path = "";
    else if (line.startsWith("DA:")) { const [at, count] = line.slice(3).split(","); add(hits, path, Number(at), Number(count)); }
  }
  return hits;
}
/** Paths in it are relative to one of its source folders, so each is tried. */
function readCobertura(text: string, place: (path: string) => string | undefined): Hits {
  const hits: Hits = new Map(), plain = (value: string) => value.replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[name]!);
  const attribute = (tag: string, name: string) => { const found = new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`).exec(tag); return plain(found?.[1] ?? found?.[2] ?? ""); };
  const roots = [...text.matchAll(/<source>([^<]*)<\/source>/g)].slice(0, 20).map(match => plain(match[1].trim()).replace(/[\\/]$/, "")).filter(Boolean);
  let path = "";
  for (const [tag, kind] of text.matchAll(/<(class|line)\b[^>]*>/g)) {
    if (kind === "class") { const name = attribute(tag, "filename"); path = roots.map(root => `${root}/${name}`).find(full => place(full)) ?? name; }
    else add(hits, path, Number(attribute(tag, "number")), Number(attribute(tag, "hits")));
  }
  return hits;
}
/** Lines that ran and did not run, for every file of the report that `place` finds in the project. */
export function readCoverage(text: string, place: (path: string) => string | undefined): { format: string; files: Array<Pick<FileCoverage, "path" | "lines" | "missed">>; omitted: number } | undefined {
  const lcov = isLcov(text);
  if (!lcov && !isCobertura(text)) return undefined;
  const found: Hits = new Map();
  let omitted = 0;
  for (const [given, lines] of lcov ? readLcov(text) : readCobertura(text, place)) {
    const path = place(given);
    if (!path || !found.has(path) && found.size >= COVERAGE_LIMIT) { omitted += 1; continue; }
    for (const [line, count] of lines) add(found, path, line, count);
  }
  return { format: lcov ? "LCOV" : "Cobertura", omitted, files: [...found].map(([path, lines]) => ({ path, lines: toRanges(lines.keys()), missed: toRanges([...lines].filter(([, count]) => count <= 0).map(([line]) => line)) })) };
}

/** Lines of the later text that the earlier one does not have in that place, as git diff counts them. A line that only moved sideways often runs under another condition, so it counts. */
export function changedLines(before: string, after: string): number[] {
  const split = (text: string) => text.split(/\r?\n/).map(line => line.trimEnd());
  const old = split(before), now = split(after);
  let start = 0, oldEnd = old.length, end = now.length;
  while (start < oldEnd && start < end && old[start] === now[start]) start += 1;
  while (oldEnd > start && end > start && old[oldEnd - 1] === now[end - 1]) { oldEnd -= 1; end -= 1; }
  const height = oldEnd - start, width = end - start, changed: number[] = [];
  // Too much to line up: a line that is new anywhere counts, one that only moved does not.
  if (height * width > 9_000_000) { const known = new Set(old.slice(start, oldEnd)); for (let at = start; at < end; at += 1) if (!known.has(now[at])) changed.push(at + 1); return changed; }
  const table = new Uint32Array((height + 1) * (width + 1)), row = width + 1;
  for (let a = height - 1; a >= 0; a -= 1) for (let b = width - 1; b >= 0; b -= 1) table[a * row + b] = old[start + a] === now[start + b] ? table[(a + 1) * row + b + 1] + 1 : Math.max(table[(a + 1) * row + b], table[a * row + b + 1]);
  for (let a = 0, b = 0; b < width;) {
    if (a < height && old[start + a] === now[start + b]) { a += 1; b += 1; }
    else if (a < height && table[(a + 1) * row + b] >= table[a * row + b + 1]) a += 1;
    else { changed.push(start + b + 1); b += 1; }
  }
  return changed;
}

const within = (ranges: LineRange[], line: number): boolean => ranges.some(([from, to]) => line >= from && line <= to);
/** Some tools count every line of a file. A bracket or a comment is nothing that could run. */
const canRun = (line: string): boolean => /[\p{L}\p{N}]/u.test(line) && !/^\s*(?:\/\/|\/\*|\*(?:\s|\/))/.test(line);
/** `digest` is that of `after`. */
export function coverChanges(coverage: FileCoverage, digest: string, before: string | undefined, after: string): ChangedLines {
  const { importedAt, lines: counted, missed: idle } = coverage;
  if (!coverage.digest || coverage.digest !== digest) return { importedAt, outdated: true, lines: 0, missed: [], reached: false };
  const text = after.split(/\r?\n/), changed = (before === undefined ? text.map((_, at) => at + 1) : changedLines(before, after)).filter(line => canRun(text[line - 1]) && within(counted, line));
  const size = (ranges: LineRange[]) => ranges.reduce((sum, [from, to]) => sum + to - from + 1, 0);
  return { importedAt, lines: changed.length, missed: toRanges(changed.filter(line => within(idle, line))), reached: size(counted) > size(idle) };
}
