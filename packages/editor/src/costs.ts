// Costs in the Vision panel and on a part. An amount is never drawn without its source and date.
import { AMOUNT_FIELDS, COST_KINDS, costFacts, isCostSigned, summarizeCosts, totalLine, type CostKind, type GraphEdit, type GraphIndex, type RevimCost, type RevimDocument } from "@revim/core";
import { el, icon } from "./dom.js";
import { nodeTitle } from "./grammar.js";
import type { InspectorContext } from "./inspector.js";
import type { PanelParts } from "./vision.js";
import { createScenarios } from "./scenarios.js";

/** Amount, kind, source, date and age of one cost. */
export function costSummary(document: RevimDocument, cost: RevimCost): HTMLElement {
  const facts = costFacts(cost);
  return el("div", { class: "cost-summary" },
    el("div", { class: "cost-head" }, el("b", { class: cost.kind === "unknown" ? "cost-unknown" : "" }, facts.amount), el("span", { class: `badge cost-${cost.kind}`, title: facts.detail }, facts.label), cost.approval === "suggested" ? el("span", { class: "badge requirement-suggested", title: "It does not count until you approve it." }, "Suggested") : isCostSigned(document, cost) ? null : el("span", { class: "badge requirement-unsigned", title: "The file says this is approved, but no key that this computer trusts has signed it." }, "Not verified here")),
    cost.source ? el("small", {}, "Source: ", facts.link ? el("a", { href: facts.link, target: "_blank", rel: "noopener noreferrer" }, cost.source) : cost.source, cost.checkedAt ? `, ${cost.checkedAt}` : "") : null,
    facts.outdated ? el("small", { class: "cost-outdated" }, icon("history"), `Checked ${facts.ageInDays} days ago, so it may be out of date.`) : null);
}

