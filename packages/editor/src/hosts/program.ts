// Shows one program inside another page, which sends what the compiler said and gets told what the reader opens.
// The page around it has to come from the same address. Nothing is stored, sent anywhere or run.
import { compareMaps, describeChangeset, readProgram, type RevimDocument } from "@revim/core";
import { mountEditor } from "../editor.js";
import type { HostMessage } from "../host.js";

/** From the page: the output of `anvil graph` and the source it describes. `compare` marks what changed since `before`. */
type Request = { type: "program"; graph: unknown; source: string; theme?: "light" | "dark" } | { type: "compare" } | { type: "theme"; theme: "light" | "dark" };

let deliver: (message: HostMessage) => void = () => undefined;
let ready = false, state: unknown = null, lines: string[] = [], waiting: Request | undefined;
let now: RevimDocument | undefined, before: RevimDocument | undefined, shown = "";

const tell = (message: object) => { if (parent !== window) parent.postMessage({ from: "revim", ...message }, location.origin); };
const setTheme = (theme: "light" | "dark") => { document.body.className = `vscode-${theme}`; };
setTheme(matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");

function receive(request: Request): void {
  if (request.type === "theme") { setTheme(request.theme); return; }
  if (request.type === "compare") {
    if (before) deliver({ type: "baseline", label: "the version before", nodes: before.nodes, relationships: before.relationships });
    return;
  }
  if (request.theme) setTheme(request.theme);
  try {
    const { document: next, findings } = readProgram(request.graph, request.source);
    // Asking for the same program again must not erase what it is compared with.
    if (request.source !== shown) { before = now; shown = request.source; }
    now = next;
    lines = request.source.split("\n");
    deliver({ type: "document", document: next, error: null });
    deliver({ type: "records", tasks: [], findings, runs: [] });
    const changes = before && compareMaps(before, next);
    tell({ type: "shown", functions: next.nodes.length, broken: findings.flatMap(run => run.findings).filter(item => item.level === "error").length, changes: changes?.areas.length ? describeChangeset(changes) : null });
  } catch (error) { tell({ type: "failed", message: error instanceof Error ? error.message : String(error) }); }
}

addEventListener("message", event => {
  if (event.origin !== location.origin || event.source !== parent || typeof event.data !== "object" || !["program", "compare", "theme"].includes(event.data?.type)) return;
  if (ready) receive(event.data as Request); else waiting = event.data as Request;
});

mountEditor(document.getElementById("revim")!, {
  post(message) {
    if (message.type === "ready") {
      ready = true;
      // The editor is still being set up while it says this.
      queueMicrotask(() => { if (waiting) receive(waiting); tell({ type: "ready" }); });
    } else if (message.type === "openSource") tell({ type: "source", line: message.source.line ?? 1, symbol: message.source.symbol ?? null });
    else if (message.type === "previewSource") {
      const line = message.source.line ?? 1, first = Math.max(1, line - 2);
      deliver({ type: "sourcePreview", nodeId: message.nodeId, line, lines: lines.slice(first - 1, line + 5).map((text, at) => ({ number: first + at, text })) });
    } else if (message.type === "copyText") void navigator.clipboard?.writeText(message.text);
  },
  onMessage(listener) { deliver = listener; },
  getState: () => state,
  setState(next) { state = next; },
  capabilities: { edit: false, source: true, liveSync: false, explanations: false, analyze: false, ask: false, project: false },
  mascot: () => "data:,"
});
