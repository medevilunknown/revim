// Panels for working with an agent: what changed, a selection with its context, and the tools around the project.
import {
  CHANGE_KINDS, CODE_KINDS, INTENTS, PROGRAM_FUNCTION, STEP_TYPES, TOOL_JOBS, TOOL_KINDS, TOOL_PERMISSIONS, TOOL_STATES, compileContext, describeChangeset, outletGroups, outletName, wayText, describeReport, formatReference, isKnownScan, ranText, rangesText, readHarness, requirementEffectText,
  type CodeChange, type ChangeArea, type ChangeKind, type Changeset, type CompiledContext, type ContextSectionId, type GraphIndex, type Intent, type PartChange, type PlacedFinding, type Reference, type RevimDocument, type RevimNode, type RevimStep, type ToolState, type ToolStatus,
  askedText, REVIEW_LEVELS, REVIEW_LIMIT, REVIEW_RULES, REVIEW_STATES, canSetAside, reviewState, sortReview, type GraphEdit, type ReviewFinding, type RevimSetAside
} from "@revim/core";
import { el, icon, iconButton } from "./dom.js";
import { nodeIcon, nodeTitle, nodeTone } from "./grammar.js";
import type { EditorHost, HostMessage, RunSummary, TaskRecord } from "./host.js";
import { stateBadge, type PanelParts } from "./vision.js";

/** A changeset on screen, and what it compares. */
export interface Review { label: string; changeset: Changeset; /** The canvas can draw both sides. */ both: boolean }
export type ToolsData = Extract<HostMessage, { type: "tools" }>;
export interface Records { /** How many records are gone that Revim wrote. */ missing: number; tasks: TaskRecord[]; runs: RunSummary[] }
export interface WorkActions {
  host: EditorHost;
  document(): RevimDocument;
  index(): GraphIndex;
  reveal(id: string): void;
  refresh(): void;
  selection(): Reference[];
  unselect(id: string): void;
  clearSelection(): void;
  /** Opens the panel that prepares context for these parts. */
  workOn(ids: string[], intent?: Intent): void;
  /** Starts a request about one place in the code of a part. */
  workOnCode(id: string, objective: string): void;
  review(): Review | null;
  openReview(review: Review): void;
  closeReview(): void;
  view(): { only: boolean; split: boolean };
  setView(change: { only?: boolean; split?: boolean }): void;
  problems(): PlacedFinding[];
  records(): Records;
  /** Whether a finding can be set aside here. */
  canJudge(): boolean;
  judge(edit: Extract<GraphEdit, { op: "set_aside" | "reopen" }>): string | undefined;
}

