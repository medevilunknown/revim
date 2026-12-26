// Read-only bridge for a self-contained HTML export. No network, storage or source access.
import type { RevimDocument } from "@revim/core";
import { mountEditor } from "../editor.js";
import type { HostMessage } from "../host.js";

const read = (id: string) => JSON.parse(document.getElementById(id)!.textContent!);
const model = read("revim-document") as RevimDocument;
const mascots = read("revim-mascots") as Record<string, string>;
let deliver: (message: HostMessage) => void = () => undefined;
let state: unknown = null;

const light = matchMedia("(prefers-color-scheme: light)");
const theme = () => { document.body.className = light.matches ? "vscode-light" : "vscode-dark"; };
theme();
light.addEventListener("change", theme);

mountEditor(document.getElementById("revim")!, {
  post(message) {
    if (message.type === "ready") deliver({ type: "document", document: model, error: null });
    if (message.type === "copyText") void navigator.clipboard?.writeText(message.text);
  },
  onMessage(listener) { deliver = listener; },
  getState: () => state,
  setState(next) { state = next; },
  capabilities: { edit: false, source: false, liveSync: false, explanations: false, analyze: false, ask: false, project: false },
  mascot: name => mascots[name] ?? ""
});
