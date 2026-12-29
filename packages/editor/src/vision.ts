// The Vision panel: what the product should become, and what nobody has shown to work yet.
import { REQUIREMENT_STATES, explainVision, isInCode, isVisionSigned, requirementPrompt, visionReport, type CriterionState, type GraphEdit, type GraphIndex, type RequirementState, type RequirementStatus, type RevimDocument, type RevimNode, type RevimRequirement } from "@revim/core";
import { createCostPanel } from "./costs.js";
import { createMemoryPanel } from "./memory.js";
import { el, icon, iconButton } from "./dom.js";
import { nodeTitle } from "./grammar.js";
import type { EditorHost } from "./host.js";
import type { InspectorContext } from "./inspector.js";

export interface PanelParts {
  heading(iconId: string, tone: string, title: string, subtitle: string, ...actions: Node[]): Node;
  section(id: string, title: string, note: string | undefined, ...content: Array<Node | string | null | false>): Node;
  nodeRow(node: RevimNode | undefined, id: string, prefix?: string): HTMLElement;
  capped<T>(items: T[], limit: number, render: (item: T) => Node): Node[];
  show(...content: Array<Node | string>): void;
}
export interface VisionActions { ctx: InspectorContext; host: EditorHost; index(): GraphIndex; document(): RevimDocument }

const CRITERION: Record<CriterionState, { label: string; icon: string }> = {
  passed: { label: "Confirmed", icon: "check" }, failed: { label: "Failed", icon: "close" }, recheck: { label: "Code changed since. Check again", icon: "history" },
  unsigned: { label: "Marked as confirmed, but not verified here", icon: "unknown" }, "test-linked": { label: "Test linked. Result unknown", icon: "test" }, unchecked: { label: "Not checked", icon: "unknown" }
};
const lines = (value: string) => value.split("\n").map(item => item.trim()).filter(Boolean);
export const stateBadge = (state: RequirementState) => el("span", { class: `badge requirement-${state}`, title: REQUIREMENT_STATES[state].detail }, REQUIREMENT_STATES[state].label);
/** States that need someone to act, shown as a number on the toolbar. */
export const openCount = (document: RevimDocument): number => { const { counts } = visionReport(document); return (counts.failing ?? 0) + (counts.broken ?? 0) + (counts.missing ?? 0) + (counts.planned ?? 0) + (counts.recheck ?? 0) + (counts.unsigned ?? 0) + (counts.unverified ?? 0); };

