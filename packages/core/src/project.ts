// Explains a whole project to someone who has never seen it, from the map alone: without a model, a network or the code itself.
import type { ExplanationStep, RevimExplanation, VisualAction, WorkItem, WorkSection } from "./explanation.js";
import { CELL, exactConnections, follow } from "./follow.js";
import { GraphIndex } from "./graph.js";
import type { RevimCertainty, RevimDocument, RevimNode, RevimRelationship } from "./index.js";
import { OWN_TESTS, coverageSummary, coverageWarning } from "./outline.js";

const MAX_IDS = 200, SHOWN = 6;
const count = (value: number, noun: string) => `${value.toLocaleString("en")} ${noun}${value === 1 ? "" : "s"}`;
const list = (items: string[], limit = SHOWN) => { const shown = items.slice(0, limit), rest = items.length - shown.length; return rest > 0 ? `${shown.join(", ")} and ${rest.toLocaleString("en")} more` : shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown.join(""); };
const sentence = (text: string) => /[.!?…]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;
/** Examples, documentation and measurements show or check the project. They are not what it is made of. */
const ASIDE = /(?:^|\/)(?:\.[^/]+|examples?|samples?|demos?|docs?(?:_src)?|playgrounds?|fixtures?|bench(?:es|marks?)?|fuzz|tests?(?:-[\w-]+)?|__tests__|e2e|testdata|third_party|vendor)\//i;
/** Below a source folder of Java and its relatives, folders are package names, such as org/springframework/samples. */
const isAside = (path: string) => ASIDE.test(path.replace(/((?:^|\/)src\/\w+\/(?:java|kotlin|scala|groovy)\/).*$/, "$1"));
/** Files that set up, describe or decorate, but do nothing by themselves. */
const NOT_CODE = /\.(?:ya?ml|mdx?|json|toml|xml|ini|txt|css|scss|sass|less|styl|sql|bat|cmd)$|(?:^|\/)(?:gradlew|mvnw)$/i;
/** Programs that help to build or check the project. */
const HELPER = /(?:^|\/)(?:scripts?|tools?|hack|ci|build|gen[\w-]*|xtask|contrib|extras?)\//i;
const pathOf = (node: RevimNode | undefined) => node?.sources?.[0]?.path;
const isFile = (node: RevimNode) => node.tags?.includes("source-file") ?? false;
/** Part of a language or its runtime, which says little about a project. */
const isBuiltIn = (node: RevimNode) => /standard library|runtime module|platform library/i.test(node.summary ?? "");
/** Code that the project is made of, without tests, settings and examples. */
export const isMainCode = (node: RevimNode): boolean => isFile(node) && node.kind !== "software:test" && node.kind !== "software:config" && !NOT_CODE.test(pathOf(node) ?? "") && !isAside(pathOf(node) ?? "");

const WAYS = ["command", "app", "library", "script"] as const;
export interface Start { node: RevimNode; text: string; refs: string[]; way: number }
/** Where the project says that it starts, commands first. A file that can be run by itself is a start only where nothing else is one. */
export function startsIn(nodes: RevimNode[]): Start[] {
  const declared = nodes.flatMap(node => (node.claims ?? []).flatMap(claim => {
    const way = claim.evidenceRefs.map(id => /^start-site:(\w+):/.exec(id)?.[1]).find(Boolean);
    return way ? [{ node, text: claim.text, refs: claim.evidenceRefs, way: WAYS.indexOf(way as typeof WAYS[number]) + (HELPER.test(pathOf(node) ?? "") ? WAYS.length : 0) }] : [];
  })).sort((a, b) => a.way - b.way || (pathOf(a.node) ?? "").localeCompare(pathOf(b.node) ?? ""));
  const chosen = declared.filter(item => item.way % WAYS.length < 3);
  return chosen.length ? chosen : declared;
}

