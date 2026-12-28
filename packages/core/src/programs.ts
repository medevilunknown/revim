// Draws one program from what its compiler knows. Anvil, the compiler of Mend, writes this with `anvil graph`.
// The input is untrusted data: it is checked first, and nothing in it is run.
import type { Finding, FindingRun } from "./findings.js";
import type { RevimClaim, RevimDocument, RevimEvidence, RevimNode, RevimRelationship } from "./index.js";
import { layeredLayout } from "./layout.js";
import { hash } from "./vision.js";

/** A function as the compiler sees it. */
export const PROGRAM_FUNCTION = "program:function";
export const PROGRAM_SCHEMA = "anvil-graph/0";
const MAX_FUNCTIONS = 2000, MAX_ERRORS = 500, CARD = { width: 264, height: 196 };

interface Place { line: number }
interface Step extends Place { function: string; reason: string }
interface ProgramFunction extends Place {
  name: string; body: [number, number]; params: Array<{ name: string; type: string }>; result: string | null;
  denies: Array<Place & { effect: string; kept: boolean }>;
  effects: Array<{ effect: string; path: Step[] }>;
  calls: Array<{ callee: string; sites: Place[] }>;
}
interface Program { file: string; functions: ProgramFunction[]; errors: Array<Place & { code: string; message: string; notes: Array<Place & { message: string }> }> }

/** What an effect lets a function do. An effect that a newer compiler adds is shown by its own name. */
const ABILITIES: Record<string, string> = { io: "print", arithmetic: "use checked arithmetic", recursion: "call itself again", copy: "copy a value" };
export const abilityText = (effect: string): string => Object.hasOwn(ABILITIES, effect) ? ABILITIES[effect] : effect;

type Fields = Record<string, unknown>;
const record = (value: unknown): Fields => { if (typeof value !== "object" || value === null || Array.isArray(value)) throw 0; return value as Fields; };
const text = (value: unknown): string => { if (typeof value !== "string" || value.length > 10_000) throw 0; return value; };
const count = (value: unknown): number => { if (!Number.isInteger(value) || Number(value) < 0) throw 0; return Number(value); };
const list = <T>(value: unknown, read: (item: Fields) => T, limit = 100_000): T[] => { if (!Array.isArray(value) || value.length > limit) throw 0; return value.map(item => read(record(item))); };
const line = (item: Fields) => ({ line: Math.max(1, count(item.line)) });

function check(value: unknown): Program {
  const schema = typeof value === "object" && value !== null ? (value as Fields).schema : undefined;
  if (typeof schema === "string" && schema.startsWith("anvil-graph/") && schema !== PROGRAM_SCHEMA) throw new Error(`This graph has the version ${schema}, and Revim reads ${PROGRAM_SCHEMA}. Update the older one of the two`);
  if (schema !== PROGRAM_SCHEMA) throw new Error("This is not a graph from Anvil. Write one with: anvil graph program.mend");
  try {
    const root = record(value);
    const functions = list(root.functions, (item): ProgramFunction => ({
      name: text(item.name), ...line(item), body: [count((item.body as unknown[])[0]), count((item.body as unknown[])[1])],
      params: list(item.params, param => ({ name: text(param.name), type: text(param.type) })), result: item.result === null ? null : text(item.result),
      denies: list(item.denies, deny => ({ effect: text(deny.effect), kept: deny.kept === true, ...line(deny) })),
      effects: list(item.effects, effect => ({ effect: text(effect.effect), path: list(effect.path, step => ({ function: text(step.function), reason: text(step.reason), ...line(step) })) })),
      calls: list(item.calls, call => ({ callee: text(call.callee), sites: list(call.sites, line) }))
    }), MAX_FUNCTIONS);
    const names = new Set(functions.map(item => item.name));
    if (names.size !== functions.length || functions.some(item => [...item.calls.map(call => call.callee), ...item.effects.flatMap(effect => effect.path.map(step => step.function))].some(name => !names.has(name)))) throw 0;
    const errors = list(root.errors, error => ({ code: text(error.code), message: text(error.message), ...line(error), notes: list(error.notes, note => ({ message: text(note.message), ...line(note) })) }), MAX_ERRORS);
    return { file: text(root.file), functions, errors };
  } catch { throw new Error(`This graph from Anvil is damaged or has more than ${MAX_FUNCTIONS} functions`); }
}

/**
 * The map of one program: a part for each function, a wire for each call, and what the compiler proved about them.
 * Broken contracts come back as findings on the functions involved. `source` is the program itself. With it, a later
 * comparison can also tell that the code of a function changed.
 */
