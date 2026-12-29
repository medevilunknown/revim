// What was decided and learned, in the Vision panel and on a part. A note that no longer counts is never shown as if it did.
import { MEMORY_KINDS, MEMORY_STATES, isMemorySigned, memoryStatus, type GraphEdit, type GraphIndex, type MemoryKind, type MemoryState, type RevimDocument, type RevimMemory } from "@revim/core";
import { el, icon } from "./dom.js";
import { nodeTitle } from "./grammar.js";
import type { InspectorContext } from "./inspector.js";
import type { PanelParts } from "./vision.js";

/** The looks of the matching requirement states, so that one colour means one thing. */
const LOOK: Record<MemoryState, string> = { current: "verified", recheck: "recheck", lost: "broken", replaced: "planned", suggested: "suggested", unsigned: "unsigned" };
const ORDER: MemoryState[] = ["suggested", "unsigned", "recheck", "lost", "current", "replaced"];

/** What a note says, whether it counts, and who said it when. */
export function memorySummary(index: GraphIndex, note: RevimMemory): HTMLElement {
  const { state, changed, questionedBy } = memoryStatus(index, note), kind = MEMORY_KINDS[note.kind];
  return el("div", { class: "cost-summary" },
    el("div", { class: "cost-head" }, el("small", { title: kind.detail }, kind.label), el("span", { class: `badge requirement-${LOOK[state]}`, title: MEMORY_STATES[state].detail }, MEMORY_STATES[state].label)),
    el("p", { class: "memory-text" }, note.text), note.why ? el("small", {}, `Because: ${note.why}`) : null, note.source ? el("small", {}, `Learned from: ${note.source}`) : null,
    el("small", {}, `${note.statedBy}, ${new Date(note.statedAt).toLocaleDateString()}`),
    changed && state !== "lost" ? el("small", { class: "cost-outdated" }, icon("history"), state === "current" ? "The code changed since. The decision still counts." : "The code changed since. Look again before you rely on it.") : null,
    questionedBy.length ? el("small", { class: "cost-outdated" }, icon("unknown"), "Another note says otherwise and waits for you.") : null);
}

