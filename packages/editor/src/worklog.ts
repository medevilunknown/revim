// What the coding agent does and asks, as a conversation. All text is shown literally.
import { el } from "./dom.js";
import type { WorkAnswer, WorkEvent, WorkQuestion } from "./host.js";

const MAX_ENTRIES = 200;

export function createWorkLog(answer: (id: string, answer: WorkAnswer) => void) {
  const element = el("div", { class: "work-log", role: "log", "aria-label": "Claude Code", tabindex: 0, hidden: true });
  const open = new Map<string, HTMLElement>();
  let steps: { box: HTMLDetailsElement; latest: HTMLElement; list: HTMLElement; count: number } | undefined;
  // The newest entry stays in view unless the reader has scrolled back.
  let atEnd = true, position = 0;
  element.addEventListener("scroll", () => { position = element.scrollTop; atEnd = position + element.clientHeight >= element.scrollHeight - 24; });
  const settle = () => { element.scrollTop = atEnd ? element.scrollHeight : position; };

  function append(entry: HTMLElement): void {
    steps = undefined;
    element.append(entry);
    while (element.childElementCount > MAX_ENTRIES && !open.size) element.firstElementChild!.remove();
  }
  function step(text: string): void {
    if (!steps) {
      const latest = el("summary"), list = el("ul"), box = el("details", { class: "steps" }, latest, list);
      append(box);
      steps = { box, latest, list, count: 0 };
    }
    steps.count += 1;
    steps.list.append(el("li", {}, text));
    steps.latest.textContent = steps.count > 1 ? `${text} (${steps.count} steps)` : text;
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
        case "request": atEnd = true; append(el("p", { class: "request" }, event.text)); break;
        case "step": step(event.text); break;
        case "said": append(el("p", {}, event.text)); break;
        case "question": atEnd = true; ask(event.question); break;
        case "withdrawn": close(event.id, "No longer needed."); break;
        case "end": for (const id of [...open.keys()]) close(id, "No longer needed."); if (event.text) append(el("p", { class: "end" }, event.text)); break;
        case "clear": open.clear(); steps = undefined; element.replaceChildren(); element.hidden = true;
      }
      settle();
    },
    /** The box moves between panels, which would otherwise scroll it back to the top. */
    moved(): void { requestAnimationFrame(settle); }
  };
}
