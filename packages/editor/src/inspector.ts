// Inspector panels: overview, node, connection and history.
import { QUESTIONS, requirementStatus, requirementsFor, type GraphEdit, type GraphIndex, type RevimExplanation, type Question, type RevimDocument, type RevimEvidence, type RevimNode, type RevimTone, type SourceReference } from "@revim/core";
import { el, icon, iconButton } from "./dom.js";
import { CERTAINTY, PLANES, kindLabel, nodeIcon, nodeStatus, nodeSummary, nodeTitle, nodeTone, relation } from "./grammar.js";
import { describeDiff, type History } from "./history.js";
import type { EditorHost, HostMessage } from "./host.js";
import { listIcons } from "./icons.js";
import { createVisionPanel, stateBadge } from "./vision.js";
import type { ViewEdge } from "./view.js";
import { createWorkPanels, type WorkActions } from "./work.js";

export interface InspectorContext {
  host: EditorHost;
  history: History;
  document(): RevimDocument;
  index(): GraphIndex;
  scope(): string | null;
  readOnly(): boolean;
  closedSections: Set<string>;
  persist(): void;
  reveal(id: string): void;
  enter(id: string | null): void;
  explain(id: string, question: Question): void;
  copyPrompt(id: string): void;
  restyle(id: string, change: RevimNode["presentation"]): void;
  showSnapshot(index: number): void;
  compareWith(index: number): void;
  checkpoint(): void;
  openView(id: string): void;
  deleteView(id: string): void;
  saveView(name: string): void;
  /** Applies edits as the person using the editor. Returns a message when they were refused. */
  change(edits: GraphEdit[]): string | undefined;
  play(explanation: RevimExplanation): void;
  selectedNode(): RevimNode | undefined;
  openVision(requirementId?: string): void;
  refresh(): void;
  work: Omit<WorkActions, "host" | "document" | "index" | "reveal" | "refresh">;
}

const TONES: RevimTone[] = ["violet", "blue", "green", "teal", "cyan", "amber", "orange", "pink", "neutral"];
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const sourceText = (source: SourceReference) => `${source.path}${source.line ? `:${source.line}` : ""}`;

