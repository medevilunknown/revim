// The question box and its controls. A control appears only when the connected model or this computer supports it.
import { el, icon, iconButton } from "./dom.js";
import { createPicker, type PickerItem } from "./picker.js";
import { createWorkLog } from "./worklog.js";
import type { AskMode, Attachment, EditorHost, HostMessage, WorkEvent } from "./host.js";

type Connections = Omit<Extract<HostMessage, { type: "connections" }>, "type">;
type Voice = Extract<HostMessage, { type: "voice" }>;
// The last four are the modes of Claude Code, under the names it uses.
const MODES: Record<AskMode, { label: string; hint: string; button: string }> = {
  ask: { label: "Ask", hint: "Answers only. Nothing changes.", button: "Ask" },
  map: { label: "Edit map", hint: "May suggest changes to the map. You approve them. Code is not touched.", button: "Ask" },
  manual: { label: "Manual", hint: "Asks you before it edits files and before most commands.", button: "Start" },
  acceptEdits: { label: "Accept edits", hint: "Changes project files without asking. Still asks before most commands.", button: "Start" },
  plan: { label: "Plan", hint: "Reads the code and shows you a plan before it changes anything.", button: "Start" },
  auto: { label: "Auto", hint: "Goes ahead with what it judges to be low risk, blocks the rest and rarely asks.", button: "Start" }
};
const OTHER = "\u0000other";
const isAgent = (mode: AskMode) => mode !== "ask" && mode !== "map";
const EFFORT: Record<string, string> = { low: "Low", medium: "Medium", high: "High", xhigh: "Very high", max: "Highest" };

