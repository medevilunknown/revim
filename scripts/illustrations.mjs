// Hand-written example maps for ideas Revim cannot analyse yet. They are never results of an analysis.
import { writeFileSync, mkdirSync } from "node:fs";
import { layeredLayout } from "../packages/core/out/index.js";
import { serializeRevim, validateRevim } from "../packages/format/out/index.js";

const N = (id, title, icon, tone, summary, parent, kind) => ({ id, title, icon, tone, summary, parent, kind });
export const ILLUSTRATIONS = [
  { file: "live-streaming", name: "Live streaming for a social app", about: "How live video could be added to an app that already uses PostgreSQL. The database decides who may watch. It never carries the video.",
    nodes: [N("app", "Social app", "screen", "blue", "Where people post, follow and watch.", null, "application"),
      N("camera", "Streamer's camera", "screen", "blue", "Sends one video stream.", "app"), N("player", "Viewer's player", "screen", "blue", "Picks a quality that fits the connection.", "app"),
      N("api", "App server", "service", "teal", "Checks permission and hands out short-lived tokens.", null, "service"),
      N("db", "PostgreSQL", "data", "amber", "Already there. Holds people, follows and stream records.", null, "data"), N("streams", "Stream records", "table", "amber", "Title, state, start and end. No video.", "db", "software:table"), N("follows", "Follows", "table", "amber", "Who may see a stream for followers only.", "db", "software:table"),
      N("media", "Media service", "system", "violet", "New. Bought, or run by yourself.", null, "system"), N("ingest", "Receive", "service", "violet", "Accepts one stream over RTMP, SRT or WebRTC.", "media", "media:ingest"), N("transcode", "Make qualities", "logic", "violet", "Turns one stream into several sizes. The most computing work.", "media", "media:transform"), N("deliver", "Deliver", "service", "violet", "Copies the video to each viewer. The most traffic.", "media", "media:delivery"),
      N("moderation", "Moderation", "auth", "pink", "Someone must be able to stop a stream.", null, "feature")],
    edges: [["camera", "api", "calls", "asks to start"], ["api", "streams", "writes", "creates"], ["player", "api", "calls", "asks to watch"], ["api", "follows", "reads", "checks"], ["camera", "ingest", "media:sends-video", "sends video"], ["ingest", "transcode", "media:sends-video", "one quality"], ["transcode", "deliver", "media:sends-video", "many qualities"], ["deliver", "player", "media:sends-video", "plays"], ["ingest", "api", "sends", "started, stopped"], ["moderation", "ingest", "control:stops", "can stop"]],
    requirement: ["Watch friends live", ["A viewer sees the picture within five seconds of the start", "Only allowed people can watch", "A moderator can stop a stream within one minute"], ["api", "media"], ["How many people may watch one stream?", "Are streams recorded?"]] },
  { file: "machine-learning", name: "Training an image classifier", about: "The stages of a small machine learning project. Real metrics and shapes would come from recorded runs and exported models.",
    nodes: [N("data", "Data", "data", "amber", "Everything the model learns from.", null, "ml:dataset"), N("images", "Labelled images", "data", "amber", "Version 3. Each image has one label.", "data", "ml:dataset"), N("split", "Split", "logic", "amber", "Keeps test images apart, so that the result is honest.", "data", "ml:transform"),
      N("prepare", "Prepare", "logic", "cyan", "Resize, normalise and vary the images.", null, "ml:transform"),
      N("model", "Model", "system", "violet", "The network and its layers.", null, "ml:model"), N("conv", "Convolution layers", "component", "violet", "Input 3 × 224 × 224, output 512 × 7 × 7.", "model", "ml:layer"), N("pool", "Average pool", "component", "violet", "512 × 7 × 7 to 512.", "model", "ml:layer"), N("head", "Classifier", "component", "violet", "512 numbers to 10 classes.", "model", "ml:layer"),
      N("train", "Train", "run", "green", "Compares guesses with labels and adjusts the weights.", null, "ml:training"), N("loss", "Loss", "logic", "green", "Cross-entropy.", "train", "ml:loss"), N("optimizer", "Optimizer", "logic", "green", "Changes weights a little at each step.", "train", "ml:optimizer"),
      N("checkpoint", "Saved weights", "file", "amber", "A file that must be loaded safely.", null, "ml:checkpoint"), N("evaluate", "Evaluate", "test", "pink", "Measures only on images the model never saw.", null, "ml:evaluation"), N("serve", "Answer requests", "api", "blue", "Uses the saved weights. Must prepare images in the same way.", null, "service")],
    edges: [["images", "split", "ml:flows", "all images"], ["split", "prepare", "ml:flows", "training part"], ["prepare", "conv", "ml:flows", "batches"], ["conv", "pool", "ml:flows", "features"], ["pool", "head", "ml:flows", "512 numbers"], ["head", "loss", "ml:flows", "guesses"], ["split", "loss", "ml:flows", "labels"], ["loss", "optimizer", "ml:flows", "gradients"], ["optimizer", "model", "ml:updates", "adjusts weights"], ["train", "checkpoint", "writes", "saves"], ["checkpoint", "evaluate", "reads", "loads"], ["split", "evaluate", "ml:flows", "test part"], ["checkpoint", "serve", "reads", "loads"], ["serve", "prepare", "uses", "same steps"]] },
  { file: "cross-language", name: "One feature in four languages", about: "Searching photos by a sentence. Each language keeps its own meaning: a promise, a channel, a borrowed value and a transaction are not the same thing.",
    nodes: [N("web", "Search page", "screen", "blue", "TypeScript. Waits for a promise, and the page stays usable.", null, "application"), N("gateway", "Gateway", "service", "teal", "Go. One goroutine per request, joined through a channel.", null, "service"), N("handler", "Search handler", "api", "teal", "Asks two services at once, with a time limit.", "gateway", "software:api"), N("channel", "Results channel", "event", "teal", "Blocks until a result or the time limit arrives.", "gateway", "go:channel"),
      N("ranker", "Meaning of the sentence", "logic", "violet", "Python. Runs a model that turns text into numbers.", null, "service"), N("index", "Vector index", "component", "orange", "Rust. Borrows the stored vectors and never copies them.", null, "component"), N("db", "Photos", "table", "amber", "SQL. A row appears only when its transaction commits.", null, "software:table")],
    edges: [["web", "handler", "calls", "HTTP, waits"], ["handler", "ranker", "calls", "gRPC, at most 200 ms"], ["ranker", "channel", "sends", "numbers"], ["channel", "index", "calls", "search"], ["index", "db", "reads", "photo identities"], ["handler", "channel", "receives", "first answer or time limit"]] },
  { file: "agent-workflow", name: "Proposed agent workflow", about: "The design in docs/AGENT-HARNESS.md. Revim's map and agent tools exist. The workflow and the sandbox do not.",
    nodes: [N("person", "Person", "external", "orange", "Owns the goal. The only one who approves and confirms.", null, "external"), N("goal", "Goal and requirements", "vision", "orange", "What the product should do and how it will be checked.", null, "feature"), N("map", "Map", "system", "teal", "What exists, what is missing, and how that is known.", null, "system"),
      N("work", "Workflow", "logic", "violet", "A step ends when its record exists, not when a model says so.", null, "system"), N("investigate", "Investigate", "search", "violet", "Finds the cause, with a source location.", "work", "agent:step"), N("challenge", "Challenge", "unknown", "violet", "Tries to prove the finding wrong.", "work", "agent:step"), N("propose", "Propose", "edit", "violet", "Planned parts, cost, risk and the way back.", "work", "agent:step"), N("check", "Check", "test", "violet", "Compares each criterion with recorded results.", "work", "agent:step"),
      N("agent", "Your coding agent", "external", "blue", "Claude Code, Codex, Cursor or another. Changes the code.", null, "external"), N("sandbox", "Sandbox", "system", "pink", "Runs project code without network, secrets or host folders.", null, "system"), N("policy", "Limits", "auth", "pink", "Time, memory, processes, files and network.", "sandbox", "agent:policy"), N("runner", "Runner", "run", "pink", "Runs one command in a separate working copy.", "sandbox", "agent:runner"), N("log", "Log", "file", "pink", "Command, exit code, environment and revision.", "sandbox", "agent:record")],
    edges: [["person", "goal", "agent:approves", "approves"], ["goal", "map", "uses", "is compared with"], ["map", "investigate", "agent:informs", "gap"], ["investigate", "challenge", "agent:hands-over", "finding"], ["challenge", "propose", "agent:hands-over", "survived"], ["propose", "person", "agent:asks", "asks"], ["person", "agent", "agent:authorises", "allows one change"], ["agent", "runner", "calls", "run the tests"], ["policy", "runner", "control:limits", "limits"], ["runner", "log", "writes", "records"], ["log", "check", "reads", "evidence"], ["check", "map", "agent:updates", "updates"]] },
  { file: "security-boundaries", name: "Security boundaries of Revim", about: "What crosses each boundary today, and the rule for it. Drawn by hand from docs/THREAT-MODEL.md.",
    nodes: [N("computer", "Your computer", "system", "teal", "Everything here works without a network.", null, "system"), N("source", "Project files", "file", "neutral", "Untrusted. Read, never run.", "computer", "source"), N("reader", "Analyzer", "logic", "teal", "Parses text, with limits on size and number.", "computer", "logic"), N("file", ".revim file", "data", "amber", "Untrusted. Checked before use.", "computer", "data"), N("canvas", "Canvas", "screen", "blue", "Shows text literally. Runs only its own script.", "computer", "component"), N("host", "VS Code extension", "component", "blue", "Checks each message and path. Asks before anything is sent.", "computer", "component"), N("keys", "System key store", "auth", "pink", "Holds the key for your AI, one per address.", "computer", "software:auth"), N("server", "Agent server", "api", "violet", "One folder. No port, no commands, no source changes.", "computer", "service"),
      N("agent", "Your coding agent", "external", "violet", "Has its own permissions. Revim does not control it.", null, "external"), N("ai", "AI service you chose", "external", "green", "Gets a question and part of the map, after you agree.", null, "external")],
    edges: [["source", "reader", "security:crosses", "text only"], ["reader", "file", "writes", "facts"], ["file", "host", "security:crosses", "validated"], ["host", "canvas", "sends", "document"], ["canvas", "host", "security:crosses", "known messages only"], ["keys", "host", "reads", "one key"], ["host", "ai", "security:crosses", "after consent"], ["ai", "host", "security:crosses", "validated answer"], ["agent", "server", "security:crosses", "sixteen kinds of edit"], ["server", "file", "writes", "marked with the agent's name"]] }
];

