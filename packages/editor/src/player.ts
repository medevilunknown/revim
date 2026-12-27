// Plays a validated explanation as visual steps. All text is rendered literally.
import type { RevimExplanation, ExplanationStep, WorkSection } from "@revim/core";
import { el, iconButton } from "./dom.js";
import { CERTAINTY } from "./grammar.js";
import type { Proposal } from "./host.js";

export interface PlayerContext {
  mascot: string;
  apply(step: ExplanationStep): void;
  clear(): void;
  approve(proposal: Proposal): void;
  nodeName(id: string): string;
  evidenceName(id: string): string;
  /** Missing where the host cannot open files. */
  open?(source: { path: string; line?: number }): void;
}
export function createPlayer(root: HTMLElement, ctx: PlayerContext) {
  let explanation: RevimExplanation | null = null;
  let position = 0;
  let playing = false;
  let proposal: Proposal | undefined;
  let progress: "ready" | "busy" | "applied" = "ready";
  let problem = "";
  let contradictions: string[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const schedule = () => {
    clearTimeout(timer);
    const step = explanation?.steps[position];
    if (!playing || !step) return;
    // Reading time grows with the text, so longer steps stay on screen longer.
    timer = setTimeout(() => {
      if (position < explanation!.steps.length - 1) go(position + 1);
      else { playing = false; render(); }
    }, 2200 + step.text.length * 45);
  };
  const go = (next: number) => {
    if (!explanation) return;
    position = Math.max(0, Math.min(explanation.steps.length - 1, next));
    // Shown first, so that the map knows how much room is left.
    render();
    ctx.apply(explanation.steps[position]);
    schedule();
  };
  const toggle = () => {
    playing = !playing;
    if (playing && explanation && position === explanation.steps.length - 1) go(0); else { render(); schedule(); }
  };
  const approve = () => {
    if (!proposal || progress !== "ready") return;
    progress = "busy"; problem = "";
    render();
    ctx.approve(proposal);
  };
  function suggestion(): HTMLElement | null {
    if (!proposal) return null;
    const { changes } = proposal, count = `${changes.length} change${changes.length === 1 ? "" : "s"}`;
    if (progress === "applied") return el("div", { class: "player-proposal" }, el("p", { role: "status" }, `Applied ${count} to the map. Undo is in the toolbar.`));
    return el("div", { class: "player-proposal" },
      changes.length ? el("details", { open: true }, el("summary", {}, `Suggested: ${count}`), el("ul", {}, ...changes.map(change => el("li", {}, change)))) : null,
      el("div", {},
        el("button", { type: "button", class: "primary", onclick: approve, disabled: progress === "busy", "data-control": "apply" }, progress === "busy" ? "Working…" : changes.length ? `Apply ${count}` : "Draft map changes"),
        el("small", {}, changes.length ? "Only the map changes, not your code." : "Asks your AI for the map changes. You see them before they apply.")),
      problem ? el("p", { class: "form-error", role: "alert" }, problem) : null);
  }
  /** The facts behind the answer. A row with a place in the code opens it. */
  function work(sections: WorkSection[]): HTMLElement {
    return el("div", { class: "player-work", tabindex: "0", role: "region", "aria-label": "The work behind this answer" }, ...sections.map(section => el("section", {}, el("h4", {}, section.title), el("ul", {}, ...section.items.map(({ text, source }) => {
      const place = source && `${source.path.split("/").at(-1)}${source.line ? `:${source.line}` : ""}`, full = source && `${source.path}${source.line ? `:${source.line}` : ""}`;
      return el("li", {}, source && (ctx.open ? el("button", { type: "button", title: `Open ${full}`, "aria-label": `Open ${full}`, onclick: () => ctx.open!(source) }, place!) : el("code", { title: full }, place!)), el("span", {}, text));
    })))));
  }
  function render(): void {
    if (!explanation) return;
    const focused = (root.contains(document.activeElement) && (document.activeElement as HTMLElement).dataset.control) || null;
    const step = explanation.steps[position];
    const notes = step.actions.flatMap(action => action.type === "annotate" ? [`${ctx.nodeName(action.nodeId)}: ${action.text}`]
      : action.type === "show-evidence" ? action.evidenceIds.slice(0, 4).map(ctx.evidenceName) : []);
    const listOpen = root.querySelector<HTMLDetailsElement>(".player-proposal details")?.open;
    const last = position === explanation.steps.length - 1;
    root.replaceChildren(
      el("img", { src: ctx.mascot, alt: "", width: 52, height: 60 }),
      el("div", { class: "player-body" },
        el("header", {}, el("strong", {}, explanation.title), el("span", { class: `badge ${step.certainty}`, title: CERTAINTY[step.certainty].detail }, CERTAINTY[step.certainty].label)),
        el("p", { "aria-live": "polite" }, step.text),
        step.work?.length ? work(step.work) : null,
        notes.length ? el("details", {}, el("summary", {}, `Evidence and notes (${notes.length})`), el("ul", {}, ...notes.map(note => el("li", {}, note)))) : null,
        contradictions.length ? el("div", { class: "player-warning", role: "alert" }, el("strong", {}, "This answer contradicts something"), el("ul", {}, ...contradictions.map(text => el("li", {}, text)))) : null,
        suggestion()),
      el("div", { class: "player-controls" }, ...(explanation.steps.length > 1 ? [
        iconButton("undo", "Replay from the start", () => go(0), { "data-control": "replay" }),
        iconButton(playing ? "pause" : "run", playing ? "Pause" : "Play", toggle, { "data-control": "toggle" }),
        iconButton("chevron", "Previous step", () => go(position - 1), { "data-control": "previous", disabled: position === 0 }),
        el("span", {}, `${position + 1} / ${explanation.steps.length}`),
        iconButton("chevron", "Next step", () => go(position + 1), { "data-control": "next", disabled: last })] : []),
        iconButton("close", "Dismiss explanation (Esc)", dismiss, { "data-control": "dismiss" })));
    root.hidden = false;
    const list = root.querySelector<HTMLDetailsElement>(".player-proposal details");
    if (list && listOpen !== undefined) list.open = listOpen;
    // At either end the pressed button turns off, so the keyboard moves to its neighbour instead of getting lost.
    if (focused) for (const control of [focused, focused === "next" ? "previous" : "next", "dismiss"]) {
      const button = root.querySelector<HTMLButtonElement>(`[data-control="${control}"]:not(:disabled)`);
      if (button) { button.focus(); break; }
    }
  }
  function dismiss(): void {
    if (!explanation) return;
    clearTimeout(timer);
    explanation = null;
    proposal = undefined;
    playing = false;
    root.hidden = true;
    root.replaceChildren();
    ctx.clear();
  }
  return {
    play(next: RevimExplanation, suggested?: Proposal, conflicts: string[] = []) { explanation = next; contradictions = conflicts; playing = false; proposal = suggested; progress = "ready"; problem = ""; root.replaceChildren(); go(0); },
    /** An answer about an older proposal is ignored. */
    settle(id: string, state: "ready" | "applied", error = "") { if (proposal?.id === id) { progress = state; problem = error; render(); } },
    dismiss,
    get active() { return explanation !== null; }
  };
}