export function createComposer(host: EditorHost) {
  let subject: string | undefined, busy = false, listening = false, talking = false, mode: AskMode = "map", modeChosen = false;
  let state: Connections = { agents: [] };
  let attached: Attachment[] = [];
  let last: { text: string; attached: Attachment[] } | undefined;
  const question = el("textarea", { rows: 2, maxlength: 4000, "aria-label": "Ask your AI" });
  const answer = el("p", { class: "quiet", role: "status" });
  const chips = el("div", { class: "attached" });
  const hint = el("small", { class: "mode-hint" });
  const post = (type: "chooseAi" | "connectAgent" | "startAgent") => host.post({ type });
  const modes = createPicker("Mode", id => { mode = id as AskMode; modeChosen = true; host.post({ type: "setMode", mode }); drawControls(); });
  const model = createPicker("Model", id => { if (id === OTHER) post("chooseAi"); else host.post({ type: "setModel", model: id }); });
  const effort = createPicker("Effort", id => host.post({ type: "setEffort", effort: id }));

  // One native menu for what can go along with a question.
  const add = el("select", { class: "add", "aria-label": "Add to the question" }, el("option", { value: "" }, "+"), el("option", { value: "files" }, "Files from the project"), el("option", { value: "changes" }, "What changed since the last commit"), el("option", { value: "problems" }, "Known problems"), el("option", { value: "new" }, "Start a new conversation"));
  add.addEventListener("change", () => {
    const kind = add.value; add.value = "";
    if (kind === "new") host.post({ type: "newConversation" });
    else if (kind === "files") host.post({ type: "attachFiles" });
    else if (kind) attach([{ kind: kind as "changes" | "problems", label: kind === "changes" ? "Recent changes" : "Known problems" }]);
  });
  function attach(items: Attachment[]): void {
    for (const item of items) if (attached.length < 10 && !attached.some(known => known.kind === item.kind && known.label === item.label)) attached.push(item);
    chips.replaceChildren(...attached.map(item => el("span", { class: "chip" }, icon(item.kind === "files" ? "file" : item.kind === "changes" ? "compare" : "problem"), item.label, iconButton("close", `Leave out ${item.label}`, () => { attached = attached.filter(other => other !== item); attach([]); }))));
  }

  const microphone = iconButton("microphone", "Record your question", () => { if (listening) host.post({ type: "record", on: false }); else { stopTalking(); host.post({ type: "record", on: true }); } });
  const call = iconButton("voice", "Talk with it", () => { talking = !talking; if (talking) host.post({ type: "record", on: true, handsFree: true }); else { stopTalking(); if (listening) host.post({ type: "record", on: false }); } drawControls(); });
  const send = el("button", { type: "submit", class: "send" }, "Ask");
  const form = el("form", { class: "ask-form composer" }, chips, question, el("div", { class: "controls" }, add, modes.element, model.element, effort.element, el("i"), microphone, call, send), hint, answer);
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (busy) { host.post({ type: "stopAsking" }); return; }
    if (!question.value.trim()) { question.focus(); return; }
    host.post({ type: "ask", question: question.value.trim(), mode, attached, ...(subject ? { nodeId: subject } : {}) });
    // The conversation shows what was asked, so the box is free for the next message.
    last = { text: question.value, attached };
    question.value = ""; attached = []; attach([]);
  });
  question.addEventListener("keydown", event => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!busy) form.requestSubmit(); } });

  function drawControls(): void {
    const { ai, voice, canStartAgent } = state, current = ai?.models.find(item => item.id === ai.model);
    const noAuto = Boolean(ai?.agent && current?.auto === false);
    if (isAgent(mode) && !canStartAgent) mode = "map";
    if (mode === "auto" && noAuto) mode = "manual";
    const agentMode = isAgent(mode);
    modes.set((Object.keys(MODES) as AskMode[]).filter(id => canStartAgent || !isAgent(id)).map((id): PickerItem => ({ id, label: MODES[id].label, detail: id === "auto" && noAuto ? `${current!.label} does not support this mode.` : MODES[id].hint,
      ...(id === "ask" ? { group: "Answers here" } : id === "manual" ? { group: "Claude Code works here" } : {}), ...(id === "auto" && noAuto ? { disabled: true } : {}) })), mode);
    form.classList.toggle("connected", Boolean(ai || canStartAgent));
    // The model of another AI has no say in what the coding agent does.
    model.element.hidden = !ai || agentMode && !ai.agent;
    if (ai) {
      const usual = ai.models.filter(item => !item.more), more = ai.models.filter(item => item.more), row = ({ id, label, detail }: PickerItem): PickerItem => ({ id, label, detail });
      model.set([...(current ? [] : [{ id: ai.model, label: ai.model || "Default" }]), ...usual.map(row), ...more.map((item, at) => ({ ...row(item), ...(at ? {} : { group: "More models" }) })), { id: OTHER, label: "Another AI…", group: "Other services" }],
        ai.model, current?.label.replace(/ \(.*\)$/, ""));
      effort.set([{ id: "", label: "Automatic", detail: "The model's own setting" }, ...ai.efforts.map(id => ({ id, label: EFFORT[id] ?? id }))], ai.effort, ai.effort ? undefined : "Effort");
    }
    effort.element.hidden = model.element.hidden || !ai?.efforts.length;
    microphone.hidden = call.hidden = !voice;
    // Without a recorder both buttons say how to dictate and how to set one up.
    microphone.classList.toggle("on", listening); microphone.setAttribute("aria-pressed", String(listening));
    call.classList.toggle("on", talking); call.setAttribute("aria-pressed", String(talking)); call.title = talking ? "Stop talking with it" : "Talk with it: it listens, answers aloud and listens again";
    send.textContent = busy ? "Stop" : MODES[mode].button;
    if (hint.textContent !== MODES[mode].hint) hint.textContent = MODES[mode].hint;
  }

  // Answers are read out by the voices of this computer.
  const stopTalking = () => { if ("speechSynthesis" in window) speechSynthesis.cancel(); };
  function speak(text: string): void {
    if (!talking || !("speechSynthesis" in window)) return;
    const saying = new SpeechSynthesisUtterance(text);
    saying.onend = () => { if (talking && !listening) host.post({ type: "record", on: true, handsFree: true }); };
    speechSynthesis.cancel(); speechSynthesis.speak(saying);
  }
  function setVoice(message: Voice): void {
    listening = message.state === "recording";
    answer.textContent = { recording: talking ? "Listening. Pause when you are done." : "Recording. Press the microphone again to stop.", writing: "Writing down what you said…", idle: "", error: message.message ?? "" }[message.state];
    answer.classList.toggle("error", message.state === "error");
    if (message.state === "error" || message.state === "idle" && !message.text) talking = false; // Nobody spoke, so the conversation is over.
    if (message.text) { question.value = `${question.value.trim()} ${message.text}`.trim().slice(0, 4000); if (talking) form.requestSubmit(); else question.focus(); }
    drawControls();
  }
  function setAssistant(next: "busy" | "idle" | "error", message: string): void {
    busy = next === "busy";
    // A question that got no answer comes back, unless the next one is already being typed.
    if (next === "error") { talking = false; if (last && !question.value) { question.value = last.text; if (!attached.length) attach(last.attached); } }
    if (!busy) last = undefined;
    answer.textContent = message;
    answer.classList.toggle("error", next === "error");
    drawControls();
  }

  // Who is connected, and what can be changed about it. One element, so that news replaces it in place.
  const note = el("div", { class: "connections" });
  const act = (label: string, type: "chooseAi" | "connectAgent" | "startAgent") => el("button", { type: "button", class: "text-button", onclick: () => post(type) }, label);
  function setConnections(next: Connections): void {
    state = next;
    if (!modeChosen && next.mode && next.mode in MODES) { mode = next.mode; modeChosen = true; }
    const { agents, waiting, ai } = next, used = (value: string) => new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    note.replaceChildren(
      ai ? el("p", {}, `Answers come from ${ai.name}.`) : el("p", {}, "No AI answers here yet. ", act("Choose an AI", "chooseAi")),
      ...agents.map(agent => el("p", { class: "connected" }, icon("check"), el("span", {}, `${agent.name} is connected${agent.lastUsedAt ? `, last used ${used(agent.lastUsedAt)}` : ""}. `, act("Open it in a terminal", "startAgent")))),
      ...(waiting ? [el("p", {}, `Waiting for ${waiting}. Start a new session in this folder. `, act("Start it", "startAgent"))] : []),
      ...(!agents.length && !waiting ? [next.canStartAgent ? el("p", {}, "Claude Code can work here: choose Manual, Accept edits, Plan or Auto. ", act("Connect another agent", "connectAgent")) : el("p", {}, "No coding agent is connected right now. ", act("Connect yours", "connectAgent"))] : []));
    drawControls();
  }
  setConnections(state);
  const log = createWorkLog((id, answer) => host.post({ type: "answerWork", id, answer }));
  let said = "";
  function showWork(event: WorkEvent): void {
    log.add(event);
    if (event.kind === "said") said = event.text;
    if (event.kind === "end") { if (said) speak(said); said = ""; }
  }
  const element = el("div", {}, log.element, form, note);
  /** The same box moves between panels, so a half-typed question survives live updates. */
  const show = (nodeId: string | undefined, title: string) => {
    subject = nodeId; question.placeholder = `Ask about ${title}, or describe a change`;
    // The caller is about to move this box into a new panel, which takes the cursor out of it.
    const typing = document.activeElement;
    if (typing instanceof HTMLElement && element.contains(typing)) queueMicrotask(() => { if (typing.isConnected && document.activeElement === document.body) typing.focus({ preventScroll: true }); });
    return element;
  };
  /** Ready to type a task. A mode that only answers gives way to the one that asks before each change. */
  function begin(): void {
    if (state.canStartAgent && !isAgent(mode)) { mode = "manual"; modeChosen = true; host.post({ type: "setMode", mode }); drawControls(); }
    question.scrollIntoView({ block: "nearest" }); question.focus();
    // VS Code gives a panel it has just shown the keyboard a moment later, which takes the cursor out again.
    const again = () => { if (document.activeElement === document.body) question.focus({ preventScroll: true }); };
    addEventListener("focus", again);
    setTimeout(() => removeEventListener("focus", again), 3000);
  }
  return { show, begin, isShown: () => element.isConnected, showWork, setAssistant, setConnections, setVoice, attach, moved: log.moved };
}