export function illustration({ name, about, nodes, edges, requirement }) {
  const document = {
    schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0",
    project: { name, description: `Illustration, written by hand. Not an analysis of a real project. ${about}` },
    nodes: nodes.map(node => ({ id: node.id, kind: node.kind ?? "component", title: node.title, summary: node.summary, position: { x: 0, y: 0 }, verified: "proposed", tags: ["illustration"], ...(node.parent ? { parentId: node.parent } : {}), presentation: { icon: node.icon, tone: node.tone } })),
    relationships: edges.map(([source, target, kind, label]) => ({ id: `${source}->${target}:${kind}`, source, target, kind, label, certainty: "proposed" })),
    views: [], annotations: []
  };
  if (requirement) {
    const [title, criteria, nodeIds, questions] = requirement;
    document.vision = { statement: about, approval: "approved", statedBy: "the example author", budget: "Free while testing" };
    document.requirements = [{ id: "requirement:1", title, approval: "approved", requestedBy: "the example author", criteria: criteria.map((text, index) => ({ id: `criterion-${index + 1}`, text })), nodeIds, questions }];
  }
  for (const parent of new Set(document.nodes.map(node => node.parentId))) {
    const inside = document.nodes.filter(node => node.parentId === parent);
    const top = id => { let node = document.nodes.find(item => item.id === id); while (node && node.parentId !== parent) node = document.nodes.find(item => item.id === node.parentId); return node?.id; };
    const links = document.relationships.map(edge => ({ ...edge, source: top(edge.source), target: top(edge.target) })).filter(edge => edge.source && edge.target && edge.source !== edge.target);
    const places = layeredLayout(inside.map(node => ({ id: node.id, width: 264, height: 196 })), links);
    for (const node of inside) node.position = places.get(node.id);
  }
  const checked = validateRevim(document);
  if (!checked.valid) throw new Error(`${name}: ${checked.errors.join("; ")}`);
  return document;
}

export function writeIllustrations(folder) {
  mkdirSync(folder, { recursive: true });
  return ILLUSTRATIONS.map(item => { const text = serializeRevim(illustration(item)); writeFileSync(new URL(`${item.file}.revim`, folder), text); return { ...item, text }; });
}
