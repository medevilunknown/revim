// Puts the cells of notebooks on the map, inside their file, with what they need from each other and from the project.
import { CELL, layeredLayout, type RevimClaim, type RevimRelationship } from "@revim/core";
import type { ImportReference, ImportTarget, RevimNode, SourceFacts } from "./facts.js";
import { CARD } from "./hierarchy.js";
import { alwaysThere, type NotebookCell } from "./notebook.js";

/** A notebook with more cells than this is a data dump or a book, and a map of everything helps nobody. */
const MAX_CELLS = 250;
/** Keeps a folder with hundreds of notebooks from crowding the map file. */
const MAX_ALL_CELLS = 1500;
const MAX_NAMES = 6;

type Resolve = (file: string, reference: ImportReference) => ImportTarget[] | "skip";
type Record = (id: string, summary: string, file: string, line: number) => string;
const some = (names: string[], limit = MAX_NAMES) => `${names.slice(0, limit).join(", ")}${names.length > limit ? ` and ${names.length - limit} more` : ""}`;
export const cellId = (file: string, cell: Pick<NotebookCell, "key">) => `cell:${file}#${cell.key}`;

/** What to call a cell that has no comment or heading: what it makes, never its text, which can hold values. */
function titleOf(cell: NotebookCell): string {
  const made = [...cell.defines.keys()].filter(name => !cell.imports.some(item => item.name === name) && !name.startsWith("_")), brought = [...new Set(cell.imports.map(item => item.specifier))];
  return `${cell.number}. ${cell.title ?? (cell.language ? `%%${cell.language}` : made.length ? some(made, 3) : cell.changes.size ? `Changes ${some([...cell.changes.keys()], 3)}` : brought.length ? `Imports ${some(brought, 2)}` : cell.uses.size ? `Uses ${some([...cell.uses.keys()].filter(name => !alwaysThere(name)), 2) || "nothing by name"}` : "Commands")}`;
}

function summaryOf(cell: NotebookCell): string {
  if (cell.language) return `Handed to %%${cell.language}, which Revim does not read.`;
  const made = [...cell.defines.keys()].filter(name => !cell.imports.some(item => item.name === name)), brought = [...new Set(cell.imports.map(item => item.specifier))];
  return [made.length && `Defines ${some(made)}.`, cell.changes.size && `Changes ${some([...cell.changes.keys()])}.`, brought.length && `Imports ${some(brought)}.`].filter(Boolean).join(" ") || (cell.uses.size ? "Uses names from elsewhere and defines none." : "Defines no names.");
}

