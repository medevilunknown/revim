// Plays a validated explanation as visual steps. All text is rendered literally.
import type { RevimExplanation, ExplanationStep } from "@revim/core";
import { el, iconButton } from "./dom.js";
import { CERTAINTY } from "./grammar.js";

export interface PlayerContext {
  mascot: string;
  apply(step: ExplanationStep): void;
  clear(): void;
  nodeName(id: string): string;
  evidenceName(id: string): string;
}
export function createPlayer(root: HTMLElement, ctx: PlayerContext) {
  let explanation: RevimExplanation | null = null;
  let position = 0;
  let playing = false;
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
    ctx.apply(explanation.steps[position]);
    render();
    schedule();
  };
  const toggle = () => {
    playing = !playing;
    if (playing && explanation && position === explanation.steps.length - 1) go(0); else { render(); schedule(); }
  };
  function render(): void {
    if (!explanation) return;
    const focused = (root.contains(document.activeElement) && (document.activeElement as HTMLElement).dataset.control) || null;
    const step = explanation.steps[position];
    const notes = step.actions.flatMap(action => action.type === "annotate" ? [`${ctx.nodeName(action.nodeId)}: ${action.text}`]
      : action.type === "show-evidence" ? action.evidenceIds.slice(0, 4).map(ctx.evidenceName) : []);
    const last = position === explanation.steps.length - 1;
    root.replaceChildren(
      el("img", { src: ctx.mascot, alt: "", width: 52, height: 60 }),
      el("div", { class: "player-body" },
        el("header", {}, el("strong", {}, explanation.title), el("span", { class: `badge ${step.certainty}`, title: CERTAINTY[step.certainty].detail }, CERTAINTY[step.certainty].label)),
        el("p", { "aria-live": "polite" }, step.text),
        notes.length ? el("details", {}, el("summary", {}, `Evidence and notes (${notes.length})`), el("ul", {}, ...notes.map(note => el("li", {}, note)))) : null),
      el("div", { class: "player-controls" },
        iconButton("undo", "Replay from the start", () => go(0), { "data-control": "replay" }),
        iconButton(playing ? "pause" : "run", playing ? "Pause" : "Play", toggle, { "data-control": "toggle" }),
        el("span", {}, `${position + 1} / ${explanation.steps.length}`),
        iconButton("chevron", "Next step", () => go(position + 1), { "data-control": "next", disabled: last }),
        iconButton("close", "Dismiss explanation (Esc)", dismiss, { "data-control": "dismiss" })));
    root.hidden = false;
    if (focused) root.querySelector<HTMLElement>(`[data-control="${focused}"]`)?.focus();
  }
  function dismiss(): void {
    if (!explanation) return;
    clearTimeout(timer);
    explanation = null;
    playing = false;
    root.hidden = true;
    root.replaceChildren();
    ctx.clear();
  }
  return {
    play(next: RevimExplanation) { explanation = next; playing = false; go(0); },
    dismiss,
    get active() { return explanation !== null; }
  };
}