export function createInspector(root: HTMLElement, ctx: InspectorContext) {
  const section = (id: string, title: string, note: string | undefined, ...content: Array<Node | string | null | false>) => {
    const details = el("details", { class: "section", "data-section": id, open: !ctx.closedSections.has(id) },
      el("summary", {}, el("span", {}, title), note ? el("small", {}, note) : null),
      el("div", { class: "section-body" }, ...content));
    details.addEventListener("toggle", () => {
      if (details.open) ctx.closedSections.delete(id); else ctx.closedSections.add(id);
      ctx.persist();
    });
    return details;
  };
  const setAll = (open: boolean) => root.querySelectorAll<HTMLDetailsElement>("details.section").forEach(item => { item.open = open; });
  const heading = (iconId: string, tone: string, title: string, subtitle: string, ...actions: Node[]) => el("header", { class: `inspector-head tone-${tone}` },
    icon(iconId), el("div", {}, el("h2", {}, title), el("p", {}, subtitle)), ...actions);
  const sectionTools = () => [iconButton("expand", "Expand all sections", () => setAll(true)), iconButton("collapse", "Collapse all sections", () => setAll(false))];
  const nodeRow = (node: RevimNode | undefined, id: string, prefix?: string) => el("button", { type: "button", class: `row tone-${node ? nodeTone(node) : "neutral"}`, onclick: () => ctx.reveal(id) },
    icon(node ? nodeIcon(node) : "unknown"), el("span", {}, prefix ? el("em", {}, `${prefix} `) : null, node ? nodeTitle(node) : id));
  const sourceRow = (source: SourceReference, label?: string) => ctx.host.capabilities.source
    ? el("button", { type: "button", class: "row", title: `Open ${sourceText(source)}`, onclick: () => ctx.host.post({ type: "openSource", source }) }, icon("file"), el("span", {}, label ?? sourceText(source), label ? el("small", {}, sourceText(source)) : null))
    : el("div", { class: "row static" }, icon("file"), el("span", {}, label ?? sourceText(source), label ? el("small", {}, sourceText(source)) : null));
  const evidenceRow = (item: RevimEvidence) => item.source ? sourceRow(item.source, item.summary) : el("div", { class: "row static" }, icon("evidence"), el("span", {}, item.summary, el("small", {}, item.kind)));
  const capped = <T>(items: T[], limit: number, render: (item: T) => Node): Node[] => {
    const nodes = items.slice(0, limit).map(render);
    if (items.length > limit) {
      const more = el("button", { type: "button", class: "text-button" }, `Show ${items.length - limit} more`);
      more.addEventListener("click", () => more.replaceWith(...items.slice(limit).map(render)));
      nodes.push(more);
    }
    return nodes;
  };
  const badge = (certainty: keyof typeof CERTAINTY) => el("span", { class: `badge ${certainty}`, title: CERTAINTY[certainty].detail }, CERTAINTY[certainty].label);
  const paragraph = (text: string, className = "") => el("p", { class: className }, text);

  // One form is reused between panels, so a half-typed question survives live updates.
  let subject: string | undefined;
  let busy = false;
  const question = el("textarea", { rows: 2, maxlength: 4000, "aria-label": "Ask your AI" });
  const send = el("button", { type: "submit" }, "Ask");
  const answer = el("p", { class: "quiet", role: "status" });
  const askForm = el("form", { class: "ask-form" }, question, el("div", {}, answer, send));
  askForm.addEventListener("submit", event => {
    event.preventDefault();
    if (busy) ctx.host.post({ type: "stopAsking" });
    else if (question.value.trim()) ctx.host.post({ type: "ask", question: question.value.trim(), ...(subject ? { nodeId: subject } : {}) });
    else question.focus();
  });
  question.addEventListener("keydown", event => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!busy) askForm.requestSubmit(); } });
  function setAssistant(state: "busy" | "idle" | "error", message: string): void {
    busy = state === "busy";
    send.textContent = busy ? "Stop" : "Ask";
    answer.textContent = message;
    answer.classList.toggle("error", state === "error");
  }
  const askBox = (nodeId: string | undefined, title: string) => {
    if (!ctx.host.capabilities.ask || ctx.readOnly()) return null;
    subject = nodeId;
    question.placeholder = `Ask about ${title}, or describe a change to the map`;
    return el("div", {}, askForm, connectionNote);
  };
  // Who is connected, and what can be changed about it. One element, so that news replaces it in place.
  const connectionNote = el("div", { class: "connections" });
  const act = (label: string, type: "chooseAi" | "connectAgent" | "startAgent") => el("button", { type: "button", class: "text-button", onclick: () => ctx.host.post({ type }) }, label);
  function setConnections({ agents, waiting, model }: Omit<Extract<HostMessage, { type: "connections" }>, "type">): void {
    const used = (value: string) => new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    connectionNote.replaceChildren(
      el("p", {}, model ? `Answers come from ${model}.` : "No AI answers here yet.", " ", act(model ? "Change model" : "Choose an AI", "chooseAi")),
      ...agents.map(agent => el("p", { class: "connected" }, icon("check"), el("span", {}, `${agent.name} is connected${agent.lastUsedAt ? `, last used ${used(agent.lastUsedAt)}` : ""}. `, act("Start it with another model", "startAgent")))),
      ...(waiting ? [el("p", {}, `Waiting for ${waiting}. Start a new session in this folder. `, act("Start it", "startAgent"))] : []),
      ...(!agents.length && !waiting ? [el("p", {}, "No coding agent is connected right now. ", act("Connect yours", "connectAgent"), " or ", act("start one", "startAgent"))] : []));
  }
  setConnections({ agents: [] });
  /** Replaces the panel without taking the cursor away from someone who is typing a question. */
  const show = (...content: Array<Node | string>) => {
    const typing = document.activeElement;
    root.replaceChildren(...content);
    if (typing instanceof HTMLElement && typing.matches("textarea, input, select") && root.contains(typing)) typing.focus({ preventScroll: true });
  };

  const vision = createVisionPanel({ heading, section, nodeRow, capped, show }, { ctx, host: ctx.host, index: ctx.index, document: ctx.document });

  const work = createWorkPanels({ heading, section, nodeRow, capped, show }, { ...ctx.work, host: ctx.host, document: ctx.document, index: ctx.index, reveal: ctx.reveal, refresh: ctx.refresh });

  function requirementsOf(id: string): Node {
    const index = ctx.index();
    const related = requirementsFor(ctx.document(), index, id);
    const others = (ctx.document().requirements ?? []).filter(item => !item.nodeIds?.includes(id));
    const picker = el("select", { "aria-label": "Link a requirement" }, el("option", { value: "" }, "Link to a requirement"), ...others.map(item => el("option", { value: item.id }, item.title)));
    picker.addEventListener("change", () => { if (picker.value) ctx.change([{ op: "link_requirement", id: picker.value, nodeIds: [id] }]); });
    return section("requirements", "Requirements", related.length ? String(related.length) : "None linked",
      related.length ? el("div", { class: "rows" }, ...capped(related, 6, item => el("button", { type: "button", class: "row requirement-link", onclick: () => ctx.openVision(item.id) }, icon("vision"), el("span", {}, item.title), stateBadge(requirementStatus(index, item).state)))) : paragraph("No requirement names this part.", "quiet"),
      ctx.readOnly() ? null : others.length ? picker : el("button", { type: "button", class: "text-button", onclick: () => ctx.openVision() }, "Open the Vision panel"));
  }

  function showNode(id: string): void {
    const index = ctx.index();
    const node = index.nodes.get(id);
    if (!node) { showOverview(); return; }
    const evidence = new Map((ctx.document().evidence ?? []).map(item => [item.id, item]));
    const claims = node.claims ?? [];
    const documented = claims.filter(claim => claim.plane === "documented" || claim.plane === "desired");
    const outgoing = index.outgoing(id);
    const incoming = index.incoming(id);
    const children = index.children(id);
    const sources = node.sources ?? [];
    const symbols = sources.filter(source => source.symbol);
    const status = nodeStatus(node);
    const reaches = index.reach(id, "out");
    const affected = index.reach(id, "in");
    const tests = [...affected].filter(([other]) => index.nodes.get(other)?.kind === "software:test").map(([other]) => other);
    const levels = (map: Map<string, number>, direct: boolean) => [...map].filter(([, distance]) => direct ? distance === 1 : distance > 1).map(([other]) => other);
    const refs = [...new Set([...(node.evidenceRefs ?? []), ...claims.flatMap(claim => claim.evidenceRefs), ...outgoing.flatMap(edge => edge.evidenceRefs ?? []), ...incoming.flatMap(edge => edge.evidenceRefs ?? [])])]
      .map(ref => evidence.get(ref)).filter((item): item is RevimEvidence => Boolean(item));
    const changes = ctx.history.snapshots.map((snapshot, position) => ({ snapshot, position, diff: ctx.history.change(position) }))
      .filter(({ diff }) => diff && (["added", "removed", "modified"] as const).some(key => diff.nodes[key].includes(id))).reverse();

    const preview = sources[0] && ctx.host.capabilities.source ? el("div", { class: "source-preview", "data-node-id": id }, el("div", { class: "source-preview-path" }, sourceText(sources[0])), el("pre", {}, "Loading…")) : null;
    show(
      heading(nodeIcon(node), nodeTone(node), nodeTitle(node), kindLabel(node.kind), ...sectionTools()),
      el("div", { class: "ask" }, el("h3", {}, "Ask Revim"), el("div", { class: "chips" }, ...(Object.keys(QUESTIONS) as Question[]).map(question =>
        el("button", { type: "button", class: "chip", onclick: () => ctx.explain(id, question) }, QUESTIONS[question]))), askBox(id, nodeTitle(node))),
      work.harnessOf(node) ?? "",
      section("overview", "Overview", status.label,
        paragraph(nodeSummary(node) ?? "No description recorded."), paragraph(status.detail, "quiet"),
        children.length ? el("div", { class: "rows" }, el("h4", {}, `Inside: ${plural(children.length, "part")}`), ...capped(children, 6, child => nodeRow(child, child.id))) : null),
      section("why", "Why it exists", documented.length ? undefined : "Not recorded",
        ...(documented.length ? documented.map(claim => el("div", { class: "claim" }, paragraph(claim.text), badge(claim.certainty)))
          : [paragraph("No comment, manifest or requirement states a purpose. Revim does not guess one.", "quiet")])),
      requirementsOf(id),
      work.problemsOf(id) ?? "",
      section("how", "How it works", symbols.length ? plural(symbols.length, "export") : undefined,
        symbols.length ? el("div", { class: "rows" }, ...capped(symbols, 6, source => sourceRow(source, source.symbol)))
          : paragraph(children.length ? "Open it to see its parts and how they connect." : "No exported symbols were detected.", "quiet")),
      section("connections", "Connections", String(outgoing.length + incoming.length), el("div", { class: "rows" },
        ...(outgoing.length || incoming.length ? [
          ...capped(outgoing, 8, edge => nodeRow(index.nodes.get(edge.target), edge.target, relation(edge.kind).out)),
          ...capped(incoming, 8, edge => nodeRow(index.nodes.get(edge.source), edge.source, relation(edge.kind).in))
        ] : [paragraph("No recorded connections.", "quiet")]))),
      section("dependencies", "Dependencies", String(reaches.size),
        paragraph(reaches.size ? `Relies directly on ${plural(levels(reaches, true).length, "node")} and indirectly on ${levels(reaches, false).length}.` : "Relies on nothing recorded here.", reaches.size ? "" : "quiet"),
        el("div", { class: "rows" }, ...capped(levels(reaches, false), 5, other => nodeRow(index.nodes.get(other), other, "indirect")))),
      section("impact", "Impact", String(affected.size),
        paragraph(affected.size ? `${plural(levels(affected, true).length, "node")} could be affected directly, ${levels(affected, false).length} indirectly. This is reachability, not proof of breakage.` : "Nothing recorded depends on it.", affected.size ? "" : "quiet"),
        el("div", { class: "rows" }, ...capped([...affected.keys()], 6, other => nodeRow(index.nodes.get(other), other, affected.get(other) === 1 ? "direct" : "indirect")))),
      section("implementation", "Implementation", sources.length ? undefined : "No source",
        sources.length ? el("div", { class: "rows" }, ...capped([...new Map(sources.map(source => [source.path, source])).values()], 5, source => sourceRow({ path: source.path, line: source.line }))) : paragraph("No source reference recorded.", "quiet"), preview),
      section("evidence", "Evidence", String(refs.length),
        el("dl", { class: "planes" }, ...PLANES.flatMap(([plane, label]) => {
          const claim = claims.find(item => item.plane === plane);
          const seen = plane === "detected" && !claim && status.state === "implemented";
          return [el("dt", {}, label), el("dd", { title: claim?.text ?? "" }, claim ? badge(claim.certainty) : seen ? badge("confirmed") : el("span", { class: "none" }, "No record"))];
        })),
        el("div", { class: "rows" }, ...capped(refs, 5, evidenceRow))),
      section("verification", "Verification", tests.length ? plural(tests.length, "test") : "None found",
        tests.length ? paragraph("These tests reach this node through imports. Revim has not run them or measured coverage.", "quiet") : paragraph("No analysed test reaches this node.", "quiet"),
        el("div", { class: "rows" }, ...capped(tests, 5, other => nodeRow(index.nodes.get(other), other)))),
      section("history", "History", changes.length ? plural(changes.length, "change") : undefined,
        changes.length ? el("div", { class: "rows" }, ...capped(changes, 5, ({ snapshot, position, diff }) => el("button", { type: "button", class: "row", onclick: () => ctx.showSnapshot(position) }, icon("history"),
          el("span", {}, diff!.nodes.added.includes(id) ? "Added" : diff!.nodes.removed.includes(id) ? "Removed" : "Changed", el("small", {}, new Date(snapshot.time).toLocaleString())))))
          : paragraph("No recorded change to this node.", "quiet")),
      !ctx.readOnly() && section("appearance", "Appearance", node.presentation ? "Customised" : undefined, appearance(node)) || "",
      el("div", { class: "inspector-foot stacked" }, el("button", { type: "button", class: "text-button", onclick: () => ctx.work.workOn([id]) }, icon("send"), "Work on this with your agent"),
        el("button", { type: "button", class: "text-button", onclick: () => ctx.copyPrompt(id) }, icon("copy"), "Copy context for an explanation"))
    );
    if (preview && sources[0]) ctx.host.post({ type: "previewSource", nodeId: id, source: { path: sources[0].path, line: sources[0].line ?? 1 } });
  }

  function appearance(node: RevimNode): Node {
    const style = node.presentation ?? {};
    const update = (change: NonNullable<RevimNode["presentation"]>) => {
      const next = Object.fromEntries(Object.entries({ ...style, ...change }).filter(([, value]) => value));
      ctx.restyle(node.id, Object.keys(next).length ? next : undefined);
    };
    const title = el("input", { type: "text", value: style.title ?? "", placeholder: node.title, maxlength: 120 });
    title.addEventListener("change", () => update({ title: title.value.trim() }));
    const summary = el("textarea", { rows: 3, placeholder: node.summary ?? "Add a description", maxlength: 1000 }, style.summary ?? "");
    summary.addEventListener("change", () => update({ summary: summary.value.trim() }));
    const picker = el("select", {}, el("option", { value: "" }, "Automatic"), ...listIcons().filter(([, item]) => item.category !== "control").map(([id, item]) => el("option", { value: id, selected: style.icon === id }, item.label)));
    picker.addEventListener("change", () => update({ icon: picker.value }));
    return el("div", { class: "form" },
      paragraph("Changes how this node looks in the diagram. Source code is not touched.", "quiet"),
      el("label", {}, "Label", title), el("label", {}, "Description", summary), el("label", {}, "Icon", picker),
      el("div", { class: "swatches", role: "group", "aria-label": "Colour" }, ...TONES.map(tone => el("button", { type: "button", class: `swatch tone-${tone}`, title: tone, "aria-label": `Colour ${tone}`, "aria-pressed": String(nodeTone(node) === tone), onclick: () => update({ tone }) }))),
      node.presentation ? el("button", { type: "button", class: "text-button", onclick: () => ctx.restyle(node.id, undefined) }, "Reset appearance") : null);
  }

  function showEdge(edge: ViewEdge): void {
    const index = ctx.index();
    const evidence = new Map((ctx.document().evidence ?? []).map(item => [item.id, item]));
    const lookup = (id: string) => id.replace(/^portal:/, "");
    const from = lookup(edge.source); const to = lookup(edge.target);
    const meaning = relation(edge.kind);
    const records = [...new Set(edge.members.flatMap(member => member.evidenceRefs ?? []))].map(ref => evidence.get(ref)).filter((item): item is RevimEvidence => Boolean(item));
    const legacy = records.length ? [] : edge.members.flatMap(member => member.evidence ?? []);
    const label = edge.label && edge.label !== meaning.out && edge.label !== edge.kind ? edge.label : undefined;
    show(
      heading("dependency", meaning.tone, `${meaning.out.charAt(0).toUpperCase()}${meaning.out.slice(1)}`, "Connection"),
      el("div", { class: "rows endpoints" }, nodeRow(index.nodes.get(from), from, "from"), nodeRow(index.nodes.get(to), to, "to")),
      section("edge-meaning", "What it means", undefined, paragraph(meaning.meaning), label ? paragraph(label) : null, badge(edge.certainty), paragraph(CERTAINTY[edge.certainty].detail, "quiet")),
      section("edge-evidence", "Evidence", String(records.length || legacy.length), el("div", { class: "rows" },
        ...(records.length ? capped(records, 10, evidenceRow) : legacy.length ? legacy.map(text => el("div", { class: "row static" }, icon("evidence"), el("span", {}, text))) : [paragraph("No evidence is recorded for this connection.", "quiet")])))
    );
  }

  function showOverview(): void {
    const index = ctx.index();
    const document = ctx.document();
    const scopeId = ctx.scope();
    const scope = scopeId ? index.nodes.get(scopeId) : undefined;
    const nodes = index.children(scopeId);
    const inside = new Set(nodes.map(node => node.id));
    const entries = nodes.filter(node => node.kind !== "external" && node.id !== "group:external" && node.kind !== "software:test" && !index.incoming(node.id).some(edge => inside.has(edge.source))).slice(0, 5);
    const shown = document.relationships.filter(edge => inside.has(edge.source) || inside.has(edge.target));
    const kinds = [...new Set(shown.map(edge => edge.kind))];
    const views = document.views ?? [];
    const ask = askBox(scopeId ?? undefined, scope ? nodeTitle(scope) : document.project.name);
    const name = el("input", { type: "text", placeholder: "Name this view", maxlength: 80, "aria-label": "View name" });
    const form = el("form", { class: "inline-form" }, name, el("button", { type: "submit" }, "Save view"));
    form.addEventListener("submit", event => { event.preventDefault(); if (name.value.trim()) ctx.saveView(name.value.trim()); });
    show(
      heading(scope ? nodeIcon(scope) : "project", scope ? nodeTone(scope) : "violet", scope ? nodeTitle(scope) : document.project.name, scope ? kindLabel(scope.kind) : document.project.map === "engineering" ? "Engineering Map" : "Architecture overview", ...sectionTools()),
      ask ? el("div", { class: "ask" }, el("h3", {}, "Ask your AI"), ask) : "",
      (scope && work.harnessOf(scope)) ?? "",
      section("scope", "At a glance", plural(nodes.length, "part"), paragraph((scope ? nodeSummary(scope) : document.project.description) ?? "Select a part to see what it does, or open it to look inside."),
        scopeId ? el("button", { type: "button", class: "text-button", onclick: () => ctx.reveal(scopeId) }, "Inspect this part from outside") : null),
      scopeId || (ctx.readOnly() && !document.vision && !document.requirements?.length) ? "" : section("vision", "Vision", document.requirements?.length ? plural(document.requirements.length, "requirement") : undefined,
        paragraph(document.vision?.statement ?? "Say what this product should become, and Revim shows what is missing.", document.vision ? "" : "quiet"),
        el("button", { type: "button", class: "text-button", onclick: () => ctx.openVision() }, icon("vision"), document.vision || document.requirements?.length ? "See what is missing" : "Describe your vision")),
      entries.length ? section("start", "Where to start", undefined, paragraph("Nothing else in this view depends on these, so they are usually entry points.", "quiet"), el("div", { class: "rows" }, ...entries.map(node => nodeRow(node, node.id)))) : "",
      kinds.length ? section("legend", "Reading the wires", undefined, el("dl", { class: "legend" }, ...kinds.flatMap(kind => [el("dt", { class: `tone-${relation(kind).tone}` }, relation(kind).out), el("dd", {}, relation(kind).meaning)])),
        el("dl", { class: "legend" }, ...([["confirmed", "solid", "Solid"], ["inferred", "dashed", "Dashed"], ["proposed", "dotted", "Dotted"], ["unknown", "dashdot", "Dash-dot"]] as const)
          .filter(([certainty]) => shown.some(edge => (edge.certainty ?? "unknown") === certainty))
          .flatMap(([certainty, style, label]) => [el("dt", { class: style }, label), el("dd", {}, CERTAINTY[certainty].detail)]))) : "",
      section("views", "Saved views", views.length ? String(views.length) : undefined,
        el("div", { class: "rows" }, ...views.map(view => el("div", { class: "row-group" }, el("button", { type: "button", class: "row", onclick: () => ctx.openView(view.id) }, icon("bookmark"), el("span", {}, view.name)), !ctx.readOnly() && iconButton("close", `Delete view ${view.name}`, () => ctx.deleteView(view.id))))),
        ctx.readOnly() ? (views.length ? null : paragraph("None saved.", "quiet")) : form)
    );
  }

  function showHistory(active: number | null): void {
    const { snapshots } = ctx.history;
    show(
      heading("history", "neutral", "Visual history", plural(snapshots.length, "snapshot"), iconButton("add", "Save a checkpoint", ctx.checkpoint)),
      paragraph("How the architecture changed while Revim was watching. Viewing the past does not restore source code; use Git for that.", "quiet padded"),
      ...work.requests(),
      el("ol", { class: "timeline" }, ...snapshots.map((snapshot, position) => ({ snapshot, position })).reverse().map(({ snapshot, position }) => {
        const diff = ctx.history.change(position);
        return el("li", { "aria-current": active === position ? "true" : undefined },
          el("time", { datetime: snapshot.time }, new Date(snapshot.time).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })),
          el("strong", {}, snapshot.reason), el("span", {}, diff ? describeDiff(diff) === snapshot.reason ? `${plural(snapshot.nodes.length, "node")} in total` : describeDiff(diff) : `${plural(snapshot.nodes.length, "node")} recorded`, snapshot.revision ? ` at ${snapshot.revision.slice(0, 7)}` : ""),
          el("div", { class: "chips" }, el("button", { type: "button", class: "chip", onclick: () => ctx.showSnapshot(position) }, "View"), el("button", { type: "button", class: "chip", onclick: () => ctx.compareWith(position) }, "Compare with now")));
      })),
      snapshots.length ? "" : paragraph("Nothing recorded yet. Save a checkpoint, or edit source files and Revim will record what changes.", "quiet padded")
    );
  }
  return { showNode, showEdge, showOverview, showHistory, showVision: vision.showVision, openRequirement: vision.open, setAssistant, setConnections, work };
}