export function addCells(facts: Map<string, SourceFacts>, nodes: RevimNode[], relationships: RevimRelationship[], resolverOf: (file: string) => Resolve, record: Record): void {
  const known = new Map(nodes.map(node => [node.id, node]));
  let room = MAX_ALL_CELLS;
  for (const [file, { cells }] of facts) {
    if (!cells?.length) continue;
    const parent = known.get(`file:${file}`)!, resolve = resolverOf(file);
    if (cells.length > MAX_CELLS || cells.length > room) {
      (parent.claims ??= []).push({ plane: "detected", certainty: "unknown", text: `Its ${cells.length} cells are not shown one by one, because ${cells.length > MAX_CELLS ? `Revim does that for at most ${MAX_CELLS} cells in a notebook` : `the notebooks of this project hold more than ${MAX_ALL_CELLS}`}.`, evidenceRefs: [] });
      continue;
    }
    room -= cells.length;
    const edges = new Map<string, RevimRelationship & { names: Set<string>; evidenceRefs: string[] }>(), claims = new Map<NotebookCell, RevimClaim[]>();
    const link = (prefix: "cell-import" | "cell-use", source: string, target: string, certainty: "confirmed" | "inferred", name: string, ref: string) => {
      const id = `${prefix}:${source}->${target}`;
      const edge = edges.get(id) ?? { id, source, target, kind: prefix === "cell-import" ? "imports" : "uses", certainty, evidenceRefs: [], names: new Set<string>() };
      edge.names.add(name);
      if (!edge.evidenceRefs.includes(ref) && edge.evidenceRefs.length < MAX_NAMES) edge.evidenceRefs.push(ref);
      edges.set(id, edge);
    };
    const targetsOf = (item: NotebookCell["imports"][number]) => {
      const found = resolve(file, { specifier: item.specifier, line: item.line, ...(item.names ? { names: item.names, takes: item.names } : {}) });
      return found === "skip" ? [] : found.map(target => "file" in target ? `file:${target.file}` : `external:${target.external}`).filter(id => known.has(id) && id !== parent.id);
    };
    const gives = (cell: NotebookCell, name: string) => cell.defines.has(name) || cell.changes.has(name);
    cells.forEach((cell, index) => {
      const id = cellId(file, cell), own: RevimClaim[] = [];
      claims.set(cell, own);
      for (const item of cell.imports) for (const target of targetsOf(item)) link("cell-import", id, target, "confirmed", item.names?.[0] ?? item.specifier, record(`import-site:${file}:${item.line}`, `imports "${item.specifier}"`, file, item.line));
      const early: string[] = [];
      for (const [name, { line, later }] of cell.uses) {
        // The last cell above that sets a name is where its value comes from when the notebook is run from the top.
        const above = cells.slice(0, index).reverse().find(other => gives(other, name)), below = above || alwaysThere(name) ? undefined : cells.slice(index + 1).find(other => other.defines.has(name)), from = above ?? below;
        if (!from) continue;
        if (below && !later && !cells.slice(0, index + 1).some(other => other.opaque)) early.push(name);
        const brought = from.imports.filter(item => item.name === name), place = `cell ${from.number}${below ? ", further down," : ""}`;
        // An import only passes a name on, so what matters is the file or package it stands for.
        const targets = brought.flatMap(targetsOf);
        if (targets.length) for (const target of targets) link("cell-use", id, target, "inferred", name, record(`cell-site:${file}:${line}:${name}`, `uses ${name}, which ${place} imports`, file, line));
        else link("cell-use", id, cellId(file, from), "inferred", name, record(`cell-site:${file}:${line}:${name}`, `uses ${name}, which ${place} ${from.defines.has(name) ? "defines" : "changes"}`, file, line));
      }
      if (early.length) own.push({ plane: "detected", certainty: "inferred", text: `Needs ${some(early)}, which only a later cell defines. Run from top to bottom, this cell would not find ${early.length === 1 ? "it" : "them"}.`, evidenceRefs: early.slice(0, MAX_NAMES).map(name => `cell-site:${file}:${cell.uses.get(name)!.line}:${name}`) });
    });
    const inside = cells.map((cell): RevimNode => {
      const own = claims.get(cell)!, text = cell.documentation;
      if (text) own.push({ plane: "documented", certainty: "confirmed", text: text.text, evidenceRefs: [record(`doc:${file}:${text.line}`, "Text of the notebook", file, text.line)] });
      return {
        id: cellId(file, cell), kind: CELL, title: titleOf(cell), summary: summaryOf(cell), parentId: parent.id, position: { x: 60, y: 60 },
        sources: [{ path: file, ...(cell.line ? { line: cell.line } : {}), fingerprint: cell.fingerprint }], verified: "unknown", ...(own.length ? { claims: own } : {}), tags: ["auto-generated", "cell"]
      };
    });
    const links = [...edges.values()].map(({ names, ...edge }): RevimRelationship => ({ ...edge, label: `${edge.kind} ${some([...names], 3)}` })).sort((a, b) => a.id.localeCompare(b.id));
    const positions = layeredLayout(inside.map(node => ({ id: node.id, ...CARD })), links);
    for (const node of inside) node.position = positions.get(node.id) ?? node.position;
    nodes.push(...inside); relationships.push(...links);
  }
}