export function readProgram(value: unknown, source?: string): { document: RevimDocument; findings: FindingRun[] } {
  const program = check(value), { file } = program;
  const idOf = (name: string) => `function:${name}`;
  const evidence = new Map<string, RevimEvidence>();
  const prove = (summary: string, at: number) => {
    const id = `anvil:${at}:${summary}`;
    evidence.set(id, { id, kind: "source", summary, source: { path: file, line: at } });
    return id;
  };
  const bytes = source === undefined ? undefined : new TextEncoder().encode(source);
  const codeOf = ({ body }: ProgramFunction) => bytes && hash(new TextDecoder().decode(bytes.slice(...body)));

  // Calls that lie on the way from a broken promise to what breaks it.
  const leads = new Map<string, Set<string>>();
  const nodes = program.functions.map((item): RevimNode => {
    const claims: RevimClaim[] = item.effects.map(({ effect, path }) => ({
      plane: "detected", certainty: "confirmed", text: `Can ${abilityText(effect)}: ${path.map(step => step.reason).join(", ")}.`, evidenceRefs: path.map(step => prove(step.reason, step.line))
    }));
    for (const { effect, kept, line: at } of item.denies) {
      const path = kept ? [] : item.effects.find(found => found.effect === effect)?.path ?? [];
      path.slice(1).forEach((step, position) => { const key = `${path[position].function}\n${step.function}`; leads.set(key, (leads.get(key) ?? new Set()).add(effect)); });
      claims.unshift({
        plane: kept ? "detected" : "desired", certainty: "confirmed",
        text: kept ? `Promises no ${effect}, and the compiler checked it.` : `Promises no ${effect}, but can reach it: ${path.map(step => step.reason).join(", ")}.`,
        evidenceRefs: [prove(`${item.name} denies ${effect}`, at), ...path.map(step => prove(step.reason, step.line))]
      });
    }
    const signature = `(${item.params.map(param => `${param.name}: ${param.type}`).join(", ")})${item.result === null ? "" : ` -> ${item.result}`}.`;
    const able = item.effects.map(found => abilityText(found.effect)).join(", "), promised = item.denies.map(found => found.effect).join(", ");
    const fingerprint = codeOf(item);
    return {
      id: idOf(item.name), kind: PROGRAM_FUNCTION, title: item.name, summary: `${signature} ${able ? `Can ${able}.` : "No effects."}${promised ? ` Promises: no ${promised}.` : ""}`,
      position: { x: 0, y: 0 }, sources: [{ path: file, line: item.line, symbol: item.name, ...(fingerprint ? { fingerprint } : {}) }], verified: "unknown", ...(claims.length ? { claims } : {}),
      tags: ["auto-generated", ...item.effects.map(found => `effect:${found.effect}`), ...item.denies.map(found => `${found.kept ? "promise" : "broken-promise"}:${found.effect}`)]
    };
  });
  const relationships = program.functions.flatMap(item => item.calls.map(({ callee, sites }): RevimRelationship => {
    const effects = leads.get(`${item.name}\n${callee}`);
    return {
      id: `calls:${item.name}->${callee}`, source: idOf(item.name), target: idOf(callee), kind: "calls", label: effects ? `calls, leads to ${[...effects].join(", ")}` : "calls",
      certainty: "confirmed", evidenceRefs: [...new Set(sites.map(site => prove(`${item.name} calls ${callee}`, site.line)))]
    };
  }));
  const positions = layeredLayout(nodes.map(node => ({ id: node.id, ...CARD })), relationships);
  for (const node of nodes) node.position = positions.get(node.id)!;

  // An error stands at the contract, which is above its function, and each note where the step is.
  const ends = program.functions.flatMap(item => item.denies.map(deny => [`${deny.line}\n${item.name} denies ${deny.effect} but can reach it`, { item, path: item.effects.find(found => found.effect === deny.effect)?.path ?? [] }] as const));
  const promises = new Map<string, (typeof ends)[number][1]>(ends), results: Finding[] = [];
  const add = (name: string, level: Finding["level"], message: string, at: number, owner: string | undefined) => results.push({ id: `finding-1-${results.length + 1}`, name, level, text: message, path: file, line: at, ...(owner ? { nodeId: idOf(owner) } : {}) });
  for (const error of program.errors) {
    const promise = promises.get(`${error.line}\n${error.message}`);
    add(error.code, "error", error.message, error.line, promise?.item.name);
    error.notes.forEach((note, position) => add(error.code, "warning", note.message, note.line, promise?.path[position]?.function));
  }
  const now = new Date().toISOString();
  return {
    document: { schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0", project: { name: file.slice(file.lastIndexOf("/") + 1) }, nodes, relationships, evidence: [...evidence.values()], views: [], annotations: [] },
    findings: results.length ? [{ id: `run-${Date.parse(now)}-1`, tool: "Anvil", kind: "scan", importedAt: now, findings: results, omitted: 0 }] : []
  };
}