export function createVisionPanel(parts: PanelParts, { ctx, host, index, document }: VisionActions) {
  const opened = new Set<string>();
  const costs = createCostPanel(parts, ctx, document, index), memory = createMemoryPanel(parts, ctx, document, index);
  const problem = el("p", { class: "form-error", role: "alert" });
  const apply = (...edits: GraphEdit[]): boolean => { const error = ctx.change(edits); problem.textContent = error ?? ""; return !error; };

  // Forms live as long as the panel, so a live update never discards what someone is typing.
  const field = (label: string, input: HTMLElement, hint?: string) => el("label", {}, label, input, hint ? el("small", {}, hint) : null);
  const statement = el("textarea", { rows: 3, maxlength: 4000, placeholder: "For example: a place where readers follow writers and watch them live" });
  const budget = el("input", { type: "text", maxlength: 300, placeholder: "For example: nothing until launch" });
  const resources = el("textarea", { rows: 2, placeholder: "One on each line, for example: a coding subscription" });
  const saveVision = el("button", { type: "submit", class: "primary" }, "Save vision");
  const cancelVision = el("button", { type: "button", class: "text-button", onclick: () => { editing = false; ctx.refresh(); } }, "Cancel");
  const visionForm = el("form", { class: "form" }, field("What should this product do, and for whom?", statement), field("Budget", budget), field("What you already have", resources, "Tools, subscriptions, hardware or skills. Your AI is told, so leave out anything private."), el("div", { class: "form-actions" }, saveVision, cancelVision));
  let editing = false;
  visionForm.addEventListener("submit", event => {
    event.preventDefault();
    if (!statement.value.trim()) { statement.focus(); return; }
    editing = false;
    if (!apply({ op: "set_vision", text: statement.value, budget: budget.value, resources: lines(resources.value) })) editing = true;
    ctx.refresh();
  });

  let target: string | null = null;
  const title = el("input", { type: "text", maxlength: 120, placeholder: "For example: watch a live video" });
  const purpose = el("textarea", { rows: 2, maxlength: 4000 });
  const priority = el("select", {}, el("option", { value: "must" }, "Must have"), el("option", { value: "should", selected: true }, "Should have"), el("option", { value: "could" }, "Could have"));
  const criteria = el("textarea", { rows: 3, placeholder: "One result on each line that you could check yourself" });
  const saveRequirement = el("button", { type: "submit", class: "primary" }, "Add requirement");
  const cancelRequirement = el("button", { type: "button", class: "text-button", onclick: () => { clearRequirement(); ctx.refresh(); } }, "Cancel");
  const requirementForm = el("form", { class: "form" }, field("Requirement", title), field("Why it matters", purpose), field("Priority", priority), field("How you will know it works", criteria), el("div", { class: "form-actions" }, saveRequirement, cancelRequirement));
  function clearRequirement(): void { target = null; title.value = purpose.value = criteria.value = ""; priority.value = "should"; }
  requirementForm.addEventListener("submit", event => {
    event.preventDefault();
    if (!title.value.trim()) { title.focus(); return; }
    const values = { title: title.value, text: purpose.value, priority: priority.value as "must" | "should" | "could", criteria: lines(criteria.value) };
    if (apply(target ? { op: "update_requirement", id: target, ...values } : { op: "add_requirement", ...values })) clearRequirement();
    ctx.refresh();
  });
  function edit(requirement: RevimRequirement): void {
    target = requirement.id;
    title.value = requirement.title; purpose.value = requirement.purpose ?? ""; priority.value = requirement.priority ?? "should"; criteria.value = requirement.criteria.map(item => item.text).join("\n");
    ctx.closedSections.delete("vision-add");
    ctx.refresh();
    title.focus();
  }

  const button = (label: string, onclick: () => void, className = "chip") => el("button", { type: "button", class: className, onclick }, label);
  const copy = (text: string, label: string) => host.post({ type: "copyText", text, label });

  function requirementRow(requirement: RevimRequirement, status: RequirementStatus): Node {
    const { id } = requirement;
    const editable = !ctx.readOnly();
    const suggested = requirement.approval === "suggested";
    const names = new Map((document().requirements ?? []).map(item => [item.id, item.title]));
    const selected = ctx.selectedNode();
    const inCode = (requirement.nodeIds ?? []).some(nodeId => { const node = index().nodes.get(nodeId); return node && isInCode(index(), node); });
    const canLink = selected && !requirement.nodeIds?.includes(selected.id);
    const planned = () => {
      const nodeId = `planned:${id.replace(/^requirement:/, "")}`;
      apply(...(index().nodes.has(nodeId) ? [] : [{ op: "add_node" as const, id: nodeId, title: requirement.title, planned: true, ...(requirement.purpose ? { summary: requirement.purpose.slice(0, 1000) } : {}) }]), { op: "link_requirement", id, nodeIds: [nodeId] });
    };
    const details = el("details", { class: `requirement state-${status.state}`, open: opened.has(id), "data-requirement": id },
      el("summary", {}, el("span", {}, requirement.title), stateBadge(status.state)),
      el("div", { class: "section-body" },
        requirement.purpose ? el("p", {}, requirement.purpose) : null,
        el("p", { class: "quiet" }, `${{ must: "Must have", should: "Should have", could: "Could have" }[requirement.priority ?? "should"]}. ${REQUIREMENT_STATES[status.state].detail} Asked for by ${requirement.requestedBy}.`),
        !suggested && !status.approvalSigned ? el("p", { class: "quiet unsigned" }, "The file says this is approved, but the approval is not verified here. Read it, and approve it if it is right.") : null,
        !suggested && !status.approvalSigned && editable ? el("div", { class: "chips" }, button("Approve", () => apply({ op: "update_requirement", id, approved: true }))) : null,
        suggested && editable ? el("div", { class: "chips" }, button("Approve", () => apply({ op: "update_requirement", id, approved: true })), button("Discard", () => apply({ op: "remove_requirement", id }))) : null,
        status.waitingOn.length ? el("p", { class: "quiet" }, `Waits for: ${status.waitingOn.map(other => names.get(other) ?? other).join(", ")}.`) : null,
        requirement.budget ? el("p", { class: "quiet" }, `Budget: ${requirement.budget}`) : null,
        el("h4", {}, "How you will know it works"),
        requirement.criteria.length ? el("ul", { class: "criteria" }, ...status.criteria.map(criterion => {
          const record = requirement.criteria.find(item => item.id === criterion.id)!;
          const meaning = CRITERION[criterion.state];
          const check = (result: "passed" | "failed" | "unchecked") => apply({ op: "check_criterion", id, criterionId: criterion.id, result });
          return el("li", { class: `criterion ${criterion.state}` }, icon(meaning.icon), el("div", {}, el("span", {}, criterion.text),
            el("small", {}, record.result && record.checkedAt ? `${meaning.label}, ${record.checkedBy}, ${new Date(record.checkedAt).toLocaleDateString()}` : meaning.label),
            editable && !suggested ? el("div", { class: "chips" }, criterion.state === "passed" || !inCode ? null : button("It works", () => check("passed")), criterion.state === "failed" ? null : button("It fails", () => check("failed")), record.result ? button("Clear", () => check("unchecked")) : null) : null));
        })) : el("p", { class: "quiet" }, "No acceptance criteria. Without them nothing can be confirmed."),
        requirement.questions?.length ? el("div", {}, el("h4", {}, "Still undecided"), el("ul", { class: "plain" }, ...requirement.questions.map(item => el("li", {}, item)))) : null,
        el("h4", {}, "Parts that fulfil it"),
        el("div", { class: "rows" }, ...(requirement.nodeIds?.length ? requirement.nodeIds.map(nodeId => el("div", { class: "row-group" }, status.lostNodeIds.includes(nodeId) ? el("div", { class: "row static" }, icon("unknown"), el("span", {}, nodeId, el("small", {}, "No longer on the map"))) : parts.nodeRow(index().nodes.get(nodeId), nodeId),
          editable && iconButton("close", `Unlink ${nodeId}`, () => { apply({ op: "link_requirement", id, nodeIds: [nodeId], unlink: true }); }))) : [el("p", { class: "quiet" }, "None linked. Select a part on the map to link it here.")])),
        el("div", { class: "requirement-actions" },
          editable && canLink ? button(`Link ${nodeTitle(selected)}`, () => apply({ op: "link_requirement", id, nodeIds: [selected.id] }), "text-button") : null,
          editable && status.state === "missing" ? button("Put it on the map as planned", planned, "text-button") : null,
          button("Copy a task for your coding agent", () => copy(requirementPrompt(document(), id), "Task copied. Paste it into your coding agent."), "text-button"),
          editable && host.capabilities.ask ? button("Ask your AI what is missing", () => host.post({ type: "ask", question: `What is missing for the requirement "${requirement.title}"? Go through each acceptance criterion.`, ...(requirement.nodeIds?.find(nodeId => index().nodes.has(nodeId)) ? { nodeId: requirement.nodeIds.find(nodeId => index().nodes.has(nodeId)) } : {}) }), "text-button") : null,
          editable ? button("Edit", () => edit(requirement), "text-button") : null,
          editable && !suggested ? button("Remove", () => apply({ op: "remove_requirement", id }), "text-button") : null)));
    details.addEventListener("toggle", () => { if (details.open) opened.add(id); else opened.delete(id); });
    return details;
  }

  function showVision(): void {
    const { vision, requirements, counts, unexplained } = visionReport(document(), index());
    const editable = !ctx.readOnly();
    const total = requirements.length;
    const startEditing = () => { editing = true; statement.value = vision?.statement ?? ""; budget.value = vision?.budget ?? ""; resources.value = (vision?.resources ?? []).join("\n"); ctx.refresh(); statement.focus(); };
    cancelVision.hidden = !vision; cancelRequirement.hidden = !target;
    saveRequirement.textContent = target ? "Save changes" : "Add requirement";
    parts.show(
      parts.heading("vision", "orange", "Vision", total ? `${total} requirement${total === 1 ? "" : "s"}` : "What this should become"),
      problem.textContent ? el("div", { class: "section-body padded" }, problem) : "",
      el("div", { class: "vision-goal" },
        editable && (editing || !vision) ? visionForm : vision ? el("div", {}, el("p", { class: "vision-statement" }, vision.statement),
          vision.budget ? el("p", { class: "quiet" }, `Budget: ${vision.budget}`) : null, vision.resources?.length ? el("p", { class: "quiet" }, `Available: ${vision.resources.join(", ")}`) : null,
          vision.approval === "suggested" ? el("p", { class: "quiet" }, `Suggested by ${vision.statedBy}. It does not count until you approve it.`) : isVisionSigned(document(), vision) ? null : el("p", { class: "quiet unsigned" }, "The file says this is approved, but the approval is not verified here. Read it, and approve it if it is right."),
          editable ? el("div", { class: "chips" }, vision.approval === "suggested" || !isVisionSigned(document(), vision) ? button("Approve", () => apply({ op: "set_vision", text: vision.statement, budget: vision.budget, resources: vision.resources })) : null, button("Edit", startEditing)) : null) : el("p", { class: "quiet" }, "No vision is recorded.")),
      total ? el("div", { class: "vision-counts" }, el("div", { class: "chips" }, ...(Object.keys(REQUIREMENT_STATES) as RequirementState[]).filter(state => counts[state]).map(state => el("span", { class: `badge requirement-${state}`, title: REQUIREMENT_STATES[state].detail }, `${counts[state]} ${REQUIREMENT_STATES[state].label.toLowerCase()}`))),
        el("button", { type: "button", class: "text-button", onclick: () => ctx.play(explainVision(document())) }, icon("explain"), "Walk me through what is missing")) : "",
      total ? el("div", { class: "requirements" }, ...requirements.map(({ requirement, status }) => requirementRow(requirement, status))) : "",
      editable ? parts.section("vision-add", target ? "Edit requirement" : "Add a requirement", undefined, requirementForm) : "",
      memory.section(),
      costs.section(),
      unexplained.length ? parts.section("vision-unexplained", "Parts without a requirement", String(unexplained.length), el("p", { class: "quiet" }, "Found in the code, but no approved requirement mentions them. That may be fine."), el("div", { class: "rows" }, ...parts.capped(unexplained, 6, id => parts.nodeRow(index().nodes.get(id), id)))) : ""
    );
  }
  return { showVision, open: (id: string) => { opened.add(id); } };
}
