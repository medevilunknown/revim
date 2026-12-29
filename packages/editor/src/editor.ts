// The Revim canvas: rendering, navigation, live updates and the chrome around them.
import { route, type Box, type End } from "./routing.js";
import { GraphIndex, type GraphEdit, decidedBy, sealOf, setApprovalCheck, PROGRAM_FUNCTION, connectionsOf, findContradictions, QUESTIONS, INTENTS, compareMaps, currentFindings, formatReference, type CodeByPath, type FindingRun, type Intent, type PlacedFinding, type Reference, agentPrompt, applyEdits, applyPatch, requirementStatus, requirementsFor, canonicalJson, createPatch, type DocumentPatch, explainNode, layeredLayout, type ExplanationStep, type Question, type RevimDocument, type RevimNode, type RevimView } from "@revim/core";
import { el, glyph, icon, iconButton, svg } from "./dom.js";
import { CERTAINTY, kindLabel, nodeIcon, nodeStatus, nodeSummary, nodeTitle, nodeTone, relation } from "./grammar.js";
import { History, compareGraphs, describeDiff } from "./history.js";
import type { EditorHost, HostMessage } from "./host.js";
import { createInspector } from "./inspector.js";
import { createPlayer } from "./player.js";
import { openCount } from "./vision.js";
import type { Records, Review } from "./work.js";
import { buildView, portalId, type ScopeView, type ViewEdge } from "./view.js";

interface Preferences {
  scopeId?: string | null; inspectorHidden?: boolean; inspectorWidth?: number; collapsed?: string[]; closedSections?: string[];
  distraction?: boolean; liveSync?: boolean; viewports?: Array<[string, { scale: number; x: number; y: number }]>;
}
interface MenuItem { label: string; icon: string; run: () => void }

const MIN_SCALE = 0.08;
const MAX_SCALE = 2.5;
/** Below this zoom cards switch to a face whose text keeps a readable size on screen. */
const FAR = 0.74;
/** Below this zoom only titles fit. */
const TINY = 0.42;
/** Smallest zoom used when a view opens by itself. */
const OPENING = 0.38;
const PORTAL_LIMIT = 8;
/** Beyond these counts wires are drawn directly, which keeps dragging responsive. */
const ROUTED_CARDS = 60, ROUTED_WIRES = 240;
/** How far text may drift from its intended size while the zoom is moving. */
const TEXT_DRIFT = 1.25;
const DEFAULT_CLOSED = ["dependencies", "history", "appearance", "implementation"];
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

type Viewport = { scale: number; x: number; y: number };
/** How a second, read-only canvas follows the first one, for comparing side by side. */
interface Embedding { marks: ReadonlyMap<string, "added" | "modified" | "removed">; moved(viewport: Viewport): void; entered(id: string | null): void; signal: AbortSignal }
export interface EditorHandle { follow(viewport: Viewport): void; show(id: string | null): void }