const plural = (count: number, noun: string) => `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;
const KIND_ICONS: Record<ChangeKind, string> = { contract: "check", effect: "run", access: "auth", condition: "arrange", weaker: "problem", value: "logic", api: "api", data: "data", removed: "close", dependency: "dependency", interface: "component", added: "add", config: "config", connection: "arrange", logic: "logic", renamed: "edit", moved: "group", tests: "test", plan: "bookmark" };
const partsIn = (area: ChangeArea): PartChange[] => [...area.parts, ...area.areas.flatMap(partsIn)];

export function createWorkPanels({ heading, section, nodeRow, capped, show }: PanelParts, ctx: WorkActions) {
  const { host } = ctx;
  const text = (value: string, className = "") => el("p", { class: className }, value);
  const chip = (label: string, onclick: () => void, extra: Record<string, string | boolean> = {}) => el("button", { type: "button", class: "chip", onclick, ...extra }, label);
  const link = (iconId: string, label: string, onclick: () => void) => el("button", { type: "button", class: "text-button", onclick }, icon(iconId), label);
  const copy = (value: string, label: string) => host.post({ type: "copyText", text: value, label });

  // ---- What changed ---------------------------------------------------------------------------
  let kind: ChangeKind | null = null;
  const opened = new Set<string>();
  function partRow(part: PartChange): Node {
    const node = ctx.index().nodes.get(part.nodeId);
    const facts = part.facts.filter(fact => !kind || fact.kind === kind);
    const mark = { added: "New", removed: "Removed", changed: "Changed" }[part.state];
    const content = [icon(node ? nodeIcon(node) : "file"), el("span", {}, el("b", {}, part.title), el("em", {}, ` ${mark}`), ...facts.map(fact => el("small", {}, icon(KIND_ICONS[fact.kind]), `${fact.text}${fact.certainty === "confirmed" ? "" : ` (${fact.certainty})`}`)))];
    const pieces = (Array.isArray(part.code) ? part.code : []).filter(item => !kind || item.kind === kind || kind === "logic" || kind === "tests");
    return el("div", { class: "part-change" }, el("div", { class: "row-group" }, node ? el("button", { type: "button", class: `row change-row tone-${nodeTone(node)}`, onclick: () => ctx.reveal(part.nodeId) }, ...content) : el("div", { class: "row static change-row" }, ...content),
      host.capabilities.source && part.path && part.state !== "removed" ? iconButton("file", `Open ${part.path}`, () => host.post({ type: "openSource", source: { path: part.path! } })) : null),
      pieces.length ? el("div", { class: "code-changes" }, ...capped(pieces, 5, item => codeBox(part, item))) : null);
  }
  /** One difference inside the code: what it was, what it is, and who uses it. */
  function codeBox(part: PartChange, item: CodeChange): Node {
    const place = item.name ?? item.in ?? "", users = item.users ?? [], more = item.moreUsers ?? 0, open = host.capabilities.source && part.path && part.state !== "removed" && item.kind !== "removed";
    // Certain users come first in the list, so places that were left out belong to the last group.
    const could = users.some(user => user.maybe);
    const usersRow = (label: string, list: typeof users, left: number): Node | null => {
      const files = [...new Map(list.map(user => [user.path, list.filter(other => other.path === user.path).map(other => other.symbol || "on load")])).entries()];
      return files.length ? el("div", { class: "code-users" }, el("small", {}, label), ...files.slice(0, 4).map(([path, symbols]) => { const id = `file:${path}`, name = `${symbols.slice(0, 2).join(", ")}${symbols.length > 2 ? ` and ${symbols.length - 2} more` : ""}`; return ctx.index().nodes.has(id) ? el("button", { type: "button", class: "chip", title: path, onclick: () => ctx.reveal(id) }, name) : el("span", { class: "chip", title: path }, name); }), files.length > 4 || left ? el("small", {}, `and ${plural(files.slice(4).reduce((sum, [, symbols]) => sum + symbols.length, 0) + left, "more place")}`) : null) : null;
    };
    return el("div", { class: `code-change ${item.kind}`, role: "group", "aria-label": `${CODE_KINDS[item.kind]} ${place}` },
      el("div", { class: "code-change-head" }, el("b", {}, place || CODE_KINDS[item.kind]), el("small", {}, [place ? CODE_KINDS[item.kind] : "", item.name && item.in ? `in ${item.in}` : ""].filter(Boolean).join(" ")),
        open ? el("button", { type: "button", class: "text-button", title: `Open ${part.path}, line ${item.line}`, onclick: () => host.post({ type: "openSource", source: { path: part.path!, line: item.line } }) }, `Line ${item.line}`) : null),
      item.secret ? text("Changed. It looks like a password or key, so it is not shown.", "quiet") : el("div", { class: "before-after" }, item.before === undefined ? null : el("del", { "aria-label": `Before: ${item.before}` }, item.before), item.after === undefined ? null : el("ins", { "aria-label": `Now: ${item.after}` }, item.after)),
      item.note ? text(item.note, "code-note") : null,
usersRow("Used by", users.filter(user => !user.maybe), could ? 0 : more), usersRow("Could also be used by", users.filter(user => user.maybe), more), ...outletsRow(item),
      part.state !== "removed" && ctx.index().nodes.has(part.nodeId) ? el("button", { type: "button", class: "text-button", onclick: () => ctx.workOnCode(part.nodeId, codeRequest(part, item)) }, icon("send"), "Change this with your agent") : null);
  }
  /** Where the change can be noticed. The way there is in the tooltip, and the chip leads to the code that answers. */
  function outletsRow(item: Pick<CodeChange, "outlets" | "moreOutlets">): Node[] {
    const { sure, could, more } = outletGroups(item, 5);
    return ([["Comes out at", sure], ["Could come out at", could]] as const).filter(([, list]) => list.length).map(([label, list], at, rows) => el("div", { class: "code-users" }, el("small", {}, label), ...list.map(outlet => {
      const id = `file:${outlet.path}`, name = outletName(outlet), way = `${outlet.path}, line ${outlet.line}${outlet.through.length ? `, through ${wayText(outlet)}` : ""}`;
      return ctx.index().nodes.has(id) ? el("button", { type: "button", class: "chip", title: way, "aria-label": `${name}: ${way}`, onclick: () => ctx.reveal(id) }, name) : el("span", { class: "chip", title: way }, name);
    }), more && at === rows.length - 1 ? el("small", {}, `${more} more not listed`) : null));
  }
  function codeRequest(part: PartChange, item: CodeChange): string {
    const where = `${part.path ?? part.title}, line ${item.line}${item.in ? `, in ${item.in}` : ""}`, name = item.name ?? CODE_KINDS[item.kind].toLowerCase();
    const was = item.secret ? "It changed, and looks secret, so its value is left out here." : `${item.before === undefined ? "It is new" : `It was: ${item.before}`}. ${item.after === undefined ? "It is gone now" : `It is now: ${item.after}`}.`;
    return `About ${name} (${where}). ${was}\nChange only this and leave other behaviour as it is. Afterwards say what its value or rule is, and which code that uses it you checked.\n\nWhat I want: `;
  }
  /** One thing to look at again: what is different, what it could lead to, and how to find out. */
  function findingBox(item: ReviewFinding): Node {
    const { state, decision } = reviewState(ctx.document(), item), rule = REVIEW_RULES[item.rule], node = item.nodeId ? ctx.index().nodes.get(item.nodeId) : undefined, users = [...new Set((item.users ?? []).map(user => user.path))].filter(path => ctx.index().nodes.has(`file:${path}`));
    const reach = (label: string, ids: string[]) => ids.length ? el("div", { class: "code-users" }, el("small", {}, label), ...ids.slice(0, 4).map(id => el("button", { type: "button", class: "chip", title: id.replace(/^file:/, ""), onclick: () => ctx.reveal(id) }, id.slice(id.lastIndexOf("/") + 1).replace(/^file:/, ""))), ids.length > 4 ? el("small", {}, `and ${ids.length - 4} more`) : null) : null;
    return el("div", { class: "code-change finding", role: "group", "aria-label": `${REVIEW_LEVELS[item.level]}: ${rule.title}` },
      el("div", { class: "code-change-head" }, icon(item.level === "note" ? "evidence" : "problem"), el("b", {}, rule.title),
        host.capabilities.source && item.path && item.line && !item.earlier ? el("button", { type: "button", class: "text-button", title: `Open ${item.path}, line ${item.line}`, onclick: () => host.post({ type: "openSource", source: { path: item.path!, line: item.line! } }) }, `Line ${item.line}`) : null),
      node ? el("button", { type: "button", class: "chip", title: item.path ?? "", onclick: () => ctx.reveal(node.id) }, nodeTitle(node)) : item.path ? el("small", {}, item.path) : null,
      text(`${item.text}${item.certainty === "confirmed" ? "" : ` (${item.certainty})`}`),
      item.says === undefined ? null : el("blockquote", { class: "finding-says" }, item.says),
      item.before === undefined && item.after === undefined ? null : el("div", { class: "before-after" }, item.before === undefined ? null : el("del", { "aria-label": `Before: ${item.before}` }, item.before), item.after === undefined ? null : el("ins", { "aria-label": `Now: ${item.after}` }, item.after)),
      text(`Possible effect: ${rule.why}`, "quiet"), text(`To check: ${rule.check}`, "quiet"), text(`If it is wrong: ${rule.fix}`, "quiet"),
      reach("Used by", users.map(path => `file:${path}`)), ...outletsRow(item), reach("Tests that reach it", item.tests.filter(id => ctx.index().nodes.has(id))),
      state === "changed" ? text(`Set aside for an earlier version of the file: ${decision!.reason}`, "finding-again") : state === "unsigned" ? el("p", { class: "finding-again", title: REVIEW_STATES.unsigned.detail }, "The map says that this was set aside. That is not verified here.") : null,
      ...settle(item, decision));
  }
  // The field lives as long as the panel, so a live update never discards what someone is typing.
  const reason = el("textarea", { rows: 2, maxlength: 1000, placeholder: "For example: the server checks this for every request" }), refused = el("p", { class: "form-error", role: "alert" });
  let settling = "";
  function settle(item: ReviewFinding, earlier: RevimSetAside | undefined): Array<Node | null> {
    if (!ctx.canJudge()) return [];
    if (!canSetAside(item)) return item.rule === "confirmed-before" ? [text("Confirm it again under Vision to settle this.", "quiet")] : [];
    if (settling !== item.id) return [el("button", { type: "button", class: "text-button", onclick: () => { settling = item.id; reason.value = earlier?.reason ?? ""; refused.textContent = ""; ctx.refresh(); reason.focus(); } }, icon("check"), "Set aside")];
    return [el("form", { class: "form", onsubmit: (event: Event) => {
      event.preventDefault();
      if (!reason.value.trim()) { reason.focus(); return; }
      settling = "";
      const error = ctx.judge({ op: "set_aside", id: item.id, kind: item.rule, ...(item.path ? { path: item.path } : {}), ...(item.basis ? { basis: item.basis } : {}), why: reason.value });
      if (error) { settling = item.id; refused.textContent = error; ctx.refresh(); }
    } }, el("label", {}, "Why this is fine", reason), refused, el("small", {}, item.basis ? "Counts until this file changes. The reason is saved in the map." : "Counts for exactly this change. The reason is saved in the map."),
      el("div", { class: "form-actions" }, el("button", { type: "submit", class: "primary" }, "Set aside"), el("button", { type: "button", class: "text-button", onclick: () => { settling = ""; ctx.refresh(); } }, "Cancel")))];
  }
  let asideOpen = false;
  /** What a person dealt with stays in reach, with who said what and when. */
  function asideList(aside: ReturnType<typeof sortReview>["aside"]): Node | null {
    if (!aside.length) return null;
    const list = el("details", { class: "run-step set-aside", open: asideOpen }, el("summary", {}, icon("check"), `Set aside (${aside.length})`), ...capped(aside, 10, ({ finding, decision }) => el("div", { class: "code-change finding", "data-set-aside": finding.id },
      el("div", { class: "code-change-head" }, el("b", {}, REVIEW_RULES[finding.rule].title)), finding.path ? el("small", {}, finding.path) : null, text(finding.text),
      finding.before === undefined && finding.after === undefined ? null : el("div", { class: "before-after" }, finding.before === undefined ? null : el("del", { "aria-label": `Before: ${finding.before}` }, finding.before), finding.after === undefined ? null : el("ins", { "aria-label": `Now: ${finding.after}` }, finding.after)),
      text(`Because: ${decision!.reason}`), el("small", {}, `${decision!.statedBy}, ${new Date(decision!.statedAt).toLocaleDateString()}`),
      ctx.canJudge() ? el("button", { type: "button", class: "text-button", onclick: () => { const error = ctx.judge({ op: "reopen", id: finding.id }); if (error) { refused.textContent = error; ctx.refresh(); } } }, "Reopen") : null)));
    list.addEventListener("toggle", () => { asideOpen = list.open; });
    return list;
  }
  function areaBlock(area: ChangeArea, depth: number): Node | null {
    const parts = area.parts.filter(part => !kind || part.facts.some(fact => fact.kind === kind));
    const areas = area.areas.map(item => areaBlock(item, depth + 1)).filter((item): item is Node => item !== null);
    if (!parts.length && !areas.length) return null;
    const key = `${depth}:${area.nodeId ?? area.title}`;
    const node = area.nodeId ? ctx.index().nodes.get(area.nodeId) : undefined;
    const block = el("details", { class: "area", open: opened.has(key) },
      el("summary", {}, icon(node ? nodeIcon(node) : "feature"), el("span", {}, el("b", {}, area.title), el("small", {}, area.kinds.map(item => CHANGE_KINDS[item].label).join(", "))), area.files ? el("small", {}, plural(area.files, "file")) : null),
      el("div", {}, ...areas, el("div", { class: "rows" }, ...capped(parts, 12, partRow))));
    block.addEventListener("toggle", () => { if (block.open) opened.add(key); else opened.delete(key); });
    return block;
  }
  function showChanges(): void {
    const review = ctx.review();
    if (!review) { show(heading("compare", "neutral", "What changed", "Nothing is being compared"), text("Choose a point in time to compare with.", "quiet padded"), el("div", { class: "chips padded" }, ...compareChips())); return; }
    const { changeset, label, both } = review, { only, split } = ctx.view();
    const kinds = (Object.keys(CHANGE_KINDS) as ChangeKind[]).filter(item => changeset.counts[item]), sorted = sortReview(ctx.document(), changeset.review ?? []);
    if (kind && !kinds.includes(kind)) kind = null;
    const areas = changeset.areas.map(area => areaBlock(area, 0)).filter((item): item is Node => item !== null);
    const ids = changeset.areas.flatMap(partsIn).filter(part => ctx.index().nodes.has(part.nodeId) && part.state !== "removed").map(part => part.nodeId);
    show(
      heading("compare", "neutral", "What changed", label, iconButton("close", "Stop comparing (Escape)", ctx.closeReview)),
      el("div", { class: "review-summary" }, text(changeset.headline, "vision-statement"),
        el("div", { class: "chips" }, chip("Changes only", () => ctx.setView({ only: !only }), { "aria-pressed": String(only) }), both ? chip("Side by side", () => ctx.setView({ split: !split }), { "aria-pressed": String(split) }) : null),
        kinds.length ? el("div", { class: "chips", role: "group", "aria-label": "Show one kind of change" }, ...kinds.map(item => el("button", { type: "button", class: "chip kind", title: CHANGE_KINDS[item].detail, "aria-pressed": String(kind === item), onclick: () => { kind = kind === item ? null : item; ctx.refresh(); } }, icon(KIND_ICONS[item]), `${CHANGE_KINDS[item].label} ${changeset.counts[item]}`))) : null),
      changeset.review ? section("change-review", "Worth a second look", String(sorted.open.length), text(changeset.review.length ? "Found by comparing both versions with fixed rules. What an agent said about its work was not used." : "Nothing stood out.", "quiet"),
        ...(["error", "warning", "note"] as const).flatMap(level => { const list = sorted.open.map(item => item.finding).filter(item => item.level === level); return list.length ? [el("h4", {}, REVIEW_LEVELS[level]), ...capped(list, 5, findingBox)] : []; }), asideList(sorted.aside), changeset.asked ? text(askedText(changeset.asked), "quiet") : null, text(REVIEW_LIMIT, "quiet")) : "",
      section("change-areas", "Where", areas.length ? plural(changeset.files, "file") : "Nowhere", ...(areas.length ? areas : [text("Nothing changed that Revim can see.", "quiet")])),
      changeset.requirements.length ? section("change-requirements", "Requirements to look at", String(changeset.requirements.length), ...changeset.requirements.map(item => el("div", { class: "claim" }, el("div", { class: "row static" }, icon("vision"), el("span", {}, item.title, el("small", {}, requirementEffectText(item)))), stateBadge(item.state)))) : "",
      changeset.affected.length ? section("change-affected", "Could be affected", String(changeset.affected.length), text("Unchanged parts that reach something changed. This is reachability, not proof of breakage.", "quiet"), el("div", { class: "rows" }, ...capped(changeset.affected, 6, id => nodeRow(ctx.index().nodes.get(id), id)))) : "",
      section("change-tests", "Tests that reach it", changeset.tests.length ? String(changeset.tests.length) : "None found", text(changeset.tests.length ? "Found by following imports. Revim has not run them." : "No test on the map reaches what changed through imports.", "quiet"), el("div", { class: "rows" }, ...capped(changeset.tests, 5, id => nodeRow(ctx.index().nodes.get(id), id)))),
      changeset.ran ? section("change-ran", "Changed lines that ran", changeset.ran.files.length ? undefined : "Out of date", ...ranText(changeset.ran, () => "").slice(0, changeset.ran.files.length ? 1 : 0).map(line => text(line.replace(/Not run:$/, "These did not:"), "quiet")),
        el("div", { class: "rows" }, ...capped(changeset.ran.files.filter(file => file.missed.length), 6, file => nodeRow(ctx.index().nodes.get(file.nodeId), file.nodeId, `Line${file.missed.length === 1 && file.missed[0][0] === file.missed[0][1] ? "" : "s"} ${rangesText(file.missed)} of`))),
        ...(changeset.ran.outdated.length ? [text("The coverage report is older than these files. Run the tests and import it again.", "quiet"), el("div", { class: "rows" }, ...capped(changeset.ran.outdated, 6, id => nodeRow(ctx.index().nodes.get(id), id)))] : [])) : "",
      changeset.untested?.length ? section("change-untested", "No test found", String(changeset.untested.length), text("Changed code that no test reaches through imports. A test that starts the program instead is not seen.", "quiet"), el("div", { class: "rows" }, ...capped(changeset.untested, 6, id => nodeRow(ctx.index().nodes.get(id), id)))) : "",
      changeset.limits.length ? section("change-limits", "What this does not say", undefined, ...changeset.limits.map(item => text(item, "quiet"))) : "",
      el("div", { class: "inspector-foot stacked" }, ids.length ? link("send", "Work on these changes with your agent", () => ctx.workOn(ids.slice(0, 30), "fix")) : null,
        link("copy", "Copy this summary", () => copy(describeChangeset(changeset, { nameOf: id => { const node = ctx.index().nodes.get(id); return node ? node.sources?.[0]?.path ?? nodeTitle(node) : id; } }), "Summary copied.")))
    );
  }
  function compareChips(): Node[] {
    return host.capabilities.project ? [chip("Since the last commit", () => host.post({ type: "compareWithRevision" })), chip("Since another commit", () => host.post({ type: "compareWithRevision", choose: true }))] : [];
  }
  /** Work that agents reported, for the history panel. Only what was recorded is shown; nothing is attributed by guessing. */
  function requests(): Node[] {
    const { tasks, runs, missing } = ctx.records();
    const lost = missing ? text(`${missing === 1 ? "1 record that Revim wrote is" : `${missing} records that Revim wrote are`} gone. Someone removed ${missing === 1 ? "it" : "them"} outside Revim.`, "record-warning") : null;
    const when = (value: string) => el("time", { datetime: value }, new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }));
    const chips = compareChips();
    return [
      ...(chips.length ? [el("div", { class: "chips padded" }, ...chips)] : []),
      ...(lost && !tasks.length ? [section("requests", "Requests", "None", lost)] : []),
      ...(tasks.length ? [section("requests", "Requests", String(tasks.length), text("What agents did here. What else changed at the same time is included.", "quiet"), lost, el("ol", { class: "timeline inset" }, ...capped([...tasks].reverse(), 5, task => el("li", {}, when(task.finishedAt ?? task.startedAt), el("strong", {}, task.title),
        task.request && task.request !== task.title ? el("span", {}, `"${task.request.slice(0, 300)}"`) : null, el("span", {}, task.finishedAt ? `Finished by ${task.author}. ${task.changeset?.headline ?? ""}` : `Started by ${task.author}, not finished`),
        typeof task.finishedBy === "string" ? el("span", {}, `Closed by ${task.finishedBy} in another session.`) : null,
        task.record === "changed" ? el("span", { class: "record-warning" }, "This record was changed outside Revim. Do not rely on it.") : task.record === "added" ? el("span", { class: "record-warning" }, "Revim did not write this record.") : null,
        task.overlaps?.length ? el("span", {}, "Another task was open at the same time, so some of this may belong to it.") : null,
        task.report ? el("details", { class: "run-step" }, el("summary", {}, "How it went"), ...describeReport(task.report).map(line => el("span", {}, `${line}.`)), task.report.commands.length ? el("pre", {}, task.report.commands.join("\n")) : null) : null,
        task.changeset?.areas.length ? el("div", { class: "chips" }, chip("What changed", () => ctx.openReview({ label: task.title, changeset: task.changeset!, both: false }))) : null))))] : []),
      ...(runs.length ? [section("runs", "Harness runs", String(runs.length), el("ol", { class: "timeline inset" }, ...capped([...runs].reverse(), 5, runItem)))] : [])
    ];
  }
  const RUN_STATES = { passed: ["check", "Passed"], failed: ["problem", "Failed"], blocked: ["approval", "Stopped"], "not-run": ["pause", "Not run"] } as const;
  function runItem(run: RunSummary): Node {
    return el("li", {}, el("time", { datetime: run.startedAt }, new Date(run.startedAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })),
      el("strong", {}, `${RUN_STATES[run.state][1]}: ${run.objective || "checks"}`), run.sandbox ? el("span", {}, "Checks ran in the sandbox.") : null,
      ...run.steps.map(step => el("details", { class: "run-step" }, el("summary", {}, icon(RUN_STATES[step.state][0]), `${step.title}: ${RUN_STATES[step.state][1].toLowerCase()}${step.attempt > 1 ? `, try ${step.attempt}` : ""}${step.seconds ? `, ${step.seconds}s` : ""}`), step.reason ? el("span", {}, step.reason) : null, step.output ? el("pre", {}, step.output) : el("span", {}, "No output was recorded."))),
      run.patch ? el("div", { class: "chips" }, chip("Copy the command that applies it", () => copy(`git apply ${run.patch}`, "Copied. Read the patch before you apply it."))) : null);
  }

  // ---- A selection and its context --------------------------------------------------------------
  const excluded = new Set<ContextSectionId>();
  const intent = el("select", { "aria-label": "What should happen" }, ...(Object.keys(INTENTS) as Intent[]).map(id => el("option", { value: id }, INTENTS[id].label)), el("option", { value: "" }, "Something else"));
  const objective = el("textarea", { rows: 4, maxlength: 4000, "aria-label": "The request in full" });
  objective.value = INTENTS.explain.objective;
  intent.addEventListener("change", () => { if (intent.value) objective.value = INTENTS[intent.value as Intent].objective; else { objective.value = ""; objective.focus(); } ctx.refresh(); });
  objective.addEventListener("input", () => { intent.value = ""; drawContext(); });
  const contextBody = el("div", { class: "context-body" });
  const preview = el("details", { class: "context-preview" }, el("summary", {}, "Read it before you share it"), el("pre", {}));
  function setObjective(value: string): void { intent.value = ""; objective.value = value; }
  function focusObjective(): void { objective.focus(); objective.setSelectionRange(objective.value.length, objective.value.length); }
  function setIntent(id: Intent): void { intent.value = id; objective.value = INTENTS[id].objective; }
  function compile(exclude = excluded): CompiledContext {
    return compileContext(ctx.document(), ctx.selection(), objective.value, { exclude: [...exclude], ...(ctx.review() ? { changeset: ctx.review()!.changeset } : {}), issues: ctx.problems().map(item => ({ nodeId: item.nodeId, path: item.path, line: item.line, text: `${item.run.tool}: ${item.name}. ${item.text}${item.stale ? " (the file changed since)" : ""}` })) });
  }
  function drawContext(): void {
    let compiled: CompiledContext;
    try { compiled = compile(); } catch (error) { contextBody.replaceChildren(text(error instanceof Error ? error.message : String(error), "form-error")); preview.hidden = true; return; }
    preview.hidden = false;
    preview.querySelector("pre")!.textContent = compiled.text;
    contextBody.replaceChildren(
      el("fieldset", { class: "includes" }, el("legend", {}, "What to include"), ...compiled.sections.map(item => {
        const box = el("input", { type: "checkbox", checked: item.included });
        box.addEventListener("change", () => { if (box.checked) excluded.delete(item.id); else excluded.add(item.id); drawContext(); });
        return el("label", {}, box, item.label, el("small", {}, plural(item.lines.length + item.dropped, "line")));
      })),
      text(`${compiled.characters.toLocaleString()} characters and ${plural(compiled.files.length, "file name")}. It holds no source code, except what your request quotes.${compiled.redactions ? ` ${plural(compiled.redactions, "value")} that looked like a credential ${compiled.redactions === 1 ? "was" : "were"} removed.` : ""}`, "quiet"),
      el("div", { class: "form-actions" }, host.capabilities.project ? el("button", { type: "button", class: "primary", title: "A connected agent sees this when you say \"this\"", onclick: () => host.post({ type: "shareSelection", references: compiled.references, objective: compiled.objective }) }, "Point my agent here") : null,
        el("button", { type: "button", class: host.capabilities.project ? "text-button" : "primary", onclick: () => copy(compiled.text, "Context copied. Paste it into your agent.") }, "Copy context")));
  }
  function showWork(): void {
    const chosen = ctx.selection(), index = ctx.index();
    const nameOf = (id: string) => { const node = index.nodes.get(id); return node ? nodeTitle(node) : id; };
    show(
      heading("send", "neutral", chosen.length === 1 ? "Work on this" : "Work on these", `${plural(chosen.length, "part")} selected`, iconButton("copy", "Copy references", () => copy(chosen.map(formatReference).join(" "), "References copied. An agent connected to Revim understands them.")), iconButton("close", "Clear the selection (Escape)", ctx.clearSelection)),
      el("div", { class: "rows padded" }, ...capped(chosen, 8, item => {
        const edge = item.type === "connection" ? index.relationships.get(item.id) : undefined;
        return el("div", { class: "row-group" }, edge ? el("div", { class: "row static" }, icon("dependency"), el("span", {}, `${nameOf(edge.source)} to ${nameOf(edge.target)}`)) : nodeRow(index.nodes.get(item.id), item.id), chosen.length > 1 ? iconButton("close", `Leave out ${nameOf(item.id)}`, () => ctx.unselect(item.id)) : null);
      }), text("Hold Shift and click to add or remove parts and connections.", "quiet")),
      el("div", { class: "form padded" }, el("label", {}, "What should happen", intent), objective, contextBody, preview)
    );
    drawContext();
  }

  // ---- The tools around the project ---------------------------------------------------------------
  let tools: ToolsData | null = null;
  const find = el("input", { type: "search", placeholder: "Find a tool, a job or a licence", "aria-label": "Find a tool" });
  const state = el("select", { "aria-label": "Which tools" }, el("option", { value: "here" }, "Already here"), el("option", { value: "all" }, "Everything known"), ...(Object.keys(TOOL_STATES) as ToolState[]).map(id => el("option", { value: id }, TOOL_STATES[id].label)));
  const list = el("div", { class: "tool-list" });
  find.addEventListener("input", () => { if (find.value && state.value === "here") state.value = "all"; drawTools(); });
  state.addEventListener("change", drawTools);
  function toolItem({ tool, state: status, reason, age }: ToolStatus): Node {
    const facts: Array<[string, string]> = [["Does", tool.does.map(job => TOOL_JOBS[job]).join(". ")], ["May", tool.permissions.map(item => TOOL_PERMISSIONS[item]).join(". ") || "Nothing recorded"], ["Cost", `${{ free: "Free to use", usage: "Paid by use", subscription: "Subscription", unknown: "Not known" }[tool.cost.kind]}${tool.cost.note ? `. ${tool.cost.note}` : ""}`], ["Licence", tool.licence.replace("LicenseRef-Proprietary", "Proprietary")],
      ["Checked", `${tool.checked.date}${tool.checked.version ? `, version ${tool.checked.version}` : ""}${age > 180 ? `. That is ${age} days ago, so look again` : ""}`], ...(tool.reports ? [["Reports", `${tool.reports}, which Revim can import`] as [string, string]] : [])];
    return el("details", { class: "tool" }, el("summary", {}, icon(`${{ agent: "agent", "model-runtime": "model", instructions: "instructions", "mcp-server": "plug", scanner: "scanner", quality: "quality", library: "dependency", service: "service", "design-system": "design", cli: "command", script: "command", hook: "hook", workflow: "workflow" }[tool.kind]}`), el("span", {}, el("b", {}, tool.name), el("small", {}, tool.summary)), el("span", { class: `badge tool-${status}`, title: TOOL_STATES[status].detail }, TOOL_STATES[status].label)),
      el("div", { class: "section-body" }, text(reason, "quiet"), el("dl", { class: "facts" }, ...facts.flatMap(([term, value]) => [el("dt", {}, term), el("dd", {}, value)])), ...tool.limits.map(item => text(item, "quiet")),
        el("div", { class: "ask-links" }, link("external", "Open its page", () => host.post({ type: "openLink", toolId: tool.id })),
          status === "available" || status === "installed" ? link("copy", "Ask your agent to set it up", () => copy(`Set up ${tool.name} (${tool.homepage}) in this project for: ${tool.does.map(job => TOOL_JOBS[job].toLowerCase()).join(", ")}. First check that nothing already here does this job, read its current documentation, and tell me what it will be allowed to do, what it costs and which files you will change. Wait for my yes before installing anything.`, "Request copied. Paste it into your agent.")) : null)));
  }
  function drawTools(): void {
    if (!tools || tools.error !== undefined) return;
    const query = find.value.trim().toLowerCase();
    const shown = tools.statuses.filter(({ tool, state: status }) => (state.value === "all" || (state.value === "here" ? status === "in-project" || status === "installed" : status === state.value))
      && (!query || `${tool.name} ${tool.summary} ${tool.licence} ${tool.does.map(job => TOOL_JOBS[job]).join(" ")}`.toLowerCase().includes(query)));
    const groups = (Object.keys(TOOL_KINDS) as Array<keyof typeof TOOL_KINDS>).map(id => ({ id, items: shown.filter(item => item.tool.kind === id) })).filter(group => group.items.length);
    list.replaceChildren(...(groups.length ? groups.flatMap(group => [el("h4", {}, TOOL_KINDS[group.id]), ...group.items.map(toolItem)]) : [text(query ? "No tool matches." : "None found. Choose Everything known to browse.", "quiet padded")]));
  }
  function showLibrary(): void {
    const top = heading("library", "neutral", "Parts library", tools && tools.error === undefined ? `${plural(tools.statuses.length, "tool")} described` : "Tools around this project", iconButton("redo", "Look again", () => { tools = null; host.post({ type: "loadTools" }); ctx.refresh(); }));
    if (!tools) { show(top, text("Looking for tools by name. Nothing is started.", "quiet padded")); return; }
    if (tools.error !== undefined) { show(top, text(tools.error, "form-error padded")); return; }
    const { advice, presets } = tools;
    show(top,
      el("div", { class: "form padded" }, find, state, text("Found by name in this project and on this computer. Nothing was started, installed or sent.", "quiet"), link("harness", "Open the Engineering Map", () => host.post({ type: "openToolsMap" }))),
      section("advice", "What to keep or change", advice.length ? String(advice.length) : "Nothing", ...(advice.length ? advice.map(item => el("div", { class: "claim" }, text(item.text), text(item.why, "quiet"))) : [text("Nothing on the map gives a reason to add, replace or remove a tool.", "quiet")])),
      section("tools", "Tools", undefined, list),
      section("harnesses", "Harnesses", undefined, text("A chain of steps: an agent you have, checks, and your approval. Adding one only draws it. It runs when you start it and agree to its exact commands.", "quiet"),
        ...presets.map(item => el("div", { class: "claim" }, el("b", {}, item.title), text(item.summary, "quiet"), chip("Add to the Engineering Map", () => host.post({ type: "addHarness", preset: item.id }))))));
    drawTools();
  }

  // ---- Sections for the inspector ---------------------------------------------------------------
  function problemsOf(id: string): Node | null {
    const inside = (nodeId: string | undefined) => nodeId !== undefined && ctx.index().lineage(nodeId).includes(id);
    const found = ctx.problems().filter(item => inside(item.nodeId));
    if (!found.length) return null;
    const fresh = found.filter(item => !item.stale).length;
    return section("problems", "Known problems", fresh === found.length ? String(found.length) : `${fresh}, and ${found.length - fresh} out of date`,
      text(ctx.index().nodes.get(id)?.kind === PROGRAM_FUNCTION ? "From the compiler. It followed every call, whatever the conditions on the way are." : "From reports you imported and from Revim's own reading. A scan suspects a problem; a clean one does not prove safety.", "quiet"),
      el("div", { class: "rows" }, ...capped(found, 6, item => el(host.capabilities.source && item.path ? "button" : "div", { class: `row problem-${item.level}${item.stale ? " stale" : ""}`, ...(host.capabilities.source && item.path ? { type: "button", onclick: () => host.post({ type: "openSource", source: { path: item.path!, ...(item.line ? { line: item.line } : {}) } }) } : {}) },
        icon("problem"), el("span", {}, item.name, el("small", {}, `${{ error: "Error", warning: "Warning", note: "Note" }[item.level]} from ${item.run.tool}${item.stale ? ". The file changed since, so check again" : ""}`), el("small", {}, item.text))))));
  }
  function harnessOf(node: RevimNode): Node | null {
    if (node.kind !== "harness:flow" && node.kind !== "harness:step") return null;
    const flowId = node.kind === "harness:flow" ? node.id : node.parentId;
    let harness;
    try { harness = readHarness(ctx.document(), flowId ?? "", tools && tools.error === undefined ? tools.statuses : []); } catch { return null; }
    const steps = node.kind === "harness:flow" ? harness.steps : [node];
    const problems = harness.problems.filter(item => node.kind === "harness:flow" || item.nodeId === node.id);
    const runs = ctx.records().runs.filter(run => run.flowId === flowId);
    const stepOf = (item: RevimNode) => item.step as RevimStep | undefined, scans = harness.steps.some(item => { const step = stepOf(item); return step && isKnownScan(step); });
    const isolates = harness.steps.some(item => { const step = stepOf(item); return step?.type === "check" && !isKnownScan(step); });
    const outside = [...(harness.steps.some(item => stepOf(item)?.type === "agent") ? ["Agents"] : []), ...(scans ? ["Scans"] : [])];
    return section("harness", "What it runs", STEP_TYPES[node.step?.type as "check"]?.label,
      ...steps.map((item, at) => el("div", { class: "claim" }, el("b", {}, node.kind === "harness:flow" ? `${at + 1}. ${nodeTitle(item)}` : STEP_TYPES[item.step?.type as "check"]?.detail ?? "Not described"), Array.isArray(item.step?.run) ? el("code", {}, item.step.run.map(String).join(" ")) : null)),
      ...problems.map(item => el("div", { class: "row static" }, icon("problem"), el("span", {}, item.text, el("small", {}, item.level === "error" ? "It cannot run like this" : "Worth knowing")))),
      host.capabilities.project && flowId ? el("div", { class: "form-actions" }, el("button", { type: "button", class: "primary", onclick: () => host.post({ type: "prepareRun", flowId }) }, "Prepare in the terminal"), isolates ? chip("Prepare in the sandbox", () => host.post({ type: "prepareRun", flowId, sandbox: true })) : null) : null,
      host.capabilities.project ? text("Writes the command into a terminal. You press Enter, read what would run, and agree. The work happens in a separate copy.", "quiet") : null,
      host.capabilities.project && isolates ? text(`The sandbox needs Docker. Checks then get no network, no other files and none of your settings.${outside.length ? ` ${outside.join(" and ")} still run outside it.` : ""}`, "quiet") : null,
      runs.length ? el("ol", { class: "timeline inset" }, ...capped([...runs].reverse(), 3, runItem)) : null);
  }
  return { showChanges, showWork, showLibrary, requests, problemsOf, harnessOf, setIntent, setObjective, focusObjective, setTools: (data: ToolsData) => { tools = data; }, needsTools: () => tools === null };
}
