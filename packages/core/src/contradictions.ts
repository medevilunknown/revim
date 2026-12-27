// Finds statements that cannot both be true: within one answer, against the map, and against earlier answers.
// It works on fixed sentence patterns and exact names, without a model, so it misses much but rarely raises a false alarm.
import { GraphIndex } from "./graph.js";
import type { RevimCertainty, RevimDocument } from "./index.js";

export interface Statement { text: string; certainty?: RevimCertainty; nodeIds?: string[]; relationshipIds?: string[] }
export interface Contradiction { text: string;
  /** Positions of the statements involved. */
  statements: number[] }
export interface ContradictionOptions { earlier?: string[]; edits?: unknown[];
  /** Off when the code has just been changed and the map may lag behind. */
  againstMap?: boolean }

interface Fact { from: string; to: string; holds: boolean;
  /** "Not directly" and "indirectly" can both be true. */
  how: string; said: string; at: number }
interface Empty { id: string; side: "users" | "needs"; said: string; at: number }
interface Count { key: string; value: number; said: string; at: number }

const MAX = 8;
const VERB = "(?:(?:depends?|relies|rely)(?: directly| indirectly)? on|uses?|imports?|calls?|needs?|requires?)";
const HOW = "(?:(?:also|only|still|directly|indirectly) )*";
// A sentence about what might be, was or should be says nothing about what is.
const NOT_A_FACT = /\b(?:if|would|could|should|might|may|can|will|planned|propose[ds]?|suggest\w*|no longer|used to|previously|earlier|before|instead|unless|whether)\b|\?$/i;
const CORRECTS = /\b(?:earlier|previous(?:ly)?|correct(?:ion|ed|ing)?|mistaken?|was wrong|has changed|no longer|since then)\b/i;
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const quote = (value: string) => `“${value.length > 220 ? `${value.slice(0, 219)}…` : value}”`;

function reader(index: GraphIndex, texts: string[]) {
  const ids = new Map<string, string | null>(), all = texts.join("\n");
  for (const node of index.nodes.values()) for (const name of new Set([node.title, node.presentation?.title])) {
    // A name that several parts share does not say which one is meant.
    if (name && name.length > 1 && all.includes(name)) ids.set(name, ids.has(name) && ids.get(name) !== node.id ? null : node.id);
  }
  const names = [...ids.keys()].sort((a, b) => b.length - a.length);
  if (!names.length) return () => ({ facts: [], empties: [], counts: [] });
  const name = `(?:[Tt]he )?["'\`“]?(?<![\\w./-])(?:${names.map(escape).join("|")})(?![\\w/-]|\\.\\w)["'\`”]?(?: (?:module|file|part|package|component|system|group))?`;
  const list = `${name}(?:(?:, (?:and |or )?| and | or )${name})*`, any = new RegExp(`(?<![\\w./-])(?:${names.map(escape).join("|")})(?![\\w/-]|\\.\\w)`, "g");
  const named = (part: string) => [...part.matchAll(any)].flatMap(match => ids.get(match[0]) ?? []);
  const patterns = {
    does: new RegExp(`(${name}) ${HOW}${VERB} ${HOW}(${list})`, "g"),
    not: new RegExp(`(${name}) (?:does not|doesn['’]t|do not|don['’]t|never) ${HOW}${VERB} ${HOW}(${list})`, "g"),
    by: new RegExp(`(${name}) (?:is|are) (not |never )?${HOW}(?:used|imported|called|needed|required) ${HOW}by (${list})`, "g"),
    unused: new RegExp(`(?:\\b(?:[Nn]othing|[Nn]o (?:part|node|file|module|component)s?) (?:here |on (?:this|the) map |in (?:this|the) project )?${HOW}${VERB} (${name})|(${name}) (?:is|are) (?:not used|unused|never used|not imported)(?: by anything| anywhere)?)(?=[.,;]|$)`, "g"),
    leaf: new RegExp(`(${name}) (?:has no (?:outgoing |recorded )*dependencies|does not (?:depend|rely) on anything|(?:depends|relies) on nothing|uses nothing)(?=[.,;]|$)`, "g"),
    count: new RegExp(`\\b(\\d+) (?:parts?|nodes?|files?|modules?|components?) ${HOW}${VERB} ${HOW}(${name})`, "g")
  };
  return (text: string, at: number) => {
    const facts: Fact[] = [], empties: Empty[] = [], counts: Count[] = [];
    for (const said of text.split(/(?<=[.!?])\s+|\n+/).map(item => item.trim())) {
      if (!said || NOT_A_FACT.test(said)) continue;
      const how = /\b(?:in)?directly\b/i.exec(said)?.[0].toLowerCase() ?? "";
      const add = (from: string, to: string, holds: boolean) => { if (from !== to) facts.push({ from, to, holds, how, said, at }); };
      for (const [, from, to] of said.matchAll(patterns.does)) for (const a of named(from)) for (const b of named(to)) add(a, b, true);
      for (const [, from, to] of said.matchAll(patterns.not)) for (const a of named(from)) for (const b of named(to)) add(a, b, false);
      for (const [, to, not, from] of said.matchAll(patterns.by)) for (const b of named(to)) for (const a of named(from)) add(a, b, !not);
      for (const [, one, other] of said.matchAll(patterns.unused)) for (const id of named(one ?? other)) empties.push({ id, side: "users", said, at });
      for (const [, one] of said.matchAll(patterns.leaf)) for (const id of named(one)) empties.push({ id, side: "needs", said, at });
      for (const [, value, one] of said.matchAll(patterns.count)) for (const id of named(one)) counts.push({ key: `${id} ${how}`, value: Number(value), said, at });
    }
    return { facts, empties, counts };
  };
}