export function createCostPanel(parts: Pick<PanelParts, "section" | "nodeRow">, ctx: InspectorContext, document: () => RevimDocument, index: () => GraphIndex) {
  const problem = el("p", { class: "form-error", role: "alert" });
  const apply = (edit: GraphEdit): boolean => { const error = ctx.change([edit]); problem.textContent = error ?? ""; if (error) ctx.refresh(); return !error; };
  const button = (label: string, onclick: () => void) => el("button", { type: "button", class: "chip", onclick }, label);
  const field = (label: string, input: HTMLElement, hint?: string) => el("label", {}, label, input, hint ? el("small", {}, hint) : null);
  const input = (maxlength: number, placeholder = "") => el("input", { type: "text", maxlength, placeholder });
  /** The day where the reader lives, not the day in UTC. */
  const today = () => { const now = new Date(); return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, "0")).join("-"); };

  // The form lives as long as the panel, so a live update never discards what someone is typing.
  let open = false;
  let target: RevimCost | null = null;
  const inputs = {
    title: input(120, "For example: database hosting"), amount: input(24, "25.00"), currency: input(3, "USD"), per: input(60, "month"),
    source: input(300, "https://… or: invoice of December"), checkedAt: el("input", { type: "date" }), text: el("textarea", { rows: 2, maxlength: 4000, placeholder: "For example: price for 1,000 minutes, times 40" }),
    provider: input(120), region: input(80), allowance: input(200), minimum: input(200)
  };
  const kind = el("select", {}, ...(Object.keys(COST_KINDS) as CostKind[]).map(id => el("option", { value: id }, COST_KINDS[id].label)));
  const kindDetail = el("small", {});
  const workedOut = field("How it was worked out", inputs.text);
  const amountFields = el("div", { class: "form" },
    el("div", { class: "cost-amount" }, field("Amount", inputs.amount), field("Currency", inputs.currency), field("Per", inputs.per)),
    field("Source", inputs.source, "Where the amount is written: a web address or the name of an invoice."), field("Date you read it there", inputs.checkedAt), workedOut,
    el("details", { class: "cost-more" }, el("summary", {}, "Region, free allowance and minimum charge"), el("div", { class: "form" }, field("Region", inputs.region), field("Free allowance", inputs.allowance), field("Minimum charge", inputs.minimum))));
  const drawKind = () => {
    const id = kind.value as CostKind;
    kindDetail.textContent = COST_KINDS[id].detail;
    amountFields.hidden = id === "unknown";
    workedOut.hidden = !["allocated", "estimated", "forecast"].includes(id);
  };
  kind.addEventListener("change", drawKind);
  // A changed amount was read just now, so it must not quietly keep the date of the old one.
  inputs.amount.addEventListener("input", () => { if (target?.checkedAt && inputs.checkedAt.value === target.checkedAt) inputs.checkedAt.value = today(); });
  const linking = el("small", {});
  const save = el("button", { type: "submit", class: "primary" }, "Add cost");
  const form = el("form", { class: "form cost-form" }, field("What it pays for", inputs.title), el("label", {}, "Kind", kind, kindDetail), field("Provider", inputs.provider), amountFields, linking, problem,
    el("small", {}, "Saved in the map file, so everyone who has that file can read it."),
    el("div", { class: "form-actions" }, save, el("button", { type: "button", class: "text-button", onclick: () => { close(); ctx.refresh(); } }, "Cancel")));
  function close(): void { open = false; target = null; problem.textContent = ""; }
  function start(cost: RevimCost | null): void {
    open = true; target = cost; problem.textContent = "";
    for (const [key, item] of Object.entries(inputs)) item.value = (key === "text" ? cost?.workedOut : cost?.[key as "title"]) ?? "";
    if (!cost?.checkedAt) inputs.checkedAt.value = today();
    kind.value = cost?.kind ?? "recorded";
    save.textContent = !cost ? "Add cost" : cost.approval === "suggested" || !isCostSigned(document(), cost) ? "Save and approve" : "Save changes";
    drawKind(); ctx.refresh(); inputs.title.focus();
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!inputs.title.value.trim()) { inputs.title.focus(); return; }
    const chosen = kind.value as CostKind;
    const values = Object.fromEntries(Object.entries(inputs).filter(([key]) => chosen !== "unknown" || !["text", ...AMOUNT_FIELDS].includes(key)).map(([key, item]) => [key, key === "currency" ? item.value.trim().toUpperCase() : item.value.trim()]));
    if (["recorded", "price"].includes(chosen)) values.text = "";
    const selected = ctx.selectedNode();
    if (apply(target ? { op: "update_cost", id: target.id, kind: chosen, approved: true, ...values } : { op: "add_cost", kind: chosen, ...(selected ? { nodeIds: [selected.id] } : {}), ...values as { title: string } })) close();
    ctx.refresh();
  });

  function row(cost: RevimCost): Node {
    const { id } = cost, editable = !ctx.readOnly(), selected = ctx.selectedNode();
    const extra = [cost.provider && `Provider: ${cost.provider}`, cost.region && `Region: ${cost.region}`, cost.allowance && `Free allowance: ${cost.allowance}`, cost.minimum && `Minimum charge: ${cost.minimum}`, cost.workedOut && `Worked out: ${cost.workedOut}`].filter((item): item is string => Boolean(item));
    return el("div", { class: "cost", "data-cost": id }, el("h4", {}, cost.title), costSummary(document(), cost), ...extra.map(item => el("small", {}, item)),
      cost.approval === "suggested" ? el("small", {}, `Suggested by ${cost.statedBy}.${cost.source ? " Check the source before you approve it." : ""}`) : null,
      cost.nodeIds?.length ? el("div", { class: "rows" }, ...cost.nodeIds.map(nodeId => index().nodes.has(nodeId) ? parts.nodeRow(index().nodes.get(nodeId), nodeId, "pays for") : el("div", { class: "row static" }, icon("unknown"), el("span", {}, nodeId, el("small", {}, "No longer on the map"))))) : null,
      editable ? el("div", { class: "chips" }, cost.approval === "suggested" || !isCostSigned(document(), cost) ? button("Approve", () => apply({ op: "update_cost", id, approved: true })) : null, button("Edit", () => start(cost)),
        selected && !cost.nodeIds?.includes(selected.id) ? button(`Link ${nodeTitle(selected)}`, () => apply({ op: "update_cost", id, nodeIds: [...(cost.nodeIds ?? []).filter(item => index().nodes.has(item)), selected.id] })) : null,
        cost.nodeIds?.length ? button("Unlink", () => apply({ op: "update_cost", id, nodeIds: [] })) : null, button(cost.approval === "suggested" ? "Discard" : "Remove", () => apply({ op: "remove_cost", id }))) : null);
  }
  /** What adds up, what does not and why, and what to look at. */
  function together(costs: RevimCost[]): Node | null {
    const { totals, leftOut, advice } = summarizeCosts({ project: document().project, costs });
    if (!totals.length && !advice.length) return null;
    return el("div", { class: "cost-together" }, el("h4", {}, totals.length ? "Together" : "Nothing can be added yet"),
      ...totals.map(total => el("b", {}, totalLine(total))), ...advice.map(item => el("small", {}, item)),
      leftOut.length ? el("details", { class: "cost-more" }, el("summary", {}, `Not counted: ${leftOut.length}`), ...leftOut.map(item => el("small", {}, `${item.title}: ${item.why}.`))) : null);
  }
  const scenarios = createScenarios(ctx, document);
  /** The Costs section of the Vision panel, or nothing when there is nothing to show or do. */
  function section(): Node | string {
    const costs = document().costs ?? [], editable = !ctx.readOnly();
    if (!costs.length && !editable) return "";
    const changing = open && editable, selected = ctx.selectedNode();
    linking.textContent = target || !selected ? "" : `It will be linked to ${nodeTitle(selected)}, which is selected.`;
    return parts.section("vision-costs", "Costs", costs.length ? String(costs.length) : "None recorded",
      costs.length ? el("p", { class: "quiet" }, "Only what someone recorded. Revim looks up no prices.") : el("p", { class: "quiet" }, "Nothing is recorded. That does not mean the project is free to run."),
      costs.length ? together(costs) : null,
      costs.length ? el("div", { class: "costs" }, ...costs.map(row)) : null,
      changing ? form : editable ? el("div", { class: "chips" }, button("Add a cost", () => start(null))) : null,
      changing || !problem.textContent ? null : el("p", { class: "form-error" }, problem.textContent),
      scenarios.block());
  }
  return { section };
}
