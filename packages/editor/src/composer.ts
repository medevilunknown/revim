// The question box and its controls. A control appears only when the connected model or this computer supports it.
import { el, icon, iconButton } from "./dom.js";
import type { AskMode, Attachment, EditorHost, HostMessage } from "./host.js";

type Connections = Omit<Extract<HostMessage, { type: "connections" }>, "type">;
type Voice = Extract<HostMessage, { type: "voice" }>;
const MODES: Record<AskMode, { label: string; hint: string; button: string }> = {
  ask: { label: "Ask", hint: "Answers only. Nothing changes.", button: "Ask" },
  map: { label: "Edit map", hint: "May suggest changes to the map. You approve them. Code is not touched.", button: "Ask" },
  agent: { label: "Agent", hint: "Starts your coding agent in the terminal. It can change code, and asks as it usually does.", button: "Start" }
};
const EFFORT: Record<string, string> = { low: "Low", medium: "Medium", high: "High", xhigh: "Very high", max: "Highest" };

export function createComposer(host: EditorHost) {
  let subject: string | undefined, busy = false, listening = false, talking = false, lastMode = "";
  let state: Connections = { agents: [] };
  let attached: Attachment[] = [];
  const question = el("textarea", { rows: 2, maxlength: 4000, "aria-label": "Ask your AI" });
  const answer = el("p", { class: "quiet", role: "status" });
  const chips = el("div", { class: "attached" });
  const mode = el("select", { "aria-label": "What it may do" }, ...(Object.keys(MODES) as AskMode[]).map(id => el("option", { value: id, title: MODES[id].hint }, MODES[id].label)));
  mode.value = "map";
  const hint = el("small", { class: "mode-hint" });
  const model = el("select", { "aria-label": "Model" }), effort = el("select", { "aria-label": "Effort", title: "Effort: how hard the model thinks. The first entry leaves it to the model" });
  const post = (type: "chooseAi" | "connectAgent" | "startAgent") => host.post({ type });
  model.addEventListener("change", () => { if (model.value === "\u0000other") { post("chooseAi"); drawControls(); } else host.post({ type: "setModel", model: model.value }); });
  effort.addEventListener("change", () => host.post({ type: "setEffort", effort: effort.value }));
  mode.addEventListener("change", drawControls);

  // One native menu for what can go along with a question.
  const add = el("select", { class: "add", "aria-label": "Add to the question" }, el("option", { value: "" }, "+"), el("option", { value: "files" }, "Files from the project"), el("option", { value: "changes" }, "What changed since the last commit"), el("option", { value: "problems" }, "Known problems"));
  add.addEventListener("change", () => {
    const kind = add.value; add.value = "";
    if (kind === "files") host.post({ type: "attachFiles" });
    else if (kind) attach([{ kind: kind as "changes" | "problems", label: kind === "changes" ? "Recent changes" : "Known problems" }]);
  });
  function attach(items: Attachment[]): void {
    for (const item of items) if (attached.length < 10 && !attached.some(known => known.kind === item.kind && known.label === item.label)) attached.push(item);
    chips.replaceChildren(...attached.map(item => el("span", { class: "chip" }, icon(item.kind === "files" ? "file" : item.kind === "changes" ? "compare" : "problem"), item.label, iconButton("close", `Leave out ${item.label}`, () => { attached = attached.filter(other => other !== item); attach([]); }))));
  }

  const microphone = iconButton("microphone", "Record your question", () => { if (listening) host.post({ type: "record", on: false }); else { stopTalking(); host.post({ type: "record", on: true }); } });
  const call = iconButton("voice", "Talk with it", () => { talking = !talking; if (talking) host.post({ type: "record", on: true, handsFree: true }); else { stopTalking(); if (listening) host.post({ type: "record", on: false }); } drawControls(); });
  const send = el("button", { type: "submit", class: "send" }, "Ask");
  const form = el("form", { class: "ask-form composer" }, chips, question, el("div", { class: "controls" }, add, mode, model, effort, el("i"), microphone, call, send), hint, answer);
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (busy) { host.post({ type: "stopAsking" }); return; }
    if (!question.value.trim()) { question.focus(); return; }
    host.post({ type: "ask", question: question.value.trim(), mode: mode.value as AskMode, attached, ...(subject ? { nodeId: subject } : {}) });
  });
  question.addEventListener("keydown", event => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!busy) form.requestSubmit(); } });

  function drawControls(): void {
    const { ai, voice, canStartAgent } = state, chosen = MODES[mode.value as AskMode] ?? MODES.map;
    mode.querySelector<HTMLOptionElement>('[value="agent"]')!.hidden = !canStartAgent;
    if (mode.value === "agent" && !canStartAgent) mode.value = "map";
    form.classList.toggle("connected", Boolean(ai || canStartAgent));
    model.hidden = !ai;
    if (ai) {
      const known = ai.models.some(item => item.id === ai.model);
      model.replaceChildren(...(known ? [] : [el("option", { value: ai.model }, ai.model || "Auto")]), ...ai.models.map(item => el("option", { value: item.id }, item.label)), el("option", { value: "\u0000other" }, "Another AI…"));
      model.value = ai.model;
      effort.replaceChildren(el("option", { value: "" }, "Effort"), ...ai.efforts.map(id => el("option", { value: id }, EFFORT[id] ?? id)));
      effort.value = ai.effort;
    }
    effort.hidden = !ai?.efforts.length;
    microphone.hidden = call.hidden = !voice;
    // Without a recorder both buttons say how to dictate and how to set one up.
    microphone.classList.toggle("on", listening); microphone.setAttribute("aria-pressed", String(listening));
    call.classList.toggle("on", talking); call.setAttribute("aria-pressed", String(talking)); call.title = talking ? "Stop talking with it" : "Talk with it: it listens, answers aloud and listens again";
    send.textContent = busy ? "Stop" : chosen.button;
    if (lastMode !== mode.value) hint.textContent = chosen.hint;
    lastMode = mode.value;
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
    if (busy && next === "idle") { question.value = ""; attached = []; attach([]); }
    busy = next === "busy";
    if (next === "error") talking = false;
    answer.textContent = message;
    answer.classList.toggle("error", next === "error");
    drawControls();
  }

  // Who is connected, and what can be changed about it. One element, so that news replaces it in place.
  const note = el("div", { class: "connections" });
  const act = (label: string, type: "chooseAi" | "connectAgent" | "startAgent") => el("button", { type: "button", class: "text-button", onclick: () => post(type) }, label);
  function setConnections(next: Connections): void {
    state = next;
    const { agents, waiting, ai } = next, used = (value: string) => new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    note.replaceChildren(
      ai ? el("p", {}, `Answers come from ${ai.name}.`) : el("p", {}, "No AI answers here yet. ", act("Choose an AI", "chooseAi")),
      ...agents.map(agent => el("p", { class: "connected" }, icon("check"), el("span", {}, `${agent.name} is connected${agent.lastUsedAt ? `, last used ${used(agent.lastUsedAt)}` : ""}. `, act("Start it with another model", "startAgent")))),
      ...(waiting ? [el("p", {}, `Waiting for ${waiting}. Start a new session in this folder. `, act("Start it", "startAgent"))] : []),
      ...(!agents.length && !waiting ? [el("p", {}, "No coding agent is connected right now. ", act("Connect yours", "connectAgent"), " or ", act("start one", "startAgent"))] : []));
    drawControls();
  }
  setConnections(state);
  const element = el("div", {}, form, note);
  /** The same box moves between panels, so a half-typed question survives live updates. */
  const show = (nodeId: string | undefined, title: string) => { subject = nodeId; question.placeholder = `Ask about ${title}, or describe a change`; return element; };
  return { show, setAssistant, setConnections, setVoice, attach, speak };
}
