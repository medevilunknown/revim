// What a map lacks, in words, and the whole map as short text for people and language models.
import { CELL } from "./follow.js";
import { GraphIndex } from "./graph.js";
import type { RevimCoverage, RevimDocument, RevimNode } from "./index.js";

/** Marks a source file that holds tests of its own code. */
export const OWN_TESTS = "own-tests";
/** Opens the claim that explains why a file has no connections. */
export const UNCONNECTED = "Not connected to anything on the map.";
export const unconnectedReason = (node: RevimNode): string | undefined => node.tags?.includes("unconnected") ? node.claims?.find(claim => claim.text.startsWith(UNCONNECTED))?.text.slice(UNCONNECTED.length).trim() : undefined;

const files = (count: number) => `${count.toLocaleString("en")} ${count === 1 ? "file" : "files"}`;
const list = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0] ?? "";
/** The warning a reader needs before trusting the map, or nothing when all code was read. */
export function coverageWarning(coverage: RevimCoverage | undefined): string | undefined {
  const cut = coverage?.limit ? `Only the first ${coverage.limit.toLocaleString("en")} source files were read; the rest are missing.` : undefined;
  if (!coverage?.notRead.length) return cut && `This map is incomplete. ${cut}`;
  const total = coverage.notRead.reduce((sum, item) => sum + item.files, 0);
  return `This map is incomplete. ${files(total)} ${total === 1 ? "is" : "are"} missing because Revim cannot read ${list(coverage.notRead.slice(0, 5).map(item => `${item.language} (${item.files.toLocaleString("en")})`))}${coverage.notRead.length > 5 ? " and other languages" : ""}.${cut ? ` ${cut}` : ""}`;
}
export function coverageSummary(document: RevimDocument): string[] {
  const { coverage } = document, alone = document.nodes.filter(node => node.tags?.includes("unconnected")), of = (reason: string) => alone.filter(node => node.tags!.includes(`unconnected:${reason}`)).length;
  const parts = [[of("expected"), "as expected"], [of("unresolved"), "because something they name was not found"], [of("unclear"), "for no clear reason, so they may be unused"]].filter(([count]) => count).map(([count, why]) => `${count} ${why}`);
  return [
    ...(coverage ? [`Read ${list(coverage.read.map(item => `${item.files.toLocaleString("en")} ${item.language}`))} ${coverage.read.length === 1 && coverage.read[0].files === 1 ? "file" : "files"}.`] : []),
    ...(coverage?.read.some(item => item.links === false) ? [`Links between files are not followed for ${list(coverage.read.filter(item => item.links === false).map(item => item.language))}.`] : []),
    ...(coverage?.generated ? [`Left out ${files(coverage.generated)} written by tools, such as minified or generated code.`] : []),
    ...(alone.length ? [`${files(alone.length)} ${alone.length === 1 ? "has" : "have"} no connections: ${list(parts)}.`] : [])
  ];
}

export interface OutlineOptions { /** Only this part and what it holds. */ scopeId?: string }
/** One line for each file with what it uses. Leaves out positions, evidence and fingerprints, which is most of a map's size. */
export function outlineMap(document: RevimDocument, options: OutlineOptions = {}): string {
  const index = new GraphIndex(document), lines: string[] = [];
  const nameOf = (node: RevimNode) => node.presentation?.title || node.title;
  const clean = (text: string) => text.replace(/\s+/g, " ").trim();
  const place = (id: string) => { const node = index.nodes.get(id)!; return node.kind === "external" || node.kind === CELL || node.tags?.includes("table") ? nameOf(node) : node.sources?.[0]?.path ?? nameOf(node); };
  const visit = (node: RevimNode, depth: number): void => {
    const children = index.children(node.id), indent = "  ".repeat(depth);
    if (node.id === "group:external") return; // Named where they are used.
    const summary = clean(node.presentation?.summary ?? node.summary ?? ""), file = node.kind === CELL ? undefined : node.sources?.[0]?.path, title = nameOf(node), group = children.length > 0 && !node.tags?.includes("source-file");
    lines.push(`${indent}${group ? "# " : "- "}${group || !file || node.tags?.includes("table") ? title : file}${!group && file && !node.tags?.includes("table") && !file.endsWith(title) ? ` [${title}]` : ""}${summary ? `: ${summary}` : ""}`);
    const links = new Map<string, string[]>();
    for (const edge of index.outgoing(node.id)) if (!edge.id.startsWith("group-dependency:")) { const kind = `${edge.kind.replace(/^\w+:/, "")}${edge.certainty === "confirmed" ? "" : "?"}`; links.set(kind, [...(links.get(kind) ?? []), place(edge.target)]); }
    for (const [kind, targets] of links) lines.push(`${indent}  ${kind}: ${[...new Set(targets)].join(", ")}`);
    for (const child of children) visit(child, depth + 1);
  };
  if (options.scopeId) { const node = index.nodes.get(options.scopeId); if (!node) throw new Error(`No part has the id ${options.scopeId}`); visit(node, 0); }
  else for (const node of index.children(null)) visit(node, 0);
  return [clean(document.project.name), ...(coverageWarning(document.coverage) ? [coverageWarning(document.coverage)!] : []), ...(options.scopeId ? [] : coverageSummary(document)), "A question mark after a link means that Revim inferred it.", "", ...lines].join("\n");
}