/** The same map always gives the same explanation. What the map does not know is said, not filled in. */
export function explainProject(document: RevimDocument): RevimExplanation {
  const index = new GraphIndex(document), evidence = new Map((document.evidence ?? []).map(item => [item.id, item])), exact = exactConnections(index);
  const steps: ExplanationStep[] = [], name = document.project.name;
  const titles = new Map<string, number>(), titleOf = (id: string) => index.nodes.get(id)?.presentation?.title || index.nodes.get(id)?.title || id;
  for (const node of document.nodes) if (!isFile(node)) titles.set(titleOf(node.id), (titles.get(titleOf(node.id)) ?? 0) + 1);
  /** Two folders can share a name. Then the folder is said too. */
  const nameOf = (id: string) => (titles.get(titleOf(id)) ?? 0) > 1 && id.startsWith("group:") ? `${titleOf(id)} (${id.slice("group:".length)})` : titleOf(id);
  /** Two files can share a name, so a file is named by its path. */
  const placeOf = (node: RevimNode) => isFile(node) ? pathOf(node) ?? nameOf(node.id) : nameOf(node.id);
  const step = (text: string, certainty: RevimCertainty, refs: string[] = [], ids: string[] = [], work: WorkSection[] = [], edges: RevimRelationship[] = []) => {
    const known = [...new Set(refs)].filter(id => evidence.has(id)).slice(0, MAX_IDS), nodeIds = [...new Set(ids)].filter(id => index.nodes.has(id)).slice(0, MAX_IDS);
    const actions: VisualAction[] = nodeIds.length ? [{ type: "highlight-nodes", nodeIds }, ...(edges.length ? [{ type: "highlight-relationships" as const, relationshipIds: edges.slice(0, MAX_IDS).map(edge => edge.id) }] : []), { type: "dim-others", nodeIds }] : [];
    const sections = work.filter(section => section.items.length).map(section => ({ title: section.title.slice(0, 300), items: section.items.slice(0, 100) }));
    // Without recorded evidence a statement can only be inferred.
    steps.push({ id: `step-${steps.length + 1}`, text: text.slice(0, 4000), certainty: certainty === "confirmed" && !known.length ? "inferred" : certainty, evidenceRefs: known, actions, ...(sections.length ? { work: sections } : {}) });
  };
  const at = (id: string): Pick<WorkItem, "source"> => { const source = evidence.get(id)?.source; return source ? { source: { path: source.path, ...(source.line ? { line: source.line } : {}) } } : {}; };
  const here = (node: RevimNode): Pick<WorkItem, "source"> => { const path = pathOf(node); return path ? { source: { path } } : {}; };
  const stated = (node: RevimNode) => node.presentation?.summary || node.claims?.find(claim => claim.plane === "documented")?.text;

  const files = document.nodes.filter(isFile), code = files.filter(isMainCode), main = new Set(code.map(node => node.id));
  const tests = files.filter(node => node.kind === "software:test"), rest = files.length - code.length - tests.length;
  // Links between files, without the summaries drawn between groups.
  const links = document.relationships.filter(edge => exact.has(edge) && edge.source !== edge.target);
  const users = new Map<string, Set<string>>(), needs = new Map<string, Set<string>>();
  for (const { source, target } of links) { if (!main.has(source)) continue; users.set(target, (users.get(target) ?? new Set()).add(source)); needs.set(source, (needs.get(source) ?? new Set()).add(target)); }
  const usersOf = (id: string) => users.get(id)?.size ?? 0;

  // 1. What it is.
  const purpose = evidence.get("doc:project"), own = document.project.description?.trim(), warning = coverageWarning(document.coverage);
  const languages = (document.coverage?.read ?? []).filter(item => !/Actions|Compose|Docker|CSS|HTML|template|instructions|Make$|SQL|YAML|Markdown/i.test(item.language)).slice(0, 1).map(item => item.language);
  const size = files.length ? `It has ${count(code.length, "code file")}${tests.length ? `, ${count(tests.length, "test file")}` : ""}${rest ? ` and ${count(rest, "file")} of settings, styles, examples or documentation` : ""}${languages.length ? `, mostly in ${languages[0]}` : ""}.` : "";
  const saying = own ? `${name}: ${sentence(own)}` : purpose ? `${name} describes itself as: "${purpose.summary}"` : `Nothing at the top of ${name} says what it is for. Revim looks in its README and package files.`;
  step([saying, size, warning].filter(Boolean).join("\n"), own ? "inferred" : purpose ? "confirmed" : "unknown", purpose && !own ? [purpose.id] : [], [], purpose ? [{ title: "In its own words", items: [{ text: purpose.summary, ...at(purpose.id) }] }] : []);

  // 2. Where it starts.
  const entries = startsIn(code);
  const reachOf = (node: RevimNode) => [...follow(index, node.id, "out").keys()].filter(id => main.has(id)).length;
  let first: RevimNode | undefined;
  if (entries.length) {
    const byFile = new Map<string, Start[]>();
    for (const item of entries) byFile.set(item.node.id, [...(byFile.get(item.node.id) ?? []), item]);
    const order = [...byFile.values()];
    // Of several starts, a program says more than a library, and one that leads to most of the code more than a side entrance.
    const rank = (way: number) => way < 2 ? 0 : way, best = rank(order[0][0].way), able = order.filter(([item]) => rank(item.way) === best).slice(0, 40).map(([item]) => ({ node: item.node, reach: reachOf(item.node), depth: (pathOf(item.node) ?? "").split("/").length })), most = Math.max(...able.map(item => item.reach));
    first = able.filter(item => item.reach >= most * 0.8).sort((a, b) => a.depth - b.depth || b.reach - a.reach)[0].node;
    step([order.length === 1 ? "It starts in one place:" : `It starts in ${order.length} places:`, ...order.slice(0, SHOWN).map(items => `• ${placeOf(items[0].node)}. ${items[0].text}`), order.length > SHOWN && `and ${order.length - SHOWN} more.`].filter(Boolean).join("\n"),
      "confirmed", entries.flatMap(item => item.refs), [...byFile.keys()], [{ title: "Where this is written", items: entries.map(item => ({ text: `${placeOf(item.node)}: ${evidence.get(item.refs[0])?.summary ?? item.text}`, ...at(item.refs[0]) })) }]);
  } else {
    const loose = code.filter(node => !usersOf(node.id) && needs.has(node.id)).map(node => ({ node, reach: reachOf(node) })).filter(item => item.reach).sort((a, b) => b.reach - a.reach || placeOf(a.node).localeCompare(placeOf(b.node))).slice(0, 3);
    first = loose[0]?.node;
    step(loose.length ? `Revim found no place that says where it starts. No other code uses these files, and they lead to others, so one of them may be the start:\n${loose.map(({ node, reach }) => `• ${placeOf(node)}, which leads to ${count(reach, "other file")}`).join("\n")}` : code.length ? "Revim found no place that says where it starts, and no file that stands out." : "Revim found no code that the project is made of. The map holds only tests, settings, examples or parts drawn by hand.",
      loose.length ? "inferred" : "unknown", [], loose.map(item => item.node.id));
  }

  // 3. Its main parts, and 4. how they work together.
  const topOf = (id: string) => index.lineage(id).at(-1) ?? id;
  const parts = new Map<string, RevimNode[]>();
  for (const node of code) parts.set(topOf(node.id), [...(parts.get(topOf(node.id)) ?? []), node]);
  // When all code is in one part, its own parts say more.
  let level = topOf;
  if (parts.size === 1) {
    const [only] = parts.keys(), inner = new Map<string, RevimNode[]>(), below = (id: string) => { const line = index.lineage(id); return line.at(-2) ?? id; };
    for (const node of code) inner.set(below(node.id), [...(inner.get(below(node.id)) ?? []), node]);
    if (inner.size > 1 && index.children(only).some(child => !isFile(child))) { parts.clear(); for (const [id, inside] of inner) parts.set(id, inside); level = below; }
  }
  const ranked = [...parts].sort((a, b) => b[1].length - a[1].length || nameOf(a[0]).localeCompare(nameOf(b[0])));
  if (ranked.length > 1) {
    const mostUsed = (inside: RevimNode[]) => [...inside].sort((a, b) => usersOf(b.id) - usersOf(a.id) || placeOf(a).localeCompare(placeOf(b)))[0];
    const about = ([id, inside]: [string, RevimNode[]]) => { const node = index.nodes.get(id)!, text = stated(node), top = mostUsed(inside); return `• ${nameOf(id)}, ${count(inside.length, "file")}${text ? `. ${sentence(text)}` : inside.length > 1 && usersOf(top.id) ? `. Most used: ${placeOf(top)}` : ""}`; };
    step([`Its code is in ${ranked.length} parts${ranked.length > SHOWN ? `. The largest are` : ""}:`, ...ranked.slice(0, SHOWN).map(about)].join("\n"), "inferred", ranked.slice(0, SHOWN).flatMap(([id]) => index.nodes.get(id)?.claims?.find(claim => claim.plane === "documented")?.evidenceRefs ?? []), ranked.map(([id]) => id),
      ranked.slice(0, 12).map(([id, inside]) => ({ title: nameOf(id), items: [...inside].sort((a, b) => usersOf(b.id) - usersOf(a.id)).slice(0, 8).map(node => ({ text: `${placeOf(node)}${stated(node) ? `: ${stated(node)}` : ""}`.slice(0, 2000), ...here(node) })) })));

    const between = new Map<string, { from: string; to: string; edges: RevimRelationship[] }>();
    for (const edge of links) if (main.has(edge.source) && main.has(edge.target)) { const from = level(edge.source), to = level(edge.target); if (from === to) continue; const key = `${from}\n${to}`, pair = between.get(key) ?? { from, to, edges: [] }; pair.edges.push(edge); between.set(key, pair); }
    const pairs = [...between.values()].sort((a, b) => b.edges.length - a.edges.length || nameOf(a.from).localeCompare(nameOf(b.from)) || nameOf(a.to).localeCompare(nameOf(b.to)));
    if (pairs.length) {
      const both = pairs.filter(pair => pair.from < pair.to && between.has(`${pair.to}\n${pair.from}`)), shown = pairs.slice(0, SHOWN), ends = new Set(pairs.flatMap(pair => [`${pair.from}\n${pair.to}`]));
      step([`How the parts use each other${pairs.length > SHOWN ? ", strongest first" : ""}:`, ...shown.map(pair => `• ${nameOf(pair.from)} uses ${nameOf(pair.to)}, ${count(pair.edges.length, "link")}`),
        both.length > 0 && `${both.length === 1 ? "One pair needs" : `${both.length} pairs need`} each other, so look at both sides when you change one: ${list(both.map(pair => `${nameOf(pair.from)} and ${nameOf(pair.to)}`), 3)}.`].filter(Boolean).join("\n"),
      pairs.every(pair => pair.edges.every(edge => edge.certainty === "confirmed")) ? "confirmed" : "inferred", shown.flatMap(pair => pair.edges.flatMap(edge => edge.evidenceRefs ?? []).slice(0, 12)), pairs.flatMap(pair => [pair.from, pair.to]),
      shown.map(pair => ({ title: `${nameOf(pair.from)} uses ${nameOf(pair.to)}`, items: pair.edges.slice(0, 8).map(edge => ({ text: `${placeOf(index.nodes.get(edge.source)!)} → ${placeOf(index.nodes.get(edge.target)!)}`, ...at(edge.evidenceRefs?.[0] ?? "") })) })),
      document.relationships.filter(edge => ends.has(`${edge.source}\n${edge.target}`)));
    }
  }

  // 5. What most of it rests on.
  const central = code.filter(node => usersOf(node.id) > 1).sort((a, b) => usersOf(b.id) - usersOf(a.id) || placeOf(a).localeCompare(placeOf(b))).slice(0, 5);
  if (central.length && code.length > 4) step(["Other code uses these files most, so take care when you change them:", ...central.map(node => `• ${placeOf(node)}, used directly by ${count(usersOf(node.id), "code file")}${stated(node) ? `. ${sentence(stated(node)!)}` : ""}`)].join("\n"),
    "inferred", central.flatMap(node => links.filter(edge => edge.target === node.id && main.has(edge.source)).flatMap(edge => edge.evidenceRefs ?? []).slice(0, 12)), central.map(node => node.id),
    central.map(node => ({ title: `Uses ${placeOf(node)}`, items: links.filter(edge => edge.target === node.id && main.has(edge.source)).slice(0, 12).map(edge => ({ text: placeOf(index.nodes.get(edge.source)!), ...at(edge.evidenceRefs?.[0] ?? "") })) })));

  // 6. What it answers to, keeps and needs from outside.
  const tables = document.nodes.filter(node => node.tags?.includes("table") && node.sources?.some(source => !isAside(source.path))), routes = code.flatMap(node => (node.tags ?? []).filter(tag => tag.startsWith("route:")).map(tag => ({ node, text: tag.slice(6) })));
  const packages = document.nodes.filter(node => node.kind === "external" && !isBuiltIn(node) && usersOf(node.id)).sort((a, b) => usersOf(b.id) - usersOf(a.id) || nameOf(a.id).localeCompare(nameOf(b.id)));
  if (tables.length || routes.length || packages.length) step([
    routes.length > 0 && `It answers ${routes.length === 1 ? "one address" : `${routes.length.toLocaleString("en")} addresses`}, such as ${list(routes.slice(0, 3).map(item => item.text), 3)}.`,
    tables.length > 0 && `Its SQL files create ${count(tables.length, "table")}: ${list(tables.map(node => nameOf(node.id)))}.`,
    packages.length > 0 && `Its code uses ${count(packages.length, "package")} from outside, most often ${list(packages.slice(0, SHOWN).map(node => nameOf(node.id)))}.`
  ].filter(Boolean).join("\n"), "inferred", [], [...routes.map(item => item.node.id), ...tables.map(node => node.id), ...packages.slice(0, SHOWN).map(node => node.id)], [
    { title: "Addresses", items: routes.slice(0, 20).map(item => ({ text: item.text, ...here(item.node) })) }, { title: "Tables", items: tables.slice(0, 20).map(node => ({ text: nameOf(node.id), ...here(node) })) },
    { title: "Packages", items: packages.slice(0, 20).map(node => ({ text: `${nameOf(node.id)}, used by ${count(usersOf(node.id), "code file")}`, ...at(links.find(edge => edge.target === node.id && main.has(edge.source))?.evidenceRefs?.[0] ?? "") })) }
  ]);

  // 7. What is tested.
  if (code.length) {
    const out = new Map<string, string[]>(), tested = new Set<string>(), own = code.filter(node => node.tags?.includes(OWN_TESTS)).map(node => node.id), queue = tests.map(node => node.id);
    for (const id of own) tested.add(id);
    for (const edge of links) out.set(edge.source, [...(out.get(edge.source) ?? []), edge.target]);
    for (const id of queue) for (const next of out.get(id) ?? []) if (!tested.has(next)) { tested.add(next); queue.push(next); }
    const without = code.filter(node => !tested.has(node.id)).sort((a, b) => usersOf(b.id) - usersOf(a.id) || placeOf(a).localeCompare(placeOf(b)));
    step(!tests.length && !own.length ? "The map has no tests." : [`Tests were found for ${code.length - without.length} of ${count(code.length, "code file")}, by following ${[tests.length && count(tests.length, "test file"), own.length && `the tests written inside ${count(own.length, "code file")}`].filter(Boolean).join(" and ")}.`, without.length > 0 && `No test was found for ${list(without.map(placeOf), 4)}.`, "This does not say that a test checks anything, and a test that starts the finished program is not seen."].filter(Boolean).join("\n"),
      "inferred", [], tests.length || own.length ? without.map(node => node.id) : [], [{ title: "No test was found for", items: without.slice(0, 40).map(node => ({ text: placeOf(node), ...here(node) })) }]);
  }

  // 8. Where to begin reading.
  if (first || central.length) {
    const route: Array<{ node: RevimNode; why: string }> = first ? [{ node: first, why: entries.length ? entries.some(item => item.way % WAYS.length < 3) ? "it starts here" : "it can be run by itself" : "no other code uses it, and it leads to others" }] : [];
    const brings = (id: string) => [...(needs.get(id) ?? [])].filter(other => main.has(other)).length;
    const near = [...(first && needs.get(first.id) || [])].flatMap(id => main.has(id) ? [index.nodes.get(id)!] : []).sort((a, b) => brings(b.id) - brings(a.id) || usersOf(b.id) - usersOf(a.id) || placeOf(a).localeCompare(placeOf(b)));
    for (const node of near.slice(0, 2)) route.push({ node, why: brings(node.id) ? `the start uses it, and it uses ${count(brings(node.id), "other file")}` : "the start uses it" });
    for (const node of central) if (route.length < 5 && !route.some(item => item.node.id === node.id)) route.push({ node, why: `${count(usersOf(node.id), "code file")} use it` });
    if (route.length > 1) {
      step(["To get to know it, read in this order:", ...route.map(({ node, why }, position) => `${position + 1}. ${placeOf(node)}, because ${why}`)].join("\n"), "inferred", [], route.map(item => item.node.id), [{ title: "Open", items: route.map(({ node }) => ({ text: placeOf(node), ...here(node) })) }]);
      steps.at(-1)!.actions.push({ type: "number-steps", nodeIds: route.map(item => item.node.id) });
    }
  }

  // 9. What this cannot say.
  const silent = ranked.filter(([id]) => !stated(index.nodes.get(id)!)), cells = document.nodes.some(node => node.kind === CELL);
  step(["What this does not tell you:", "• How it behaves when it runs. This comes from reading the code. Links made through settings, reflection or a network may be missing.",
    silent.length > 0 && ranked.length > 1 && `• Why ${silent.length === ranked.length ? "its parts exist" : `${count(silent.length, "part")} of ${ranked.length} exist${silent.length === 1 ? "s" : ""}`}. Nothing in the project says it.`,
    rest > 0 && `• Anything about ${count(rest, "file")} of settings, styles, examples or documentation. They are on the map but not counted as its code.`,
    cells && "• In which order the cells of its notebooks were run.",
    ...coverageSummary(document).slice(1).map(text => `• ${text}`)].filter(Boolean).join("\n"), "unknown");
  return { protocolVersion: "1.0", title: `What is ${name}?`.slice(0, 200), steps };
}
