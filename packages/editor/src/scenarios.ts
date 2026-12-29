// "What if" in the Costs section: a person's quantities applied to the recorded prices.
import { compareScenarios, isScenarioSigned, mattersLine, scenarioTotal, type GraphEdit, type RevimCost, type RevimDocument, type RevimScenario, type ScenarioResult, type ScenarioUse } from "@revim/core";
import { el } from "./dom.js";
import type { InspectorContext } from "./inspector.js";

export function createScenarios(ctx: InspectorContext, document: () => RevimDocument) {
  const problem = el("p", { class: "form-error", role: "alert" });
  const apply = (edit: GraphEdit): boolean => { const error = ctx.change([edit]); problem.textContent = error ?? ""; ctx.refresh(); return !error; };
  const button = (label: string, onclick: () => void) => el("button", { type: "button", class: "chip", onclick }, label);
  const input = (name: string, maxlength: number, placeholder = "") => el("input", { type: "text", name, maxlength, placeholder });
  const field = (label: string, item: HTMLElement) => el("label", {}, label, item);
  const check = (label: string, item: HTMLElement) => el("label", { class: "scenario-check" }, item, el("span", {}, label));

  // The form keeps its fields while the map updates. They are built once, when it opens.
  let open = false, target: RevimScenario | null = null, read = (): Pick<RevimScenario, "uses"> & { without: string[] } => ({ uses: [], without: [] });
  const title = input("title", 120, "For example: first launch"), people = input("people", 20, "500"), text = el("textarea", { rows: 2, maxlength: 4000, placeholder: "What you assume" });
  const rows = el("div", { class: "form" }), save = el("button", { type: "submit", class: "primary" }, "Add scenario");
  const form = el("form", { class: "form cost-form scenario-form" }, field("Name", title), field("People who use it", people), field("Assumptions", text), rows, problem,
    el("small", {}, "Saved in the map file, so everyone who has that file can read it."),
    el("div", { class: "form-actions" }, save, el("button", { type: "button", class: "text-button", onclick: () => { close(); ctx.refresh(); } }, "Cancel")));
  function close(): void { open = false; target = null; problem.textContent = ""; }

  function priceRow(cost: RevimCost, use: ScenarioUse | undefined) {
    const units = input("units", 24, "0"), upTo = input("upTo", 24, "Same"), each = el("input", { type: "checkbox", name: "each" });
    units.value = use?.units ?? ""; upTo.value = use?.upTo ?? ""; each.checked = use?.each ?? false;
    return {
      node: el("fieldset", { class: "scenario-price" }, el("legend", {}, `${cost.title}, price per ${cost.per}`), el("div", { class: "scenario-units" }, field("Units a month", units), field("Up to", upTo)), check("For each person", each)),
      read: (): ScenarioUse | undefined => units.value.trim() ? { costId: cost.id, units: units.value.trim(), ...(upTo.value.trim() ? { upTo: upTo.value.trim() } : {}), ...(each.checked ? { each: true } : {}), ...(use?.why ? { why: use.why } : {}) } : undefined
    };
  }
  function start(scenario: RevimScenario | null): void {
    open = true; target = scenario; problem.textContent = "";
    title.value = scenario?.title ?? ""; people.value = scenario?.people ?? ""; text.value = scenario?.text ?? "";
    const costs = document().costs ?? [], prices = costs.filter(cost => cost.kind === "price").map(cost => priceRow(cost, scenario?.uses.find(use => use.costId === cost.id)));
    const parts = costs.filter(cost => cost.kind !== "allocated").map(cost => { const box = el("input", { type: "checkbox" }); box.checked = !scenario?.without?.includes(cost.id); return { cost, box }; });
    rows.replaceChildren(...prices.map(row => row.node), el("details", { class: "cost-more" }, el("summary", {}, "Which costs are part of it"), el("div", { class: "form" }, ...parts.map(({ cost, box }) => check(cost.title, box)))));
    read = () => ({ uses: prices.map(row => row.read()).filter((use): use is ScenarioUse => Boolean(use)), without: parts.filter(({ box }) => !box.checked).map(({ cost }) => cost.id) });
    save.textContent = !scenario ? "Add scenario" : scenario.approval === "suggested" || !isScenarioSigned(document(), scenario) ? "Save and approve" : "Save changes";
    ctx.refresh(); title.focus();
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!title.value.trim()) { title.focus(); return; }
    const values = { title: title.value, people: people.value, text: text.value, ...read() };
    if (apply(target ? { op: "update_scenario", id: target.id, approved: true, ...values } : { op: "add_scenario", ...values })) { close(); ctx.refresh(); }
  });

  function row(result: ScenarioResult, lowest: boolean): Node {
    const { id } = result, scenario = document().scenarios!.find(item => item.id === id)!, suggested = result.approval === "suggested", unsigned = result.approvalVerified === false, matters = mattersLine(result);
    return el("div", { class: "cost scenario", "data-scenario": id }, el("h4", {}, result.title),
      el("div", { class: "cost-head" }, el("b", {}, scenarioTotal(result).replace(/^./, first => first.toUpperCase())), el("span", { class: "badge cost-estimated", title: "Assumed quantities applied to recorded amounts." }, "Estimated"),
        lowest ? el("span", { class: "badge", title: "It costs less than each other scenario, for every quantity in its range." }, "Lowest") : null,
        suggested ? el("span", { class: "badge requirement-suggested", title: "Check its quantities before you rely on it." }, "Suggested") : unsigned ? el("span", { class: "badge requirement-unsigned", title: "The file says this is approved, but no key that this computer trusts has signed it." }, "Not verified here") : null),
      result.text ? el("small", {}, `Assumes: ${result.text}`) : null, matters ? el("small", {}, matters) : null, ...result.notes.map(note => el("small", {}, note)),
      result.lines.length ? el("details", { class: "cost-more" }, el("summary", {}, `How it was worked out: ${result.lines.length}`), ...result.lines.map(line => el("small", {}, `${line.title}: ${line.amount}. ${line.how}. Source: ${line.source}`))) : null,
      result.leftOut.length ? el("details", { class: "cost-more" }, el("summary", {}, `Not counted: ${result.leftOut.length}`), ...result.leftOut.map(item => el("small", {}, `${item.title}: ${item.why}.`))) : null,
      ctx.readOnly() ? null : el("div", { class: "chips" }, suggested || unsigned ? button("Approve", () => apply({ op: "update_scenario", id, approved: true })) : null, button("Change quantities", () => start(scenario)), button(suggested ? "Discard" : "Remove", () => apply({ op: "remove_scenario", id }))));
  }
  /** Scenarios below the costs, or nothing when there is nothing to work with. */
  function block(): Node | null {
    const costs = document().costs ?? [], editable = !ctx.readOnly(), changing = open && editable, { results, lowest } = compareScenarios(document());
    if (!results.length && !changing && !(editable && costs.length)) return null;
    return el("div", { class: "scenarios" }, el("h4", {}, "What if"), results.length ? null : el("p", { class: "quiet" }, "Try other quantities against the prices recorded above."),
      results.length ? el("div", { class: "costs" }, ...results.map(result => row(result, result.id === lowest))) : null,
      changing ? form : editable ? el("div", { class: "chips" }, button("Try quantities", () => start(null))) : null,
      changing || !problem.textContent ? null : el("p", { class: "form-error" }, problem.textContent));
  }
  return { block };
}