export function mountEditor(root: HTMLElement, host: EditorHost, embedding?: Embedding): EditorHandle {
  const preferences = (host.getState() ?? {}) as Preferences;
  const collapsed = new Set(preferences.collapsed ?? []);
  const closedSections = new Set(preferences.closedSections ?? DEFAULT_CLOSED);
  const viewports = new Map(preferences.viewports ?? []);
  const history = new History();
  let documentModel: RevimDocument | null = null;
  let index = new GraphIndex({ nodes: [], relationships: [] } as unknown as RevimDocument);
  let view: ScopeView = { nodes: [], edges: [], portals: [] };
  let scopeId = preferences.scopeId ?? null;
  let selected: { type: "node" | "edge"; id: string } | null = null;
  /** Everything picked together, including `selected`. */
  const picked = new Map<string, "node" | "edge">();
  let panel: "auto" | "history" | "vision" | "changes" | "work" | "library" = "auto";
  type Graph = Pick<RevimDocument, "nodes" | "relationships">;
  let past: { mode: "view" | "compare"; position: number } | { mode: "revision"; label: string; graph: Graph; code?: CodeByPath } | null = null;
  let review: Review | null = null;
  let onlyChanges = false, split = false;
  let peer: { handle: EditorHandle; life: AbortController } | null = null;
  let following = false;
  let runsOfTools: FindingRun[] = [], problems: PlacedFinding[] = [];
  let records: Records = { tasks: [], runs: [], missing: 0 };
  let revision: string | undefined;
  let scale = 1, panX = 0, panY = 0;
  /** True while the picture is the automatic fit, so a window resize may refit it. */
  let fitted = false;
  let focusMode = false;
  let distraction = preferences.distraction ?? false;
  let inspectorHidden = preferences.inspectorHidden ?? false;
  let inspectorWidth = clamp(preferences.inspectorWidth ?? 320, 260, 560);
  let liveSync = preferences.liveSync ?? true;
  let step: ExplanationStep | null = null;
  // Undo holds changes rather than whole documents, so it still works after the source has moved on.
  let seals = new Set<string>();
  let undoStack: DocumentPatch[] = [], redoStack: DocumentPatch[] = [];
  let pending: string[] = [];
  let changed = new Map<string, "added" | "modified" | "removed">();
  const boxes = new Map<string, Box>();
  const pins = new Map<string, { x: number; y: number }>();
  const cards = new Map<string, HTMLElement>();
  const wires = new Map<string, SVGElement>();

  function clamp(value: number, low: number, high: number) { return Math.max(low, Math.min(high, value)); }
  const readOnly = () => !host.capabilities.edit || past !== null || review !== null;
  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- Chrome -------------------------------------------------------------------------------
  const crumbs = el("nav", { class: "crumbs", "aria-label": "Breadcrumb" });
  const search = el("input", { type: "search", placeholder: "Find a part  /", "aria-label": "Find a part of the architecture", role: "combobox", "aria-expanded": "false", "aria-controls": "revim-results", autocomplete: "off" });
  const results = el("div", { id: "revim-results", class: "results", role: "listbox", hidden: true });
  const undoButton = iconButton("undo", "Undo canvas change", () => travel("backward"));
  const redoButton = iconButton("redo", "Redo canvas change", () => travel("forward"));
  const focusButton = iconButton("focus", "Focus on the selection (Z)", () => setFocus(!focusMode), { "aria-pressed": "false" });
  const historyButton = iconButton("history", "Visual history (H)", () => togglePanel("history"));
  const visionCount = el("b", { class: "count", hidden: true });
  const visionButton = iconButton("vision", "Vision and requirements (V)", () => togglePanel("vision"));
  visionButton.append(visionCount);
  const inspectorButton = iconButton("inspector", "Toggle inspector (I)", () => setInspector(inspectorHidden));
  const arrangeButton = iconButton("arrange", "Arrange automatically (A)", arrange);
  const toolbar = el("div", { class: "toolbar", role: "toolbar", "aria-label": "Diagram" },
    el("span", { class: "brand", title: "Revim" }, glyph()), crumbs,
    el("div", { class: "search" }, icon("search"), search, results),
    el("div", { class: "tools" }, undoButton, redoButton, el("i"), arrangeButton, focusButton, visionButton, historyButton,
      host.capabilities.explanations && iconButton("explain", "Play an explanation from an AI agent", () => host.post({ type: "importExplanation" })),
      iconButton("more", "More actions", () => { const box = toolbar.getBoundingClientRect(); openMenu(canvasMenu(), box.right - 250, box.bottom); }), el("i"), inspectorButton));
  const wireLayer = svg("svg", { class: "wires", role: "group", "aria-label": "Connections" });
  const stage = el("div", { class: "stage" });
  const world = el("div", { class: "world" });
  world.append(wireLayer, stage);
  const minimap = el("canvas", { class: "minimap", width: 336, height: 200, role: "img", "aria-label": "Overview of this canvas. Click to move." });
  const zoomLabel = el("button", { type: "button", class: "zoom-label", title: "Reset zoom to 100%", onclick: () => zoomAt(1) }, "100%");
  const corner = el("div", { class: "corner" }, minimap, el("div", { class: "zoom" },
    iconButton("collapse", "Zoom out (-)", () => zoomAt(scale / 1.25)), zoomLabel, iconButton("expand", "Zoom in (+)", () => zoomAt(scale * 1.25)), iconButton("fit", "Fit to view (F)", () => fit())));
  const statusText = el("span");
  const statusImage = el("img", { alt: "", width: 24, height: 24, hidden: true });
  const status = el("button", { type: "button", class: "status", onclick: toggleLive, disabled: !host.capabilities.liveSync }, statusImage, statusText);
  const outside = el("button", { type: "button", class: "outside", hidden: true, onclick: () => fit() });
  const statusRegion = el("div", { class: "status-region" }, outside, el("div", { role: "status" }, status));
  const banner = el("div", { class: "banner", hidden: true });
  const overlay = el("div", { class: "overlay", hidden: true });
  const playerRoot = el("section", { class: "player", "aria-label": "Visual explanation", hidden: true });
  const shell = el("section", { class: "canvas", "aria-label": "Architecture canvas", tabindex: "-1" }, world, banner, statusRegion, corner, playerRoot, overlay);
  const inspectorRoot = el("aside", { class: "inspector", "aria-label": "Inspector" });
  const splitter = el("div", { class: "splitter", role: "separator", tabindex: "0", "aria-orientation": "vertical", "aria-label": "Inspector width", "aria-valuemin": 260, "aria-valuemax": 560 });
  const menu = el("div", { class: "menu", role: "menu", hidden: true });
  const beforePane = el("div", { class: "before-pane", hidden: true });
  const main = el("main", {}, beforePane, shell, splitter, inspectorRoot);
  root.replaceChildren(...(embedding ? [shell] : [toolbar, main, menu]));
  root.classList.toggle("embedded", Boolean(embedding));

  const player = createPlayer(playerRoot, {
    mascot: host.mascot("explaining"),
    apply: applyStep,
    clear: () => { step = null; decorate(); shell.focus(); },
    approve: ({ id }) => host.post({ type: "applyProposal", id }),
    nodeName: id => { const node = index.nodes.get(id); return node ? nodeTitle(node) : id; },
    evidenceName: id => documentModel?.evidence?.find(item => item.id === id)?.summary ?? id,
    ...(host.capabilities.source ? { open: source => host.post({ type: "openSource", source }) } : {})
  });
  const inspector = createInspector(inspectorRoot, {
    host, history, closedSections, persist, readOnly,
    document: () => index.document, index: () => index, scope: () => scopeId,
    reveal, enter, explain, copyPrompt,
    restyle: (id, change) => commit(document => {
      const node = document.nodes.find(item => item.id === id);
      if (node) { if (change) node.presentation = change; else delete node.presentation; }
    }),
    showSnapshot: position => openPast("view", position), compareWith: position => openPast("compare", position),
    change, refresh: () => refreshInspector(), play: explanation => { if (!past) player.play(explanation); },
    work: {
      selection: chosenReferences, unselect: id => { picked.delete(id); if (selected?.id === id) selected = lastPicked(); decorate(); refreshInspector(); },
      clearSelection, workOn: startWork, workOnCode: startCode, review: () => review, openReview, closeReview: leavePast,
      view: () => ({ only: onlyChanges, split }), setView: change => { onlyChanges = change.only ?? onlyChanges; split = change.split ?? split; render(); fit(); renderPeer(); refreshInspector(); },
      problems: () => problems, records: () => records, judge: edit => judge(edit), canJudge: () => canJudge()
    },
    selectedNode: () => selected?.type === "node" ? index.nodes.get(selected.id) : undefined,
    openVision: id => { if (id) inspector.openRequirement(id); panel = "vision"; setInspector(true); refreshInspector(); if (id) inspectorRoot.querySelector(`[data-requirement="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" }); },
    checkpoint: () => { if (documentModel && history.record(documentModel, "Checkpoint", { revision, force: true })) { saveHistory(); refreshInspector(); } },
    openView, deleteView: id => commit(document => { document.views = (document.views ?? []).filter(item => item.id !== id); }),
    saveView: name => commit(document => {
      const box = shell.getBoundingClientRect();
      const saved: RevimView = { id: `view-${Date.now().toString(36)}`, name, zoom: Number(scale.toFixed(3)), center: { x: Math.round((box.width / 2 - panX) / scale), y: Math.round((box.height / 2 - panY) / scale) }, ...(scopeId ? { scopeId } : {}) };
      document.views = [...(document.views ?? []), saved];
    })
  });

  function persist(): void {
    host.setState({ scopeId, inspectorHidden, inspectorWidth, collapsed: [...collapsed].slice(-500), closedSections: [...closedSections], distraction, liveSync, viewports: [...viewports].slice(-60) } satisfies Preferences);
  }
  const saveHistory = () => host.post({ type: "saveHistory", snapshots: history.snapshots });
  function setInspector(open: boolean): void {
    inspectorHidden = !open;
    inspectorRoot.hidden = splitter.hidden = inspectorHidden;
    main.style.setProperty("--inspector", `${inspectorWidth}px`);
    inspectorButton.setAttribute("aria-pressed", String(open));
    splitter.setAttribute("aria-valuenow", String(inspectorWidth));
    persist();
    drawMinimap();
  }
  function resize(width: number): void { inspectorWidth = clamp(width, 260, 560); setInspector(true); }
  splitter.addEventListener("pointerdown", event => {
    splitter.setPointerCapture(event.pointerId);
    const move = (next: PointerEvent) => resize(root.getBoundingClientRect().right - next.clientX);
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener("lostpointercapture", () => splitter.removeEventListener("pointermove", move), { once: true });
  });
  splitter.addEventListener("keydown", event => {
    const change = event.key === "ArrowLeft" ? 20 : event.key === "ArrowRight" ? -20 : 0;
    if (change) { event.preventDefault(); event.stopPropagation(); resize(inspectorWidth + change); }
  });
  function togglePanel(next: "history" | "vision" | "library"): void {
    if (next === "library" && inspector.work.needsTools()) host.post({ type: "loadTools" });
    const showing = panel === next && !inspectorHidden;
    panel = showing ? "auto" : next;
    setInspector(true);
    refreshInspector();
  }
  function setDistraction(on: boolean): void { distraction = on; root.classList.toggle("distraction-free", on); persist(); requestAnimationFrame(() => drawMinimap()); }
  // A live update that replaces a button while it is being pressed would swallow the click, so the update waits for the release.
  let pressing = false, waiting = false, shown = "";
  inspectorRoot.addEventListener("pointerdown", () => { pressing = true; });
  for (const type of ["pointerup", "pointercancel", "blur"]) addEventListener(type, () => setTimeout(() => { pressing = false; if (waiting) { waiting = false; refreshInspector(); } }), { signal: embedding?.signal });
  function refreshInspector(): void {
    if (pressing) { waiting = true; return; }
    historyButton.setAttribute("aria-pressed", String(panel === "history"));
    visionButton.setAttribute("aria-pressed", String(panel === "vision"));
    if (!index.document.project) { inspectorRoot.replaceChildren(); return; }
    // Preserve typing and scroll position when a live update arrives. Another part starts at the top, where its questions are.
    const subject = `${panel}:${picked.size > 1 ? "" : selected?.id ?? ""}`, top = subject === shown ? inspectorRoot.scrollTop : 0;
    shown = subject;
    const edge = selected?.type === "edge" ? view.edges.find(item => item.id === selected!.id) : undefined;
    if (panel === "history") inspector.showHistory(past && past.mode !== "revision" ? past.position : null);
    else if (panel === "vision") inspector.showVision();
    else if (panel === "library") inspector.work.showLibrary();
    else if (picked.size > 1 || panel === "work" && picked.size) inspector.work.showWork();
    else if (panel === "changes" || review && !selected) inspector.work.showChanges();
    else if (selected?.type === "node") inspector.showNode(selected.id);
    else if (edge) inspector.showEdge(edge);
    else inspector.showOverview();
    inspector.composer.moved(); inspectorRoot.scrollTop = top;
  }

  // ---- Viewport -----------------------------------------------------------------------------
  /** Text on far cards is sized against the zoom, and every new size lays out every card again. While the zoom is still
   * moving the text therefore scales with the picture, and is sized again when it drifts too far or the zoom rests. */
  let zooming: ReturnType<typeof setTimeout> | undefined, textSize = 0;
  function sizeText(): void {
    const next = Math.min(3.2, 1 / scale), drift = next / textSize;
    if (next === textSize || zooming !== undefined && drift < TEXT_DRIFT && drift > 1 / TEXT_DRIFT) return;
    textSize = next;
    world.style.setProperty("--inverse", String(next));
  }
  function keepZooming(): void {
    clearTimeout(zooming);
    zooming = setTimeout(() => { zooming = undefined; sizeText(); }, 120);
  }
  function applyTransform(): void {
    world.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    const grid = 24 * scale * (scale < TINY ? 4 : scale < FAR ? 2 : 1);
    shell.style.backgroundSize = `${grid}px ${grid}px`;
    shell.style.backgroundPosition = `${panX}px ${panY}px`;
    shell.classList.toggle("far", scale < FAR);
    shell.classList.toggle("tiny", scale < TINY);
    sizeText();
    fitted = false;
    zoomLabel.textContent = `${Math.round(scale * 100)}%`;
    if (documentModel && !past) viewports.set(scopeId ?? "", { scale, x: panX, y: panY });
    const width = shell.clientWidth, height = shell.clientHeight;
    const hiddenParts = [...boxes.values()].filter(box => (box.x + box.width) * scale + panX < 8 || box.x * scale + panX > width - 8 || (box.y + box.height) * scale + panY < 8 || box.y * scale + panY > height - 8).length;
    if (!following) { embedding?.moved({ scale, x: panX, y: panY }); if (peer) { following = true; peer.handle.follow({ scale, x: panX, y: panY }); following = false; } }
    outside.hidden = !hiddenParts;
    if (hiddenParts) outside.textContent = `${plural(hiddenParts, "part")} outside the view. Show all`;
    drawMinimap();
  }
  function bounds(): Box | null {
    if (!boxes.size) return null;
    const all = [...boxes.values()];
    const x = Math.min(...all.map(box => box.x)), y = Math.min(...all.map(box => box.y));
    return { x, y, width: Math.max(...all.map(box => box.x + box.width)) - x, height: Math.max(...all.map(box => box.y + box.height)) - y };
  }
  /** `floor` keeps cards legible when a view first opens in a narrow window; the start of the graph stays visible. */
  function fit(floor = MIN_SCALE): void {
    const area = bounds();
    const rect = shell.getBoundingClientRect();
    if (!area || !rect.width) return;
    const margin = rect.width < 600 ? 20 : 48;
    // The status and minimap occupy the bottom edge, so content is centred above them.
    const height = Math.max(80, rect.height - margin * 2 - 40);
    scale = clamp(Math.min((rect.width - margin * 2) / area.width, height / area.height), floor, 1);
    panX = Math.max(margin, (rect.width - area.width * scale) / 2) - area.x * scale;
    panY = margin + (height - area.height * scale) / 2 - area.y * scale;
    applyTransform();
    fitted = true;
    if (!past) viewports.delete(scopeId ?? "");
  }
  function zoomAt(next: number, x?: number, y?: number): void {
    const rect = shell.getBoundingClientRect();
    const centreX = x ?? rect.width / 2, centreY = y ?? rect.height / 2;
    const before = scale;
    scale = clamp(next, MIN_SCALE, MAX_SCALE);
    panX = centreX - (centreX - panX) * scale / before;
    panY = centreY - (centreY - panY) * scale / before;
    applyTransform();
    persist();
  }
  /** Pans only when the box is not already comfortably visible, which keeps the picture stable. */
  function bringIntoView(ids: string[]): void {
    const targets = ids.map(id => boxes.get(id)).filter((box): box is Box => Boolean(box));
    if (!targets.length) return;
    const rect = shell.getBoundingClientRect();
    const left = Math.min(...targets.map(box => box.x)) * scale + panX, right = Math.max(...targets.map(box => box.x + box.width)) * scale + panX;
    const top = Math.min(...targets.map(box => box.y)) * scale + panY, bottom = Math.max(...targets.map(box => box.y + box.height)) * scale + panY;
    // An open answer covers the bottom, so what it lights has to fit above it, unless that would leave no room at all.
    const above = playerRoot.hidden ? Infinity : playerRoot.getBoundingClientRect().top - rect.top - 8, room = above >= 160 && above < rect.height - 48 ? above : rect.height - 48;
    if (left >= 8 && top >= 8 && right <= rect.width - 8 && bottom <= room) return;
    const narrower = Math.min(1, (rect.width - 40) / (right - left), (room - 24) / (bottom - top)), next = Math.max(MIN_SCALE, scale * narrower), ratio = next / scale;
    // The middle of the targets, on the canvas, moves to the middle of the room.
    const middleX = ((left + right) / 2 - panX) * ratio, middleY = ((top + bottom) / 2 - panY) * ratio;
    scale = next; panX = rect.width / 2 - middleX; panY = room / 2 - middleY;
    applyTransform();
  }

  // ---- Rendering ----------------------------------------------------------------------------
  function render(): void {
    if (!documentModel) return;
    const graph = onlyChanged(past ? pastGraph() : documentModel);
    problems = past ? [] : currentFindings(graph, runsOfTools);
    index = new GraphIndex(graph);
    if (scopeId && !index.nodes.has(scopeId)) scopeId = null;
    view = buildView(index, scopeId);
    const focusedId = (document.activeElement as HTMLElement | null)?.dataset?.nodeId;
    cards.clear(); boxes.clear(); pins.clear();
    stage.replaceChildren(...view.nodes.map(card), ...view.portals.slice(0, PORTAL_LIMIT).map(portalCard));
    measure();
    drawWires();
    decorate();
    renderCrumbs();
    renderOverlay();
    const open = openCount(index.document);
    visionCount.hidden = !open; visionCount.textContent = open > 99 ? "99+" : String(open);
    visionButton.setAttribute("aria-label", `Vision and requirements${open ? `, ${plural(open, "requirement")} not confirmed` : ""}`);
    undoButton.disabled = readOnly() || !undoStack.length;
    redoButton.disabled = readOnly() || !redoStack.length;
    arrangeButton.disabled = readOnly();
    if (focusedId) cards.get(focusedId)?.focus({ preventScroll: true });
    else setRoving(selected?.type === "node" ? selected.id : firstCard());
  }

  function pinColumn(id: string, side: "in" | "out"): HTMLElement {
    const kinds = new Map<string, number>();
    for (const edge of view.edges) if ((side === "out" ? edge.source : edge.target) === id) kinds.set(edge.kind, (kinds.get(edge.kind) ?? 0) + 1);
    return el("ul", { class: `pins ${side}` }, ...[...kinds].sort(([a], [b]) => a.localeCompare(b)).map(([kind, count]) => {
      const meaning = relation(kind);
      const text = side === "out" ? meaning.out : meaning.in;
      return el("li", { class: `tone-${meaning.tone}`, "data-pin": `${side}:${kind}`, title: `${text}: ${count}` }, el("i"), el("span", {}, `${text} ${count}`));
    }));
  }

  function card(node: RevimNode): HTMLElement {
    const children = index.children(node.id);
    const state = nodeStatus(node);
    const summary = nodeSummary(node);
    const refs = new Set([...(node.evidenceRefs ?? []), ...(node.claims ?? []).flatMap(claim => claim.evidenceRefs), ...[...connectionsOf(index, node.id, "out"), ...connectionsOf(index, node.id, "in")].flatMap(edge => edge.evidenceRefs ?? [])]).size;
    const certainty = node.tags?.includes("inferred") ? "Inferred group" : state.label;
    const change = changed.get(node.id);
    const known = problems.length ? problems.filter(item => item.nodeId && index.lineage(item.nodeId).includes(node.id)) : [];
    const fresh = known.filter(item => !item.stale).length;
    // The compiler proved these, so they may shout. Imported reports only suspect something.
    const wrong = node.kind !== PROGRAM_FUNCTION || !fresh ? "" : known.some(item => item.level === "error") ? " broken" : " on-the-way";
    const wanted = requirementsFor(index.document, index, node.id).filter(item => item.approval === "approved");
    const unproven = wanted.filter(item => requirementStatus(index, item).state !== "verified").length;
    const element = el("article", {
      class: `node tone-${nodeTone(node)} ${state.state}${wrong}`, "data-node-id": node.id, tabindex: "-1", role: "group", "aria-roledescription": "diagram node",
      "aria-label": `${nodeTitle(node)}, ${kindLabel(node.kind)}, ${certainty}${unproven ? `, ${plural(unproven, "requirement")} not confirmed` : ""}${known.length ? `, ${plural(known.length, "known problem")}` : ""}${children.length ? `, contains ${children.length}. Press Enter to open` : ". Press Enter to inspect"}${change ? `, ${change}` : ""}`
    },
      el("header", {}, icon(nodeIcon(node)), el("div", {}, el("h3", { title: nodeTitle(node) }, nodeTitle(node)), el("small", {}, kindLabel(node.kind)))),
      el("div", { class: "pin-row" }, pinColumn(node.id, "in"), pinColumn(node.id, "out")),
      summary ? description(node.id, summary) : null,
      el("footer", {}, el("span", { class: `state ${state.state}`, title: state.detail }, certainty), refs ? el("span", { class: "refs", title: `${plural(refs, "evidence record")}` }, icon("evidence"), String(refs)) : null,
        known.length ? el("span", { class: `refs${fresh ? " unproven" : ""}`, title: `${plural(known.length, "known problem")} from ${wrong ? "the compiler" : "imported reports"}${fresh < known.length ? `, ${known.length - fresh} out of date` : ""}` }, icon("problem"), String(known.length)) : null,
        wanted.length ? el("span", { class: `refs wanted${unproven ? " unproven" : ""}`, title: `${plural(wanted.length, "requirement")}, ${unproven ? `${unproven} not confirmed` : "all confirmed"}` }, icon("vision"), unproven ? `${wanted.length - unproven}/${wanted.length}` : String(wanted.length)) : null,
        children.length ? el("button", { type: "button", class: "open", tabindex: "-1", onclick: (event: MouseEvent) => { event.stopPropagation(); enter(node.id); } }, `${children.length} inside`, icon("chevron")) : null),
      el("div", { class: "far-face", "aria-hidden": "true" }, el("span", { class: "far-title" }, icon(nodeIcon(node)), el("b", {}, nodeTitle(node)), unproven ? icon("vision", "icon far-flag") : null), summary ? el("p", {}, summary) : null),
      el("span", { class: "step-number", hidden: true }));
    place(element, node.position.x, node.position.y);
    element.addEventListener("pointerdown", event => beginDrag(event, node, element));
    element.addEventListener("click", event => { if ((event.target as HTMLElement).closest("details")) return; if (extending(event)) togglePick("node", node.id); else select("node", node.id); });
    element.addEventListener("dblclick", event => { if (!(event.target as HTMLElement).closest("button, details")) { if (children.length) enter(node.id); else openSource(node); } });
    element.addEventListener("contextmenu", event => { event.preventDefault(); event.stopPropagation(); if (!picked.has(node.id)) select("node", node.id); openMenu(nodeMenu(node), event.clientX, event.clientY); });
    element.addEventListener("pointerenter", () => hover(node.id));
    element.addEventListener("pointerleave", () => hover(null));
    cards.set(node.id, element);
    return element;
  }
  function description(id: string, text: string): HTMLElement {
    const details = el("details", { class: "description", open: !collapsed.has(id) }, el("summary", { tabindex: "-1" }, "Description"), el("p", {}, text));
    details.addEventListener("toggle", () => {
      if (details.open === !collapsed.has(id)) return;
      if (details.open) collapsed.delete(id); else collapsed.add(id);
      measure(); drawWires(); decorate(); drawMinimap(); persist();
    });
    return details;
  }
  function portalCard(portal: ScopeView["portals"][number]): HTMLElement {
    const label = `${portal.side === "in" ? "Used from" : "Goes to"} ${nodeTitle(portal.node)}, outside this view`;
    const element = el("button", { type: "button", class: `portal tone-${nodeTone(portal.node)}`, "data-node-id": portal.id, tabindex: "-1", title: `${label}. Open it.`, "aria-label": label, onclick: () => reveal(portal.node.id) },
      icon(nodeIcon(portal.node)), el("span", {}, nodeTitle(portal.node), el("small", {}, plural(portal.count, "link"))));
    element.addEventListener("pointerenter", () => hover(portal.id));
    element.addEventListener("pointerleave", () => hover(null));
    cards.set(portal.id, element);
    return element;
  }
  function place(element: HTMLElement, x: number, y: number): void { element.style.left = `${x}px`; element.style.top = `${y}px`; }

  /** Reads every size in one pass, then positions portals around the measured nodes. */
  function measure(): void {
    for (const node of view.nodes) {
      const element = cards.get(node.id)!;
      boxes.set(node.id, { x: node.position.x, y: node.position.y, width: element.offsetWidth, height: element.offsetHeight });
      element.querySelectorAll<HTMLElement>("[data-pin]").forEach(pin => {
        const outward = pin.dataset.pin!.startsWith("out:");
        pins.set(`${node.id}|${pin.dataset.pin}`, { x: outward ? element.offsetWidth : 0, y: pin.offsetTop + pin.offsetHeight / 2 });
      });
    }
    for (const portal of view.portals) boxes.delete(portal.id);
    const area = bounds() ?? { x: 0, y: 0, width: 0, height: 0 };
    for (const side of ["in", "out"] as const) {
      const list = view.portals.slice(0, PORTAL_LIMIT).filter(portal => portal.side === side);
      let y = area.y + area.height / 2 - list.length * 30;
      for (const portal of list) {
        const element = cards.get(portal.id)!;
        const box = { x: side === "in" ? area.x - 90 - element.offsetWidth : area.x + area.width + 90, y, width: element.offsetWidth, height: element.offsetHeight };
        place(element, box.x, box.y);
        boxes.set(portal.id, box);
        y += box.height + 16;
      }
    }
  }

  /** Where a wire runs now, as the `d` of its line and of its arrow head. */
  function wireShape(edge: ViewEdge, sides: ReadonlyMap<string, "in" | "out">, avoid: Array<[string, Box]>): { path: string; head: string; label: { x: number; y: number } } | null {
    const from = boxes.get(edge.source), to = boxes.get(edge.target);
    if (!from || !to) return null;
    // Portals sit outside the graph, so wires always meet the edge that faces it.
    const inward = (id: string, normal: 1 | -1): 1 | -1 => sides.has(id) ? (sides.get(id) === "in" ? 1 : -1) : normal;
    const start = pins.get(`${edge.source}|out:${edge.kind}`) ?? { x: from.width, y: from.height / 2 };
    const end = pins.get(`${edge.target}|in:${edge.kind}`) ?? { x: 0, y: to.height / 2 };
    const leaves = inward(edge.source, 1), arrives = inward(edge.target, -1);
    const origin: End = { x: from.x + (leaves === 1 ? start.x || from.width : 0), y: from.y + start.y, side: leaves };
    const x2 = to.x + (arrives === 1 ? to.width : 0) + arrives * 5, y2 = to.y + end.y;
    const { path, label } = route(origin, { x: x2, y: y2, side: arrives }, avoid.filter(([id]) => id !== edge.source && id !== edge.target).map(([, box]) => box));
    return { path, head: `M${x2 + 3 * arrives} ${y2 - 5}L${x2 - 5 * arrives} ${y2}L${x2 + 3 * arrives} ${y2 + 5}Z`, label };
  }
  const portalSides = () => new Map(view.portals.map(portal => [portal.id, portal.side]));
  const obstacles = (): Array<[string, Box]> => boxes.size <= ROUTED_CARDS && view.edges.length <= ROUTED_WIRES ? [...boxes] : [];

  function drawWires(): void {
    wires.clear();
    const defs = svg("defs", {});
    const layer: SVGElement[] = [];
    const labels = view.edges.length <= 14;
    const sides = portalSides(), avoid = obstacles();
    for (const edge of view.edges) {
      const shape = wireShape(edge, sides, avoid);
      if (!shape) continue;
      const { path, head, label } = shape;
      const meaning = relation(edge.kind);
      const group = svg("g", { class: `wire tone-${meaning.tone} ${edge.certainty}${index.nodes.get(edge.target)?.kind === "external" || edge.target.endsWith("group:external") ? " quiet" : ""}`, "data-edge-id": edge.id });
      const title = svg("title", {});
      title.textContent = `${nameOf(edge.source)} ${meaning.out} ${nameOf(edge.target)} (${CERTAINTY[edge.certainty].label.toLowerCase()})`;
      group.append(title, svg("path", { d: path, class: "hit" }), svg("path", { d: path, class: "line", ...(CERTAINTY[edge.certainty].dash ? { "stroke-dasharray": CERTAINTY[edge.certainty].dash } : {}) }),
        svg("path", { d: head, class: "head" }));
      const text = svg("text", { x: label.x, y: label.y - 7, class: labels ? "label always" : "label" });
      text.textContent = edge.members.length > 1 ? `${meaning.out} (${edge.members.length})` : meaning.out;
      group.append(text);
      group.addEventListener("click", event => { event.stopPropagation(); if (extending(event as MouseEvent)) togglePick("edge", edge.id); else select("edge", edge.id); });
      wires.set(edge.id, group);
      layer.push(group);
    }
    wireLayer.replaceChildren(defs, ...layer);
  }
  /** Follows a card that is being dragged. Only wires that run differently are touched. */
  function moveWires(id: string): void {
    const sides = portalSides(), avoid = obstacles();
    for (const edge of view.edges) {
      // Wires between other cards only change when they are routed around this one.
      if (!avoid.length && edge.source !== id && edge.target !== id) continue;
      const group = wires.get(edge.id), shape = group && wireShape(edge, sides, avoid);
      if (!group || !shape) continue;
      const line = group.querySelector(".line")!, head = group.querySelector(".head")!;
      if (line.getAttribute("d") === shape.path && head.getAttribute("d") === shape.head) continue;
      line.setAttribute("d", shape.path);
      group.querySelector(".hit")!.setAttribute("d", shape.path);
      head.setAttribute("d", shape.head);
      const text = group.querySelector(".label")!;
      text.setAttribute("x", String(shape.label.x)); text.setAttribute("y", String(shape.label.y - 7));
    }
  }
  const nameOf = (id: string) => { const node = index.nodes.get(id.replace(/^portal:/, "")); return node ? nodeTitle(node) : id; };

  /** Applies selection, focus, search, history and explanation state without rebuilding the canvas. */
  let hovered: string | null = null;
  function decorate(): void {
    const chosen = selected?.type === "node" ? selected.id : null;
    const chosenEdge = selected?.type === "edge" ? view.edges.find(edge => edge.id === selected!.id) : undefined;
    const linked = new Set<string>();
    const anchor = hovered ?? chosen;
    for (const edge of view.edges) if (edge.source === anchor || edge.target === anchor || edge === chosenEdge) { linked.add(edge.source); linked.add(edge.target); }
    const explained = step && visibleTargets(step);
    const query = search.value.trim().toLowerCase();
    for (const [id, element] of cards) {
      const node = index.nodes.get(id);
      const lit = explained?.lit.has(id) ?? false;
      element.classList.toggle("selected", id === chosen || picked.has(id));
      element.classList.toggle("linked", linked.has(id) && id !== chosen);
      element.classList.toggle("lit", lit);
      element.classList.toggle("impact", explained?.impact.has(id) ?? false);
      element.classList.toggle("dim", Boolean(explained ? explained.dim && !lit && !explained.impact.has(id)
        : focusMode && (chosen || chosenEdge) ? !linked.has(id) && id !== chosen : query && node && !matches(node, query)));
      const change = (embedding?.marks ?? changed).get(id);
      if (change) element.dataset.change = change; else delete element.dataset.change;
      const number = element.querySelector<HTMLElement>(".step-number");
      const order = explained?.order.get(id);
      if (number) { number.hidden = order === undefined; number.textContent = order === undefined ? "" : String(order); }
    }
    for (const edge of view.edges) {
      const id = edge.id, element = wires.get(id);
      if (!element) continue;
      const active = edge === chosenEdge || picked.has(id) || edge.source === anchor || edge.target === anchor || (explained?.edges.has(id) ?? false);
      element.classList.toggle("active", active);
      element.classList.toggle("dim", !active && Boolean(anchor || chosenEdge || explained?.dim));
    }
  }
  function hover(id: string | null): void { if (hovered !== id && !step) { hovered = id; decorate(); } }
  const matches = (node: RevimNode, query: string) => `${nodeTitle(node)} ${node.title} ${kindLabel(node.kind)} ${(node.sources ?? []).map(source => `${source.path} ${source.symbol ?? ""}`).join(" ")}`.toLowerCase().includes(query);

  function drawMinimap(): void {
    const context = minimap.getContext("2d");
    const area = bounds();
    const rect = shell.getBoundingClientRect();
    if (!context || !area || !rect.width) { corner.classList.toggle("empty", !area); return; }
    corner.classList.remove("empty");
    const style = getComputedStyle(root);
    const pad = 16;
    const ratio = Math.min((minimap.width - pad * 2) / Math.max(1, area.width), (minimap.height - pad * 2) / Math.max(1, area.height));
    const left = (minimap.width - area.width * ratio) / 2 - area.x * ratio, top = (minimap.height - area.height * ratio) / 2 - area.y * ratio;
    context.clearRect(0, 0, minimap.width, minimap.height);
    for (const [id, box] of boxes) {
      context.fillStyle = selected?.id === id ? style.getPropertyValue("--accent") : getComputedStyle(cards.get(id)!).getPropertyValue("--tone") || "#888";
      context.globalAlpha = id.startsWith("portal:") ? 0.35 : 0.85;
      context.fillRect(left + box.x * ratio, top + box.y * ratio, Math.max(4, box.width * ratio), Math.max(4, box.height * ratio));
    }
    context.globalAlpha = 1;
    context.strokeStyle = style.getPropertyValue("--text");
    context.lineWidth = 2;
    context.strokeRect(left - panX / scale * ratio, top - panY / scale * ratio, rect.width / scale * ratio, rect.height / scale * ratio);
    minimapFrame = { ratio, left, top };
  }
  let minimapFrame = { ratio: 1, left: 0, top: 0 };
  const jump = (event: PointerEvent) => {
    const box = minimap.getBoundingClientRect();
    const x = ((event.clientX - box.left) * minimap.width / box.width - minimapFrame.left) / minimapFrame.ratio;
    const y = ((event.clientY - box.top) * minimap.height / box.height - minimapFrame.top) / minimapFrame.ratio;
    const rect = shell.getBoundingClientRect();
    panX = rect.width / 2 - x * scale; panY = rect.height / 2 - y * scale;
    applyTransform();
  };
  minimap.addEventListener("pointerdown", event => { minimap.setPointerCapture(event.pointerId); jump(event); });
  minimap.addEventListener("pointermove", event => { if (event.buttons) jump(event); });
  minimap.addEventListener("pointerup", persist);

  function renderCrumbs(): void {
    const trail = scopeId ? index.lineage(scopeId).reverse() : [];
    const button = (id: string | null, label: string, current: boolean) => el("button", { type: "button", title: label, "aria-current": current ? "page" : undefined, onclick: () => enter(id) }, label);
    crumbs.replaceChildren(button(null, index.document.project?.name ?? "Architecture", !trail.length),
      ...trail.flatMap((id, position) => [icon("chevron", "crumb-divider"), button(id, nodeTitle(index.nodes.get(id)!), position === trail.length - 1)]));
  }
  function renderOverlay(): void {
    const empty = documentModel !== null && !documentModel.nodes.length;
    overlay.hidden = !empty;
    if (empty) overlay.replaceChildren(el("img", { src: host.mascot("welcome"), alt: "", width: 168, height: 163 }), el("h2", {}, "Nothing mapped yet"),
      el("p", {}, "Revim reads your source on this computer and draws the features it finds. Nothing is sent anywhere."),
      host.capabilities.analyze && el("button", { type: "button", class: "primary", onclick: () => host.post({ type: "analyze" }) }, "Analyze workspace") || "");
  }
  function showProblem(message: string): void {
    overlay.hidden = false;
    overlay.replaceChildren(el("img", { src: host.mascot("repair"), alt: "", width: 168, height: 163 }), el("h2", {}, "This document can't be drawn"), el("pre", {}, message),
      host.capabilities.edit && el("button", { type: "button", class: "primary", onclick: () => host.post({ type: "openAsText" }) }, "Open as text") || "");
  }

  // ---- Selection and navigation ---------------------------------------------------------------
  const extending = (event: MouseEvent) => !embedding && (event.shiftKey || event.metaKey || event.ctrlKey);
  const lastPicked = (): typeof selected => { const last = [...picked].at(-1); return last ? { id: last[0], type: last[1] } : null; };
  function togglePick(type: "node" | "edge", id: string): void {
    if (selected && !picked.size) picked.set(selected.id, selected.type);
    if (picked.has(id)) picked.delete(id); else picked.set(id, type);
    selected = lastPicked();
    if (panel !== "vision") panel = picked.size ? "work" : "auto";
    decorate(); drawMinimap();
    if (picked.size && inspectorHidden) setInspector(true);
    refreshInspector();
  }
  /** Wires on the canvas can stand for several recorded connections; references name the recorded ones. */
  function chosenReferences(): Reference[] {
    return [...picked].flatMap(([id, type]): Reference[] => type === "node" ? [{ type: "part", id }] : (view.edges.find(edge => edge.id === id)?.members ?? []).slice(0, 10).map(member => ({ type: "connection", id: member.id })));
  }
  function startWork(ids: string[], intent: Intent = "explain"): void {
    picked.clear();
    for (const id of ids) if (index.nodes.has(id)) picked.set(id, "node");
    if (!picked.size) return;
    selected = lastPicked(); panel = "work";
    inspector.work.setIntent(intent);
    decorate(); setInspector(true); refreshInspector();
  }
  /** The same, about one place in the code. The reader finishes the sentence. */
  function startCode(id: string, objective: string): void {
    startWork([id], "fix");
    if (panel !== "work") return;
    inspector.work.setObjective(objective); refreshInspector(); inspector.work.focusObjective();
  }
  function select(type: "node" | "edge", id: string): void {
    selected = { type, id };
    picked.clear(); picked.set(id, type);
    // The Vision panel stays while parts are picked, so that they can be linked to a requirement.
    if (panel !== "vision" || type === "edge") panel = "auto";
    if (type === "node") setRoving(id);
    decorate(); drawMinimap();
    if (!distraction && inspectorHidden && shell.clientWidth > 700) setInspector(true);
    refreshInspector();
  }
  function clearSelection(): void { selected = null; picked.clear(); if (panel === "work") panel = review ? "changes" : "auto"; if (focusMode) setFocus(false); decorate(); drawMinimap(); refreshInspector(); }
  /** Keyboard reading starts where the picture starts: leftmost column, topmost card. */
  const firstCard = (): string | undefined => [...view.nodes].sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y)[0]?.id;
  function setRoving(id: string | undefined): void { for (const [key, element] of cards) element.tabIndex = key === id ? 0 : -1; }
  function enter(id: string | null, options: { keepSelection?: boolean } = {}): void {
    if (id === scopeId) return;
    const leaving = scopeId;
    const deeper = id !== null && index.lineage(id).includes(leaving ?? "") || leaving === null;
    scopeId = id;
    if (!options.keepSelection) { selected = null; picked.clear(); if (panel === "work") panel = review ? "changes" : "auto"; }
    hovered = null;
    render();
    const saved = viewports.get(id ?? "");
    if (saved && !past) { scale = saved.scale; panX = saved.x; panY = saved.y; applyTransform(); } else fit(OPENING);
    if (!reducedMotion()) world.animate([{ opacity: 0.2, scale: deeper ? "0.96" : "1.03" }, { opacity: 1, scale: "1" }], { duration: 180, easing: "ease-out" });
    // Leaving a group returns attention to it, which preserves the reader's place.
    if (!options.keepSelection && leaving && cards.has(leaving)) { setRoving(leaving); cards.get(leaving)!.focus({ preventScroll: true }); }
    else cards.get(firstCard() ?? "")?.focus({ preventScroll: true });
    refreshInspector();
    persist();
    if (!following) { following = true; embedding?.entered(id); peer?.handle.show(id); if (peer) { peer.handle.follow({ scale, x: panX, y: panY }); } following = false; }
  }
  function reveal(id: string): void {
    const node = index.nodes.get(id);
    if (!node) return;
    enter(node.parentId ?? null, { keepSelection: true });
    select("node", id);
    bringIntoView([id]);
    cards.get(id)?.focus({ preventScroll: true });
  }
  function openSource(node: RevimNode): void { if (node.sources?.[0] && host.capabilities.source) host.post({ type: "openSource", source: node.sources[0] }); }
  function setFocus(on: boolean): void {
    focusMode = on && selected !== null;
    focusButton.setAttribute("aria-pressed", String(focusMode));
    decorate();
  }
  function openView(id: string): void {
    const saved = documentModel?.views?.find(item => item.id === id);
    if (!saved) return;
    enter(saved.scopeId && index.nodes.has(saved.scopeId) ? saved.scopeId : null);
    if (saved.zoom && saved.center) {
      const rect = shell.getBoundingClientRect();
      scale = clamp(saved.zoom, MIN_SCALE, MAX_SCALE);
      panX = rect.width / 2 - saved.center.x * scale; panY = rect.height / 2 - saved.center.y * scale;
      applyTransform();
    } else fit();
  }

  // ---- Editing ------------------------------------------------------------------------------
  function commit(change: (document: RevimDocument) => void, approvals: string[] = [], allowed = !readOnly()): void {
    if (!documentModel || !allowed) return;
    const before = JSON.stringify(documentModel);
    const next = JSON.parse(before) as RevimDocument;
    change(next);
    const same = JSON.stringify(next) === before;
    // Approving again what the file already calls approved changes no word, but it still has to be signed.
    if (same && !approvals.length) return;
    if (!same) { undoStack = [...undoStack, createPatch(documentModel, next)].slice(-100); redoStack = []; }
    adopt(next, approvals);
  }
  /** Edits made here come from a person, which is what lets them approve and confirm. */
  function change(edits: Parameters<typeof applyEdits>[1]): string | undefined {
    return apply(edits, !readOnly());
  }
  /** Only while the code is compared with a commit. A record of earlier work is a file that anyone could have written, so nothing is decided from it. */
  const canJudge = () => host.capabilities.edit && review !== null && past?.mode === "revision";
  function judge(edit: Extract<GraphEdit, { op: "set_aside" | "reopen" }>): string | undefined { return apply([edit], canJudge()); }
  function apply(edits: Parameters<typeof applyEdits>[1], allowed: boolean): string | undefined {
    if (!documentModel || !allowed) return "This view is read-only.";
    const { document: next, errors } = applyEdits(documentModel, edits, { author: "someone using the editor", reason: "Edited in the Vision panel", actor: "person" });
    if (!next) return errors.map(error => error.replace(/^edits\[\d+\]: /, "")).join("; ");
    commit(document => { Object.assign(document, next); for (const key of ["vision", "requirements", "costs", "scenarios", "memory", "setAside"] as const) if (!next[key]) delete document[key]; }, decidedBy(edits as GraphEdit[], documentModel, next), allowed);
    return undefined;
  }
  function adopt(next: RevimDocument, approvals: string[] = []): void {
    const patch = createPatch(documentModel!, next);
    documentModel = next;
    // Hosts may reorder keys when they save, so echoes are recognised by content.
    pending.push(canonicalJson(next));
    host.post({ type: "edit", document: next, patch, ...(approvals.length ? { approvals } : {}) });
    render();
    refreshInspector();
  }
  function travel(direction: "backward" | "forward"): void {
    if (!documentModel || readOnly()) return;
    const [from, to] = direction === "backward" ? [undoStack, redoStack] : [redoStack, undoStack];
    let next = documentModel;
    // A change whose subject has since left the source has nothing to undo, so the one before it is tried.
    while (from.length && canonicalJson(next) === canonicalJson(documentModel)) {
      const patch = from.pop()!;
      next = applyPatch(documentModel, patch, direction);
      to.push(patch);
    }
    if (canonicalJson(next) === canonicalJson(documentModel)) { refreshInspector(); return; }
    const before = new Map([...boxes].map(([id, box]) => [id, { x: box.x, y: box.y }]));
    adopt(next);
    glide(before);
  }
  /** Animates cards from where they were, so that a layout change can be followed by eye. */
  function glide(before: Map<string, { x: number; y: number }>): void {
    if (reducedMotion()) return;
    let moving = false;
    for (const node of view.nodes) {
      const old = before.get(node.id);
      if (!old || (old.x === node.position.x && old.y === node.position.y)) continue;
      moving = true;
      cards.get(node.id)!.animate([{ translate: `${old.x - node.position.x}px ${old.y - node.position.y}px` }, { translate: "0 0" }], { duration: 220, easing: "cubic-bezier(.2,.7,.2,1)" });
    }
    if (moving) wireLayer.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], { duration: 300 });
  }
  function arrange(): void {
    if (readOnly() || !view.nodes.length) return;
    const before = new Map([...boxes].map(([id, box]) => [id, { x: box.x, y: box.y }]));
    const positions = layeredLayout(view.nodes.map(node => ({ id: node.id, width: boxes.get(node.id)!.width, height: boxes.get(node.id)!.height })), view.edges);
    commit(document => { for (const node of document.nodes) { const position = positions.get(node.id); if (position) node.position = position; } });
    fit();
    glide(before);
  }
  function beginDrag(event: PointerEvent, node: RevimNode, element: HTMLElement): void {
    if (event.button !== 0 || (event.target as HTMLElement).closest("button, summary")) return;
    event.stopPropagation();
    if (readOnly()) return;
    const box = boxes.get(node.id)!;
    const origin = { x: event.clientX, y: event.clientY, left: box.x, top: box.y };
    let moved = false;
    const move = (next: PointerEvent) => {
      const dx = next.clientX - origin.x, dy = next.clientY - origin.y;
      // A small threshold keeps an ordinary click from editing the document.
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) { moved = true; element.setPointerCapture(event.pointerId); element.classList.add("dragging"); }
      box.x = Math.round(origin.left + dx / scale); box.y = Math.round(origin.top + dy / scale);
      place(element, box.x, box.y);
      moveWires(node.id);
    };
    const end = (next: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      element.classList.remove("dragging");
      if (!moved) return;
      const position = { x: box.x, y: box.y };
      if (next.type === "pointercancel") render();
      else commit(document => { document.nodes.find(item => item.id === node.id)!.position = position; });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }
  function setDescriptions(open: boolean): void {
    for (const node of view.nodes) if (open) collapsed.delete(node.id); else collapsed.add(node.id);
    render(); persist();
  }

  // ---- Explanations -------------------------------------------------------------------------
  function explain(id: string, question: Question): void {
    if (!documentModel) return;
    // Answers are about the map as it is now, so asking closes an earlier version, as an AI's answer does.
    if (past) leavePast();
    if (!documentModel.nodes.some(node => node.id === id)) { setStatus("error", "This part is no longer on the map, so there is nothing to explain."); return; }
    player.play(explainNode(documentModel, id, question));
  }
  function copyPrompt(id: string): void {
    if (documentModel) host.post({ type: "copyText", text: agentPrompt(documentModel, id), label: "Context copied. Paste it into your agent, then import its reply." });
  }
  const targetsOf = (current: ExplanationStep, type: string) => current.actions.flatMap(action => action.type === type && "nodeIds" in action ? action.nodeIds : []);
  function applyStep(next: ExplanationStep): void {
    step = next;
    hovered = null;
    const lead = targetsOf(next, "reveal")[0] ?? targetsOf(next, "focus")[0] ?? targetsOf(next, "number-steps")[0] ?? targetsOf(next, "highlight-impact")[0] ?? targetsOf(next, "highlight-nodes")[0];
    const node = lead ? index.nodes.get(lead) : undefined;
    if (node) enter(node.parentId ?? null, { keepSelection: true });
    // A part that this level cannot show would silently be missing from the answer, so the map steps out until all have a place.
    const named = targetsOf(next, "number-steps").length ? [] : targetsOf(next, "dim-others").filter(id => index.nodes.has(id));
    while (scopeId && named.some(id => !onCanvas(id))) enter(index.nodes.get(scopeId)?.parentId ?? null, { keepSelection: true });
    decorate();
    const { lit, impact } = visibleTargets(next);
    bringIntoView([...lit, ...impact]);
  }
  /** Explanations may name nodes outside the canvas; those map to the group or portal that stands for them. */
  const onCanvas = (id: string) => index.lineage(id).flatMap(ancestor => [ancestor, portalId(ancestor)]).find(candidate => cards.has(candidate));
  function visibleTargets(current: ExplanationStep) {
    const show = onCanvas;
    const map = (ids: string[]) => new Set(ids.map(show).filter((id): id is string => Boolean(id)));
    const lit = map(["focus", "highlight-nodes", "reveal", "number-steps", "dim-others"].flatMap(type => targetsOf(current, type)));
    const order = new Map<string, number>();
    for (const id of targetsOf(current, "number-steps")) { const card = show(id); if (card && !order.has(card)) order.set(card, order.size + 1); }
    const named = new Set(current.actions.flatMap(action => action.type === "highlight-relationships" ? action.relationshipIds : []));
    return {
      lit, order, impact: map(targetsOf(current, "highlight-impact")), dim: current.actions.some(action => action.type === "dim-others"),
      edges: new Set(view.edges.filter(edge => edge.members.some(member => named.has(member.id))).map(edge => edge.id))
    };
  }

  // ---- History ------------------------------------------------------------------------------
  /** The two graphs being compared. The older one is missing for the first snapshot. */
  function sides(): { other?: Graph; base: Graph } {
    if (past!.mode === "revision") return { other: past!.graph, base: documentModel! };
    const snapshot = history.snapshots[past!.position];
    return past!.mode === "view" ? { other: history.snapshots[past!.position - 1], base: snapshot } : { other: snapshot, base: documentModel! };
  }
  /** A change inside a closed group is signalled on the group itself. */
  function signalGroups(graph: GraphIndex): void { for (const id of [...changed.keys()]) for (const parent of graph.lineage(id).slice(1)) if (!changed.has(parent)) changed.set(parent, "modified"); }
  /** With "Changes only" on, leaves what changed and the groups around it. */
  function onlyChanged(graph: RevimDocument): RevimDocument {
    if (!review || !onlyChanges || !changed.size) return graph;
    const nodes = graph.nodes.filter(node => changed.has(node.id)), ids = new Set(nodes.map(node => node.id));
    return { ...graph, nodes, relationships: graph.relationships.filter(edge => ids.has(edge.source) && ids.has(edge.target)) };
  }
  function openReview(next: Review): void {
    if (past) leavePast();
    review = next; onlyChanges = split = false; panel = "changes"; selected = null; picked.clear();
    changed = new Map();
    const visit = (areas: Review["changeset"]["areas"]): void => areas.forEach(area => { area.parts.forEach(part => { if (part.state !== "removed" && index.nodes.has(part.nodeId)) changed.set(part.nodeId, part.state === "added" ? "added" : "modified"); }); visit(area.areas); });
    visit(next.changeset.areas);
    signalGroups(index);
    setInspector(true); render(); refreshInspector(); renderBanner();
  }
  function reviewPast(label: string): void {
    const { other, base } = sides();
    review = other ? { label, both: true, changeset: compareMaps(other, { ...base, ...(past!.mode !== "view" && documentModel?.requirements ? { requirements: documentModel.requirements } : {}) }, past!.mode === "revision" ? { code: past!.code } : {}) } : null;
  }
  /** Draws the older side in a second canvas that moves together with this one. */
  function renderPeer(): void {
    peer?.life.abort(); peer = null;
    const older = split && past ? sides().other : undefined;
    beforePane.hidden = !older;
    main.classList.toggle("split", Boolean(older));
    if (!older) { beforePane.replaceChildren(); return; }
    const life = new AbortController(), holder = el("div", {});
    beforePane.replaceChildren(holder);
    let deliver: (message: HostMessage) => void = () => undefined;
    const handle = mountEditor(holder, {
      post: message => { if (message.type === "ready") deliver({ type: "document", document: { ...documentModel!, evidence: [], annotations: [], views: [], requirements: [], nodes: older.nodes, relationships: older.relationships }, error: null }); },
      onMessage: listener => { deliver = listener; }, getState: () => null, setState: () => undefined, mascot: host.mascot,
      capabilities: { edit: false, source: false, liveSync: false, explanations: false, analyze: false, ask: false, project: false }
    }, { marks: new Map([...changed].filter(([, state]) => state !== "added")), signal: life.signal, moved: viewport => { if (!following) { following = true; ({ scale, x: panX, y: panY } = viewport); applyTransform(); following = false; } }, entered: id => { if (id === null || index.nodes.has(id)) enter(id); } });
    peer = { handle, life };
    handle.show(scopeId); fit();
  }
  function pastGraph(): RevimDocument {
    const { other, base } = sides();
    const graph = { ...documentModel!, evidence: past!.mode === "view" ? [] : documentModel!.evidence };
    changed = new Map();
    if (!other) return { ...graph, nodes: base.nodes, relationships: base.relationships };
    const diff = compareGraphs(other, base);
    for (const key of ["added", "modified", "removed"] as const) diff.nodes[key].forEach(id => changed.set(id, key));
    signalGroups(new GraphIndex(base as RevimDocument));
    const removed = other.nodes.filter(node => diff.nodes.removed.includes(node.id));
    const nodes = [...base.nodes, ...removed];
    const ids = new Set(nodes.map(node => node.id));
    // Removed nodes whose old group is gone too are shown at the top level.
    return {
      ...graph,
      nodes: nodes.map(node => node.parentId && !ids.has(node.parentId) ? { ...node, parentId: undefined } : node),
      relationships: [...base.relationships, ...other.relationships.filter(edge => diff.relationships.removed.includes(edge.id) && ids.has(edge.source) && ids.has(edge.target))]
    };
  }
  function openPast(mode: "view" | "compare", position: number): void {
    if (!history.snapshots[position]) return;
    player.dismiss();
    past = { mode, position };
    panel = "history";
    const time = new Date(history.snapshots[position].time).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    reviewPast(mode === "compare" ? `${time} compared with now` : `Recorded ${time}`);
    render(); fit(); refreshInspector(); renderBanner(); renderPeer();
  }
  function openBaseline(label: string, graph: Graph, code?: CodeByPath): void {
    player.dismiss();
    past = { mode: "revision", label, graph, code };
    panel = "changes"; selected = null; picked.clear();
    reviewPast(`Since ${label}`);
    setInspector(true); render(); fit(); refreshInspector(); renderBanner(); renderPeer();
  }
  function leavePast(): void { past = null; review = null; onlyChanges = split = false; if (panel === "changes") panel = "auto"; renderPeer(); changed.clear(); render(); renderBanner(); refreshInspector(); const saved = viewports.get(scopeId ?? ""); if (saved) { scale = saved.scale; panX = saved.x; panY = saved.y; applyTransform(); } else fit(OPENING); }
  function renderBanner(): void {
    banner.hidden = !past && !review;
    root.classList.toggle("in-past", past !== null);
    const details = () => el("button", { type: "button", class: "chip", onclick: () => { panel = "changes"; selected = null; picked.clear(); setInspector(true); decorate(); refreshInspector(); } }, "What changed");
    const back = () => el("button", { type: "button", class: "chip", onclick: leavePast }, "Back to now");
    if (review && (!past || past.mode === "revision")) { banner.replaceChildren(icon("compare"), el("span", {}, el("strong", { title: review.label }, review.label), review.changeset.headline.split(":")[0].replace(/\.$/, "")), ...(panel === "changes" && !inspectorHidden ? [] : [details()]), back()); return; }
    if (!past || past.mode === "revision" || !documentModel) return;
    const { mode, position } = past;
    const snapshot = history.snapshots[position];
    const diff = mode === "compare" ? compareGraphs(snapshot, documentModel) : history.change(position);
    const time = new Date(snapshot.time).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    banner.replaceChildren(icon(mode === "compare" ? "compare" : "history"),
      el("span", {}, el("strong", {}, mode === "compare" ? `${time} compared with now` : `As it was, ${time}`), diff ? describeDiff(diff) : "First recorded graph"),
      iconButton("chevron", "Earlier snapshot", () => openPast(mode, position - 1), { class: "icon-button flip", disabled: position === 0 }),
      iconButton("chevron", "Later snapshot", () => openPast(mode, position + 1), { disabled: position === history.snapshots.length - 1 }),
      ...(review ? [details()] : []), back());
  }

  // ---- Menus and search ---------------------------------------------------------------------
  const nodeMenu = (node: RevimNode): Array<MenuItem | null> => [
    ...(index.children(node.id).length ? [{ label: "Open", icon: "chevron", run: () => enter(node.id) }] : []),
    ...(node.sources?.length && host.capabilities.source ? [{ label: "Go to source", icon: "file", run: () => openSource(node) }] : []),
    { label: "Focus on this", icon: "focus", run: () => setFocus(true) }, null,
    ...(["explain", "impact", "flow", "unknown"] as Question[]).map(question => ({ label: QUESTIONS[question], icon: "explain", run: () => explain(node.id, question) })), null,
    ...(readOnly() ? [] : [{ label: "Edit appearance", icon: "edit", run: () => { closedSections.delete("appearance"); setInspector(true); refreshInspector(); inspectorRoot.querySelector<HTMLElement>("[data-section=appearance] input")?.focus(); } }]),
    { label: picked.size > 1 ? `Work on these ${picked.size} with your agent` : "Work on this with your agent", icon: "send", run: () => startWork(picked.size > 1 ? [...picked.keys()] : [node.id]) },
    ...(picked.size > 1 ? [] : (["secure", "faster", "complete"] as Intent[]).map(intent => ({ label: INTENTS[intent].label, icon: "send", run: () => startWork([node.id], intent) }))),
    { label: "Copy a reference to this", icon: "evidence", run: () => host.post({ type: "copyText", text: formatReference({ type: "part", id: node.id }), label: "Reference copied. An agent connected to Revim understands it." }) },
    { label: "Copy context for an explanation", icon: "copy", run: () => copyPrompt(node.id) }
  ];
  const canvasMenu = (): Array<MenuItem | null> => [
    { label: "Fit to view", icon: "fit", run: () => fit() },
    ...(readOnly() ? [] : [{ label: "Arrange automatically", icon: "arrange", run: arrange }, { label: "Save a view", icon: "bookmark", run: () => { selected = null; panel = "auto"; closedSections.delete("views"); setInspector(true); refreshInspector(); decorate(); inspectorRoot.querySelector<HTMLElement>("[data-section=views] input")?.focus(); } }]), null,
    ...(host.capabilities.project ? [{ label: "What changed since the last commit", icon: "compare", run: () => host.post({ type: "compareWithRevision" }) }, { label: "Parts library (L)", icon: "library", run: () => togglePanel("library") },
      { label: "Look for unused and repeated code", icon: "problem", run: () => { if (past) leavePast(); host.post({ type: "inspectCode" }); } },
      { label: "Import a test, coverage or security report", icon: "problem", run: () => host.post({ type: "importReport" }) }, null] : []),
    { label: "Expand all descriptions", icon: "expand", run: () => setDescriptions(true) }, { label: "Collapse all descriptions", icon: "collapse", run: () => setDescriptions(false) }, null,
    { label: distraction ? "Leave distraction-free mode" : "Distraction-free mode", icon: "distraction", run: () => setDistraction(!distraction) },
    ...(host.capabilities.liveSync ? [{ label: liveSync ? "Pause live analysis" : "Resume live analysis", icon: liveSync ? "pause" : "run", run: toggleLive }] : [])
  ];
  let menuOrigin: HTMLElement | null = null;
  function openMenu(items: Array<MenuItem | null>, x: number, y: number): void {
    menuOrigin = document.activeElement as HTMLElement | null;
    menu.replaceChildren(...items.map(item => item ? el("button", { type: "button", role: "menuitem", tabindex: "-1", onclick: () => { closeMenu(); item.run(); } }, icon(item.icon), item.label) : el("hr")));
    menu.hidden = false;
    menu.style.left = `${clamp(x, 4, Math.max(4, root.clientWidth - menu.offsetWidth - 4))}px`;
    menu.style.top = `${clamp(y, 4, Math.max(4, root.clientHeight - menu.offsetHeight - 4))}px`;
    menu.querySelector("button")?.focus();
  }
  function closeMenu(): void { if (!menu.hidden) { menu.hidden = true; menuOrigin?.focus({ preventScroll: true }); } }
  menu.addEventListener("keydown", event => {
    const items = [...menu.querySelectorAll("button")];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
    if (next !== undefined) { event.preventDefault(); items[(next + items.length) % items.length].focus(); }
    if (event.key === "Escape" || event.key === "Tab") { event.preventDefault(); closeMenu(); }
    event.stopPropagation();
  });
  document.addEventListener("pointerdown", event => { if (!menu.contains(event.target as Node)) menu.hidden = true; if (!results.contains(event.target as Node) && event.target !== search) closeResults(); }, { capture: true, signal: embedding?.signal });

  let active = 0;
  function closeResults(): void { results.hidden = true; search.setAttribute("aria-expanded", "false"); search.removeAttribute("aria-activedescendant"); }
  function updateSearch(): void {
    const query = search.value.trim().toLowerCase();
    decorate();
    if (!query) { closeResults(); return; }
    const rank = (node: RevimNode) => nodeTitle(node).toLowerCase().startsWith(query) ? 0 : nodeTitle(node).toLowerCase().includes(query) ? 1 : 2;
    const found = index.document.nodes.filter(node => matches(node, query)).sort((a, b) => rank(a) - rank(b) || nodeTitle(a).localeCompare(nodeTitle(b))).slice(0, 12);
    active = 0;
    results.replaceChildren(...(found.length ? found.map((node, position) => {
      const symbol = rank(node) === 2 ? node.sources?.find(source => source.symbol?.toLowerCase().includes(query))?.symbol : undefined;
      const place = [...index.lineage(node.id).slice(1).reverse().map(nameOf), symbol ? `defines ${symbol}` : ""].filter(Boolean).join(" / ");
      return el("button", { type: "button", id: `revim-result-${position}`, role: "option", tabindex: "-1", class: `row tone-${nodeTone(node)}`, "data-id": node.id, onclick: () => choose(node.id) }, icon(nodeIcon(node)), el("span", {}, nodeTitle(node), el("small", {}, place || "Overview")));
    }) : [el("p", {}, "No matching part. Try a file name, symbol or feature.")]));
    results.hidden = false;
    search.setAttribute("aria-expanded", "true");
    highlightResult();
  }
  function highlightResult(): void {
    results.querySelectorAll("[role=option]").forEach((item, position) => { item.setAttribute("aria-selected", String(position === active)); if (position === active) { item.scrollIntoView({ block: "nearest" }); search.setAttribute("aria-activedescendant", item.id); } });
  }
  function choose(id: string): void { search.value = ""; closeResults(); reveal(id); }
  search.addEventListener("input", updateSearch);
  search.addEventListener("focus", () => { if (search.value) updateSearch(); });
  search.addEventListener("keydown", event => {
    const options = results.querySelectorAll<HTMLElement>("[role=option]");
    if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); if (options.length) { active = (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length; highlightResult(); } }
    if (event.key === "Enter" && options[active]) choose(options[active].dataset.id!);
    if (event.key === "Escape") { search.value = ""; updateSearch(); shell.focus(); }
    event.stopPropagation();
  });

  // ---- Pointer and keyboard -----------------------------------------------------------------
  shell.addEventListener("wheel", event => {
    if ((event.target as HTMLElement).closest(".player, .overlay")) return;
    event.preventDefault();
    const rect = shell.getBoundingClientRect();
    if (event.shiftKey && !event.ctrlKey) { panX -= event.deltaX || event.deltaY; applyTransform(); return; }
    const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    keepZooming();
    zoomAt(scale * Math.exp(-clamp(delta, -120, 120) * (event.ctrlKey ? 0.008 : 0.0016)), event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });
  shell.addEventListener("pointerdown", event => {
    if (event.button > 1 || (event.target as Element).closest(".node, .portal, .wire, .corner, .player, .banner, .status, .overlay:not([hidden])")) return;
    const origin = { x: event.clientX, y: event.clientY, panX, panY };
    let moved = false;
    shell.setPointerCapture(event.pointerId);
    const move = (next: PointerEvent) => {
      if (!moved && Math.hypot(next.clientX - origin.x, next.clientY - origin.y) < 3) return;
      moved = true;
      shell.classList.add("panning");
      panX = origin.panX + next.clientX - origin.x; panY = origin.panY + next.clientY - origin.y;
      applyTransform();
    };
    shell.addEventListener("pointermove", move);
    shell.addEventListener("lostpointercapture", () => {
      shell.removeEventListener("pointermove", move);
      shell.classList.remove("panning");
      if (moved) persist(); else if (event.button === 0) clearSelection();
    }, { once: true });
  });
  shell.addEventListener("contextmenu", event => { if (!(event.target as Element).closest(".player, .corner")) { event.preventDefault(); openMenu(canvasMenu(), event.clientX, event.clientY); } });

  function moveSelection(key: string): void {
    const from = boxes.get((document.activeElement as HTMLElement | null)?.dataset?.nodeId ?? "") ?? (selected?.type === "node" ? boxes.get(selected.id) : undefined);
    const horizontal = key === "ArrowLeft" || key === "ArrowRight";
    const sign = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
    let best: { id: string; score: number } | undefined;
    for (const [id, box] of boxes) {
      if (!from) { best ??= { id, score: 0 }; continue; }
      if (box === from) continue;
      const dx = box.x + box.width / 2 - from.x - from.width / 2, dy = box.y + box.height / 2 - from.y - from.height / 2;
      const along = (horizontal ? dx : dy) * sign, across = Math.abs(horizontal ? dy : dx);
      if (along <= 1) continue;
      const score = along + across * 2;
      if (!best || score < best.score) best = { id, score };
    }
    if (!best) return;
    if (index.nodes.has(best.id)) select("node", best.id); else setRoving(best.id);
    cards.get(best.id)!.focus({ preventScroll: true });
    bringIntoView([best.id]);
  }
  // The editor owns its page, so shortcuts also work before anything has been focused.
  document.addEventListener("keydown", event => {
    if (event.defaultPrevented || embedding) return;
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select") || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape") {
      if (player.active) player.dismiss();
      else if (picked.size > 1) clearSelection();
      else if (past || review) leavePast();
      else if (selected) clearSelection();
      else if (scopeId) enter(index.nodes.get(scopeId)?.parentId ?? null);
      else if (distraction) setDistraction(false);
      return;
    }
    const node = target.dataset.nodeId ? index.nodes.get(target.dataset.nodeId) : undefined;
    if (node && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      if (event.shiftKey) togglePick("node", node.id);
      else if (event.key === "Enter" && index.children(node.id).length) enter(node.id); else select("node", node.id);
      return;
    }
    if (event.key.startsWith("Arrow") && (shell.contains(target) || target === document.body)) { event.preventDefault(); moveSelection(event.key); return; }
    if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
      if (node) { event.preventDefault(); const box = target.getBoundingClientRect(); openMenu(nodeMenu(node), box.left + 20, box.top + 20); }
      return;
    }
    const actions: Record<string, () => void> = {
      "/": () => search.focus(), i: () => setInspector(inspectorHidden), h: () => togglePanel("history"), v: () => togglePanel("vision"), ...(host.capabilities.project ? { l: () => togglePanel("library") } : {}), f: () => fit(), a: arrange, z: () => setFocus(!focusMode),
      d: () => setDistraction(!distraction), "+": () => zoomAt(scale * 1.25), "=": () => zoomAt(scale * 1.25), "-": () => zoomAt(scale / 1.25), "0": () => zoomAt(1)
    };
    const action = actions[event.key.toLowerCase()];
    if (action) { event.preventDefault(); action(); }
  });

  // ---- Host messages ------------------------------------------------------------------------
  function setStatus(state: string, message: string): void {
    statusText.textContent = message;
    status.dataset.state = state;
    const image = { pending: "indexing", error: "repair", paused: "idle" }[state] as "indexing" | undefined;
    statusImage.hidden = !image;
    if (image) statusImage.src = host.mascot(image);
  }
  function toggleLive(): void {
    if (!host.capabilities.liveSync) return;
    liveSync = !liveSync;
    host.post({ type: "setLiveSync", enabled: liveSync });
    status.title = liveSync ? "Pause live analysis" : "Resume live analysis";
    setStatus(liveSync ? "current" : "paused", liveSync ? "Watching source files" : "Live analysis paused");
    persist();
  }
  /** Takes over what the host found to be signed. True when that changes what is shown. */
  function receiveSeals(next: string[] | undefined): boolean {
    if (!next || next.length === seals.size && next.every(item => seals.has(item))) return false;
    seals = new Set(next);
    const known = seals;
    setApprovalCheck((statement, signature) => known.has(sealOf(statement, signature)));
    return true;
  }
  function receiveDocument(message: Extract<HostMessage, { type: "document" }>): void {
    revision = message.revision;
    const resealed = message.document !== null && receiveSeals(message.seals);
    const redraw = () => { if (resealed && documentModel) { render(); refreshInspector(); } };
    if (!message.document) {
      // A half-typed document should not erase the picture the reader is using.
      if (documentModel) setStatus("error", "Document has an error. Showing the last valid version.");
      else showProblem(message.error ?? "Unknown error");
      return;
    }
    const text = canonicalJson(message.document);
    const echo = pending.lastIndexOf(text);
    if (echo >= 0) { pending = pending.slice(echo + 1); redraw(); return; }
    pending = [];
    const first = documentModel === null;
    const incoming = message.document;
    if (!first && text === canonicalJson(documentModel)) { redraw(); return; }
    const diff = documentModel ? compareGraphs(documentModel, incoming) : undefined;
    const previousBoxes = new Map([...boxes].map(([id, box]) => [id, { x: box.x, y: box.y }]));
    const leaving = diff?.nodes.removed.map(id => cards.get(id)).filter((item): item is HTMLElement => Boolean(item)) ?? [];
    if (message.undoable && documentModel) { undoStack = [...undoStack, createPatch(documentModel, incoming)].slice(-100); redoStack = []; }
    documentModel = incoming;
    if (past && past.mode !== "view" && review) { reviewPast(review.label); renderBanner(); }
    if (review && !past) { review = null; onlyChanges = false; if (panel === "changes") panel = "auto"; renderBanner(); }
    if (diff && !past) {
      changed = new Map([...diff.nodes.added.map(id => [id, "added"] as const), ...diff.nodes.modified.map(id => [id, "modified"] as const)]);
      // A change inside a closed group is signalled on the group itself.
      const next = new GraphIndex(incoming);
      for (const id of [...changed.keys()]) for (const parent of next.lineage(id).slice(1)) if (!changed.has(parent)) changed.set(parent, "modified");
    }
    if (history.record(incoming, first && !history.snapshots.length ? "First opened" : first ? "Changed while closed" : diff ? describeDiff(diff) : "Updated", { revision })) saveHistory();
    if (selected?.type === "node" && !incoming.nodes.some(node => node.id === selected!.id)) selected = null;
    for (const [id, type] of picked) if (type === "node" && !incoming.nodes.some(node => node.id === id)) picked.delete(id);
    // An explanation stays open while what it points at still exists.
    if (step?.actions.some(action => "nodeIds" in action && action.nodeIds.some(id => !incoming.nodes.some(node => node.id === id)))) player.dismiss();
    render();
    if (selected?.type === "edge" && !view.edges.some(edge => edge.id === selected!.id)) selected = null;
    refreshInspector();
    if (first) {
      const saved = viewports.get(scopeId ?? "");
      if (saved) { scale = saved.scale; panX = saved.x; panY = saved.y; applyTransform(); } else fit(OPENING);
      if (!status.dataset.state) setStatus("current", host.capabilities.liveSync ? "Watching source files" : `${plural(incoming.nodes.length, "node")}${host.capabilities.edit ? "" : ", read-only"}`);
      if (!liveSync && host.capabilities.liveSync) { host.post({ type: "setLiveSync", enabled: false }); setStatus("paused", "Live analysis paused"); }
    } else if (!past) {
      glide(previousBoxes);
      if (!reducedMotion()) {
        for (const id of diff!.nodes.added) cards.get(id)?.animate([{ opacity: 0, scale: "0.94" }, { opacity: 1, scale: "1" }], { duration: 260, easing: "ease-out" });
        for (const ghost of leaving) { ghost.classList.add("leaving"); ghost.inert = true; stage.append(ghost); ghost.animate([{ opacity: 1 }, { opacity: 0, scale: "0.96" }], { duration: 420 }).finished.finally(() => ghost.remove()); }
      }
      applyTransform();
    }
  }
  host.onMessage(message => {
    switch (message.type) {
      case "history": if (!documentModel) history.snapshots = message.snapshots; break;
      case "document": receiveDocument(message); break;
      case "analysisStatus": setStatus(message.status, message.message); break;
      case "explanation": if (past) leavePast(); player.play(message.explanation, message.proposal, message.contradictions ?? (documentModel ? findContradictions(documentModel, message.explanation.steps).map(item => item.text) : [])); break;
      case "proposal": player.settle(message.id, message.state, message.error); break;
      case "voice": inspector.composer.setVoice(message); break;
      case "attached": inspector.composer.attach(message.items); break;
      case "connections": inspector.composer.setConnections(message); break;
      case "assistant": inspector.composer.setAssistant(message.state, message.message); break;
      case "openChat": if (past) leavePast(); panel = "auto"; setInspector(true); refreshInspector(); if (!inspector.composer.isShown()) { clearSelection(); refreshInspector(); } inspector.composer.begin(); break;
      case "work": inspector.composer.showWork(message.event); break;
      case "reveal": if (past) leavePast(); reveal(message.nodeId); break;
      case "baseline": if (message.error === undefined) { if (documentModel) openBaseline(message.label, message, message.code); } else setStatus("error", message.error); break;
      case "tools": inspector.work.setTools(message); refreshInspector(); break;
      case "records": records = { tasks: message.tasks, runs: message.runs, missing: message.missingTasks ?? 0 }; runsOfTools = message.findings; if (documentModel) { render(); refreshInspector(); } break;
      case "sourcePreview": {
        const preview = inspectorRoot.querySelector<HTMLElement>(".source-preview");
        const content = preview?.querySelector("pre");
        if (!preview || !content || preview.dataset.nodeId !== message.nodeId) return;
        content.replaceChildren(...(message.error ? [message.error] : (message.lines ?? []).map(({ number, text }) => el("span", { class: number === message.line ? "active" : "" }, el("i", {}, String(number)), text))));
      }
    }
  });
  new ResizeObserver(() => { if (documentModel) drawMinimap(); }).observe(shell);
  addEventListener("resize", () => { if (documentModel && fitted) fit(OPENING); }, { signal: embedding?.signal });
  setInspector(!inspectorHidden && innerWidth > 860);
  setDistraction(distraction);
  host.post({ type: "ready" });
  return {
    follow: viewport => { following = true; if (viewport.scale !== scale) keepZooming(); ({ scale, x: panX, y: panY } = viewport); applyTransform(); following = false; },
    // A group that did not exist yet has nothing to show, so its nearest known container is shown instead.
    show: id => { following = true; enter(id !== null && index.nodes.has(id) ? id : null); following = false; }
  };
}