/** Changes that cannot all be meant. */
function editConflicts(edits: unknown[]): string[] {
  const found: string[] = [], values = new Map<string, string>(), removed = new Set<string>(), used = new Set<string>();
  for (const raw of edits) {
    if (typeof raw !== "object" || raw === null) continue;
    const { op, id, ...fields } = raw as Record<string, unknown>;
    if (op === "remove_node" && typeof id === "string") { removed.add(id); continue; }
    for (const value of [id, fields.source, fields.target, fields.parentId]) if (typeof value === "string") used.add(value);
    if (typeof id !== "string" || !["update_node", "update_requirement", "check_criterion"].includes(String(op))) continue;
    for (const [field, value] of Object.entries(op === "check_criterion" ? { [`result of ${String(fields.criterionId)}`]: fields.result } : fields)) {
      const key = `${id}\n${field}`, next = JSON.stringify(value);
      if (values.has(key) && values.get(key) !== next) found.push(`The suggested changes set the ${field} of ${id} twice, to ${values.get(key)} and to ${next}.`);
      values.set(key, next);
    }
  }
  for (const id of removed) if (used.has(id)) found.push(`The suggested changes remove ${id} and also change or use it.`);
  return found;
}

export function findContradictions(document: RevimDocument, statements: Statement[], { earlier = [], edits = [], againstMap = true }: ContradictionOptions = {}): Contradiction[] {
  const index = new GraphIndex(document), found = new Map<string, Contradiction>();
  const add = (text: string, ...at: number[]) => { if (!found.has(text)) found.set(text, { text, statements: [...new Set(at)] }); };
  const read = reader(index, [...statements.map(item => item.text), ...earlier]);
  const nameOf = (id: string) => { const node = index.nodes.get(id)!; return node.presentation?.title ?? node.title; };
  const within = (id: string, group: string) => index.lineage(id).includes(group);
  const nested = (a: string, b: string) => within(a, b) || within(b, a);
  const real = document.relationships.filter(edge => edge.kind !== "contains" && edge.certainty !== "proposed");
  const sure = real.filter(edge => edge.certainty === "confirmed");
  const link = (edges: typeof real, from: string, to: string) => edges.some(edge => within(edge.source, from) && within(edge.target, to));

  const parts = statements.map((item, at) => item.certainty === "proposed" ? { facts: [], empties: [], counts: [] } : read(item.text, at));
  const facts = parts.flatMap(part => part.facts), empties = parts.flatMap(part => part.empties), counts = parts.flatMap(part => part.counts);

  // Within the answer.
  const texts = new Map<string, number>(), numbers = new Map<string, Count>();
  statements.forEach(({ text, certainty }, at) => {
    const key = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(), first = texts.get(key);
    if (first === undefined) texts.set(key, at);
    else if (statements[first].certainty !== certainty) add(`${quote(text)} is called ${statements[first].certainty} and also ${certainty}.`, first, at);
  });
  for (const count of counts) { const first = numbers.get(count.key); if (!first) numbers.set(count.key, count); else if (first.value !== count.value) add(`${quote(first.said)} and ${quote(count.said)} give different numbers.`, first.at, count.at); }
  const clash = (one: Fact, other: Fact) => one.from === other.from && one.to === other.to && one.holds !== other.holds && one.how === other.how;
  const breaks = (empty: Empty, fact: Fact) => fact.holds && (empty.side === "users" ? fact.to : fact.from) === empty.id;
  facts.forEach((fact, position) => { for (const other of facts.slice(position + 1)) if (clash(fact, other)) add(`${quote(fact.said)} and ${quote(other.said)} cannot both be true.`, fact.at, other.at); });
  for (const empty of empties) for (const fact of facts) if (breaks(empty, fact)) add(`${quote(empty.said)} and ${quote(fact.said)} cannot both be true.`, empty.at, fact.at);

  // Against the map. Only confirmed connections count, because the map may be wrong about the others.
  if (againstMap) {
    for (const { from, to, holds, how, said, at } of facts) {
      if (nested(from, to)) continue;
      if (!holds && how !== "indirectly" && link(sure, from, to)) add(`${quote(said)} But the map records that ${nameOf(from)} uses ${nameOf(to)}.`, at);
      if (holds && link(sure, to, from) && !link(real, from, to) && ![...index.reach(from, "out").keys()].some(id => within(id, to))) add(`${quote(said)} But the map records the opposite direction: ${nameOf(to)} uses ${nameOf(from)}.`, at);
    }
    for (const { id, side, said, at } of empties) {
      // A connection of the part itself says more than one of a file inside it.
      const edge = sure.find(item => (side === "users" ? item.target : item.source) === id) ?? sure.find(item => side === "users" ? within(item.target, id) && !within(item.source, id) : within(item.source, id) && !within(item.target, id));
      if (edge) add(`${quote(said)} But the map records that ${nameOf(edge.source)} uses ${nameOf(edge.target)}.`, at);
    }
    statements.forEach(({ text, certainty, nodeIds = [], relationshipIds = [] }, at) => {
      const planned = [...nodeIds.map(id => index.nodes.get(id)?.verified === "proposed"), ...relationshipIds.map(id => index.relationships.get(id)?.certainty === "proposed")];
      if (certainty === "confirmed" && planned.length && planned.every(Boolean)) add(`${quote(text)} is called confirmed, but the map marks what it points at as planned.`, at);
    });
  }

  // Against earlier answers. Saying that something changed or was wrong is not a contradiction.
  if (!statements.some(item => CORRECTS.test(item.text))) for (const old of earlier.map(text => read(text, -1))) {
    for (const before of old.facts) for (const now of facts) if (clash(before, now)) add(`${quote(now.said)} But an earlier answer said ${quote(before.said)}`, now.at);
    for (const before of old.empties) for (const now of facts) if (breaks(before, now)) add(`${quote(now.said)} But an earlier answer said ${quote(before.said)}`, now.at);
    for (const now of empties) for (const before of old.facts) if (breaks(now, before)) add(`${quote(now.said)} But an earlier answer said ${quote(before.said)}`, now.at);
  }

  if (edits.length) statements.forEach(({ text }, at) => { if (/\b(?:no changes? (?:is |are )?(?:needed|necessary|required)|nothing (?:needs|has) to change)\b/i.test(text)) add(`${quote(text)} But the answer also suggests changes.`, at); });
  for (const text of editConflicts(edits)) add(text);
  return [...found.values()].slice(0, MAX);
}
