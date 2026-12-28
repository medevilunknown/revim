// What was asked, and what the AI thinks, does, asks and answers, as a conversation. All text is shown literally.
import { el } from "./dom.js";
import type { WorkAnswer, WorkEvent, WorkQuestion } from "./host.js";

const MAX_ENTRIES = 200;

export function createWorkLog(answer: (id: string, answer: WorkAnswer) => void) {
  const element = el("div", { class: "work-log", role: "log", "aria-label": "Conversation", tabindex: 0, hidden: true });
  const open = new Map<string, HTMLElement>();
  const steps = new Map<string, HTMLElement>();
  let list: HTMLElement | undefined, draft: HTMLElement | undefined;
  let thought: { box: HTMLDetailsElement; title: HTMLElement; text: HTMLElement; since: number } | undefined;
  // The last line shows that something is still going on, also while no news arrives. It is not read aloud every second.
  const label = el("span"), clock = el("span"), foot = el("p", { class: "working", "aria-live": "off" }, el("i"), label, clock);
  let timer: ReturnType<typeof setInterval> | undefined, began = 0;
  const seconds = (since: number) => { const all = Math.max(1, Math.round((Date.now() - since) / 1000)); return all < 60 ? `${all}s` : `${Math.floor(all / 60)}m ${all % 60}s`; };
  function tick(): void {
    label.textContent = open.size ? "Waiting for your answer" : thought ? "Thinking" : draft ? "Writing" : "Working";
    clock.textContent = seconds(began);
  }
  function rest(): void {
    clearInterval(timer); timer = undefined; foot.remove();
    for (const item of steps.values()) item.className = "";
    steps.clear();
  }
  // The newest entry stays in view unless the reader has scrolled back.
  let atEnd = true, position = 0;
  element.addEventListener("scroll", () => { position = element.scrollTop; atEnd = position + element.clientHeight >= element.scrollHeight - 24; });
  const settle = () => { element.scrollTop = atEnd ? element.scrollHeight : position; };

  function append(entry: HTMLElement): void {
    endThought(); list = draft = undefined;
    if (foot.parentNode) foot.before(entry); else element.append(entry);
    while (element.childElementCount > MAX_ENTRIES && !open.size) element.firstElementChild!.remove();
  }
  function endThought(): void {
    if (!thought) return;
    const { box, title, text, since } = thought;
    thought = undefined;
    title.textContent = `Thought for ${seconds(since)}`;
    // Some models keep their thoughts to themselves, so there may be nothing to unfold.
    if (text.textContent?.trim()) box.open = false; else box.replaceWith(el("p", { class: "thought" }, title.textContent));
  }
  function think(piece: string): void {
    if (!thought) {
      const title = el("summary", {}, "Thinking"), text = el("p", { "aria-live": "off" }), box = el("details", { class: "thought", open: true }, title, text);
      append(box);
      thought = { box, title, text, since: Date.now() };
    }
    thought.text.append(piece);
    thought.text.scrollTop = thought.text.scrollHeight;
  }
  function step(text: string, id?: string): void {
    if (!list) { const next = el("ul", { class: "steps" }); append(next); list = next; }
    endThought(); draft = undefined;
    const item = el("li", { class: id ? "running" : "done" }, text);
    list.append(item);
    if (id) steps.set(id, item);
  }
  function stepDone(id: string, failed?: boolean): void {
    const item = steps.get(id);
    if (!item) return;
    steps.delete(id);
    item.className = failed ? "failed" : "done";
    if (failed) item.append(el("small", {}, " did not work"));
  }
  function write(piece: string): void {
    if (!draft) { const next = el("p"); append(next); draft = next; }
    draft.append(piece);
  }
  function said(text: string): void {
    if (draft) draft.textContent = text; else append(el("p", {}, text));
    draft = undefined;
  }
  /** Leaves one line behind, so that the conversation shows what was decided. */
  function close(id: string, outcome: string): void {
    const card = open.get(id);
    if (!card) return;
    const focused = card.contains(document.activeElement);
    open.delete(id);
    card.replaceWith(el("p", { class: "end" }, outcome));
    if (focused) element.focus();
  }

  function ask(question: WorkQuestion): void {
    const { id, title, detail, note, choices = [] } = question, name = title.replace(/\?$/, "");
    const reply = (value: WorkAnswer, outcome: string) => { answer(id, value); close(id, outcome); };
    const groups = choices.map(({ question: words, many, options }, at) => {
      const inputs = options.map(option => el("input", { type: many ? "checkbox" : "radio", name: `${id}-${at}`, value: option.label }));
      const own = el("input", { type: "text", maxlength: 2000, placeholder: "Or write your own answer", "aria-label": `Your own answer to: ${words}` });
      // One answer means one: words of your own take the place of a picked option.
      own.addEventListener("input", () => { if (!many && own.value.trim()) for (const input of inputs) input.checked = false; });
      for (const input of inputs) input.addEventListener("change", () => { if (!many) own.value = ""; });
      return { box: el("fieldset", {}, el("legend", {}, words), ...options.map((option, index) => el("label", {}, inputs[index], el("span", {}, option.label, option.detail ? el("small", {}, option.detail) : null))), own),
        read: () => [...inputs.filter(input => input.checked).map(input => input.value), own.value.trim()].filter(Boolean).join(", ") };
    });
    const answers = () => groups.map(group => group.read());
    const yes = question.kind === "choice" ? () => { const given = answers(); reply({ allow: true, answers: given }, `You answered: ${given.join("; ")}`); }
      : () => reply({ allow: true }, question.kind === "plan" ? "You approved the plan." : `Allowed: ${name}`);
    const allow = el("button", { type: "button", class: "primary", onclick: yes, disabled: groups.length > 0 }, question.allow);
    const card = el("div", { class: "work-question", role: "group", "aria-label": title },
      el("strong", {}, title), note ? el("p", {}, note) : null, detail ? el("pre", { tabindex: 0 }, detail) : null, ...groups.map(group => group.box),
      el("div", { class: "answers" }, allow,
        question.always ? el("button", { type: "button", onclick: () => reply({ allow: true, always: true }, `Allowed for this task: ${name}`) }, question.always) : null,
        el("button", { type: "button", onclick: () => reply({ allow: false }, question.kind === "plan" ? "Not approved. Say below what should be different." : question.kind === "choice" ? "Skipped." : `Not allowed: ${name}`) }, question.deny)));
    const check = () => { allow.disabled = answers().some(value => !value); };
    if (groups.length) { card.addEventListener("input", check); card.addEventListener("change", check); }
    append(card);
    open.set(id, card);
  }

  return {
    element,
    add(event: WorkEvent): void {
      element.hidden = false;
      switch (event.kind) {
        case "request":
          for (const id of [...open.keys()]) close(id, "No longer needed.");
          rest(); atEnd = true; append(el("p", { class: "request" }, event.text));
          began = Date.now(); element.append(foot); timer = setInterval(tick, 1000); break;
        case "thinking": think(event.text); break;
        case "writing": write(event.text); break;
        case "step": step(event.text, event.id); break;
        case "stepDone": stepDone(event.id, event.failed); break;
        case "said": said(event.text); break;
        case "checked": append(el("div", { class: "checked" }, el("strong", {}, "What changed in the code"), ...event.text.split("\n").map(line => el("p", {}, line)))); break;
        case "warning": append(el("p", { class: "warning", role: "alert" }, event.text)); break;
        case "question": atEnd = true; ask(event.question); break;
        case "withdrawn": close(event.id, "No longer needed."); break;
        case "end": for (const id of [...open.keys()]) close(id, "No longer needed."); endThought(); rest(); if (event.text) append(el("p", { class: "end" }, event.text)); break;
        case "clear": open.clear(); rest(); thought = undefined; list = draft = undefined; element.replaceChildren(); element.hidden = true;
      }
      if (timer) tick();
      settle();
    },
    /** The box moves between panels, which scrolls it back to the top. Waiting for the next frame would let a click land beside its button. */
    moved(): void { if (element.isConnected) settle(); }
  };
}