export function createMemoryPanel(parts: Pick<PanelParts, "section" | "nodeRow" | "capped">, ctx: InspectorContext, document: () => RevimDocument, index: () => GraphIndex) {
  const problem = el("p", { class: "form-error", role: "alert" });
  const apply = (edit: GraphEdit): boolean => { const error = ctx.change([edit]); problem.textContent = error ?? ""; if (error) ctx.refresh(); return !error; };
  const button = (label: string, onclick: () => void) => el("button", { type: "button", class: "chip", onclick }, label);
  const field = (label: string, input: HTMLElement) => el("label", {}, label, input);

  // The form lives as long as the panel, so a live update never discards what someone is typing.
  let open = false, target: RevimMemory | null = null;
  const text = el("textarea", { rows: 2, maxlength: 4000, placeholder: "For example: one payment provider until launch" });
  const why = el("input", { type: "text", maxlength: 1000 }), source = el("input", { type: "text", maxlength: 300, placeholder: "For example: test run of Monday" });
  const kind = el("select", {}, ...(Object.keys(MEMORY_KINDS) as MemoryKind[]).map(id => el("option", { value: id }, MEMORY_KINDS[id].label))), kindDetail = el("small", {});
  const linking = el("small", {}), save = el("button", { type: "submit", class: "primary" }, "Remember this");
  const drawKind = () => { kindDetail.textContent = MEMORY_KINDS[kind.value as MemoryKind].detail; };
  const form = el("form", { class: "form memory-form" }, field("What should be remembered", text), el("label", {}, "Kind", kind, kindDetail), field("Why", why), field("Where you learned it", source), linking, problem,
    el("small", {}, "Saved in the map file, so everyone who has that file can read it. Your AI is told."),
    el("div", { class: "form-actions" }, save, el("button", { type: "button", class: "text-button", onclick: () => { close(); ctx.refresh(); } }, "Cancel")));
  function close(): void { open = false; target = null; problem.textContent = ""; }
  /** Written by an AI, or approved by nobody this computer knows. */
  const waits = (note: RevimMemory) => note.approval === "suggested" || !isMemorySigned(document(), note);
  function start(note: RevimMemory | null): void {
    open = true; target = note; problem.textContent = "";
    text.value = note?.text ?? ""; why.value = note?.why ?? ""; source.value = note?.source ?? ""; kind.value = note?.kind ?? "decision";
    save.textContent = !note ? "Remember this" : waits(note) ? "Save and approve" : "Save changes";
    drawKind(); ctx.refresh(); text.focus();
  }
  kind.addEventListener("change", () => { drawKind(); drawLink(); });
  function drawLink(): void {
    const selected = ctx.selectedNode(), rests = MEMORY_KINDS[kind.value as MemoryKind].rests;
    linking.textContent = target ? "" : selected ? `It will be linked to ${nodeTitle(selected)}, which is selected.` : rests ? "Select the part it is about on the map first." : "It will be about the whole project, because no part is selected.";
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!text.value.trim()) { text.focus(); return; }
    const selected = ctx.selectedNode(), values = { kind: kind.value as MemoryKind, why: why.value, source: source.value };
    // Wording that stayed the same is not a fresh look at the code.
    const done = target ? apply({ op: "update_memory", id: target.id, ...values, ...(text.value.trim() === target.text ? {} : { text: text.value }), ...(waits(target) ? { approved: true } : {}) })
      : apply({ op: "add_memory", ...values, text: text.value, ...(selected ? { nodeIds: [selected.id] } : {}) });
    if (done) close();
    ctx.refresh();
  });

  function row(note: RevimMemory): Node {
    const { id } = note, { state, lostNodeIds } = memoryStatus(index(), note), selected = ctx.selectedNode(), replaced = (note.replaces ?? []).flatMap(old => document().memory?.filter(item => item.id === old) ?? []);
    const gone = state === "lost" || state === "unsigned" && lostNodeIds.length > 0;
    const relink = selected && !note.nodeIds?.includes(selected.id);
    return el("div", { class: "cost memory", "data-memory": id }, memorySummary(index(), note),
      ...replaced.map(old => el("small", {}, `${state === "suggested" ? "Would replace" : "Replaces"}: ${old.text}`)),
      note.nodeIds?.length ? el("div", { class: "rows" }, ...note.nodeIds.map(nodeId => lostNodeIds.includes(nodeId) ? el("div", { class: "row static" }, icon("unknown"), el("span", {}, nodeId, el("small", {}, "No longer on the map"))) : parts.nodeRow(index().nodes.get(nodeId), nodeId, "about"))) : null,
      ctx.readOnly() ? null : el("div", { class: "chips" },
        (state === "suggested" || state === "unsigned") && !lostNodeIds.length ? button("Approve", () => apply({ op: "update_memory", id, approved: true })) : null,
        state === "recheck" ? button("Still true", () => apply({ op: "update_memory", id, stillTrue: true })) : null,
        relink ? button(gone ? `Now about ${nodeTitle(selected)}` : `Link ${nodeTitle(selected)}`, () => apply({ op: "update_memory", id, nodeIds: [...(note.nodeIds ?? []).filter(item => index().nodes.has(item)), selected.id], ...(gone ? { stillTrue: true } : {}) })) : null,
        button("Edit", () => start(note)), button(state === "suggested" ? "Discard" : "Forget", () => apply({ op: "remove_memory", id }))));
  }
  /** The section of the Vision panel, or nothing when there is nothing to show or do. */
  function section(): Node | string {
    const notes = document().memory ?? [], editable = !ctx.readOnly();
    if (!notes.length && !editable) return "";
    const rank = new Map(notes.map(note => [note.id, ORDER.indexOf(memoryStatus(index(), note).state)]));
    const changing = open && editable;
    drawLink();
    return parts.section("vision-memory", "Decided and learned", notes.length ? String(notes.length) : "Nothing recorded",
      el("p", { class: "quiet" }, "Your AI reads what counts here before it works. It can suggest a note, and you decide."),
      notes.length ? el("div", { class: "costs" }, ...parts.capped([...notes].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!), 20, row)) : null,
      changing ? form : editable ? el("div", { class: "chips" }, button("Remember something", () => start(null))) : null,
      changing || !problem.textContent ? null : el("p", { class: "form-error" }, problem.textContent));
  }
  return { section };
}
