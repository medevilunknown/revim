// VS Code webview bridge. All workspace access stays in the extension host.
import { mountEditor } from "../editor.js";
import type { EditorMessage, HostMessage } from "../host.js";

declare function acquireVsCodeApi(): { postMessage(message: EditorMessage): void; getState(): unknown; setState(state: unknown): void };

const api = acquireVsCodeApi();
const root = document.getElementById("revim")!;
mountEditor(root, {
  post: message => api.postMessage(message),
  // Only the extension host can post into a webview's own window, and it validates documents first.
  onMessage: listener => window.addEventListener("message", event => { if (event.data && typeof event.data.type === "string") listener(event.data as HostMessage); }),
  getState: () => api.getState(),
  setState: state => api.setState(state),
  capabilities: { edit: true, source: true, liveSync: root.dataset.live === "true", explanations: true, analyze: true, ask: true, project: root.dataset.project === "true" },
  mascot: state => `${root.dataset.mascot}/${state}.svg`
});
