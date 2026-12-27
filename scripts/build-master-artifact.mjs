// Builds docs/REVIM-MASTER-ARTIFACT.html from the documents, maps and icons in this repository.
// npm run docs writes it. npm run docs:check fails when it is out of date or a link leads nowhere.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import MarkdownIt from "markdown-it";
import { parseRevim } from "../packages/format/out/index.js";
import { ILLUSTRATIONS, illustration, writeIllustrations } from "./illustrations.mjs";
import { languagesPage } from "./languages.mjs";
import { DEFAULTS, PRICES_CHECKED } from "./streaming-cost.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUTPUT = "docs/REVIM-MASTER-ARTIFACT.html", SPEC = "docs/REVIM-MASTER-SPECIFICATION.md";
const checking = process.argv.includes("--check");
const inputs = new Map();
const read = file => { const text = readFileSync(path.join(ROOT, file), "utf8"); inputs.set(file, text); return text; };
const escape = text => String(text).replace(/[&<>"]/g, character => `&#${character.charCodeAt(0)};`);
const slug = text => text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");
const svg = file => `data:image/svg+xml;base64,${Buffer.from(read(file)).toString("base64")}`;

// Documents that become pages, in reading order.
const DOCUMENTS = [
  ["Product and plan", [["audit", "docs/AUDIT.md"], ["requirements", "docs/PRODUCT-REQUIREMENTS.md"], ["ledger", "docs/COMPLETION-LEDGER.md"], ["roadmap", "docs/ROADMAP.md"], ["decisions", "docs/DECISIONS.md"], ["development", "docs/DEVELOPMENT.md"], ["opportunities", "docs/OPPORTUNITIES.md"]]],
  ["How it works", [["architecture", "docs/ARCHITECTURE.md"], ["support", "docs/LANGUAGES.md"], ["graph", "specifications/semantic-graph-v1.md"], ["format", "specifications/revim-format-v1.md"], ["explanations", "specifications/explanation-protocol-v1.md"], ["extending", "docs/EXTENDING.md"], ["design", "docs/DESIGN-BOOK.md"]]],
  ["Safety, cost and quality", [["security", "SECURITY.md"], ["threats", "docs/THREAT-MODEL.md"], ["harness", "docs/AGENT-HARNESS.md"], ["resources", "docs/RESOURCES-AND-BUDGET.md"], ["testing", "docs/TESTING.md"], ["licensing", "docs/LICENSING.md"]]],
  ["Research", [["research", "research/README.md"], ["competitors", "research/competitors.md"], ["visualization", "research/visualization-framework.md"], ["languages", "research/languages.md"], ["emerging", "research/emerging-languages.md"], ["agents", "research/agents-and-context.md"], ["people", "research/human-factors.md"], ["streaming", "research/live-streaming-costs.md"], ["cryptography", "research/cryptography.md"], ["inventory", "docs/RESEARCH-INVENTORY.md"]]]
];
const pageOf = new Map(DOCUMENTS.flatMap(([, items]) => items.map(([id, file]) => [file, id])));
const problems = [];
if (!languagesPage(checking)) problems.push("docs/LANGUAGES.md is out of date. Run npm run docs");
const anchors = new Map(); // file -> heading slugs, as GitHub makes them
function headingsOf(file) {
  if (!anchors.has(file)) {
    const seen = new Map(), found = new Set();
    let fence = false;
    for (const line of readFileSync(path.join(ROOT, file), "utf8").split("\n")) {
      if (line.startsWith("```")) fence = !fence;
      const heading = !fence && /^#{1,6}\s+(.*)$/.exec(line);
      if (!heading) continue;
      const base = slug(heading[1].replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "")), count = seen.get(base) ?? 0;
      seen.set(base, count + 1); found.add(count ? `${base}-${count}` : base);
    }
    anchors.set(file, found);
  }
  return anchors.get(file);
}

/** Renders one Markdown document. Links between documents stay inside the portal. */
function render(file, id, markdown, { fold = false } = {}) {
  const md = new MarkdownIt({ html: false, linkify: false, typographer: false });
  const used = new Map();
  const text = markdown.replace(/<!-- status -->\n([\s\S]*?)<!-- \/status -->/g, (_, list) => `\n\`\`\`states\n${list.trim()}\n\`\`\`\n`);
  const link = target => {
    if (/^https?:/.test(target)) return target;
    const [to, hash] = target.split("#");
    const full = to ? path.posix.normalize(path.posix.join(path.posix.dirname(file), decodeURIComponent(to))) : file;
    if (!existsSync(path.join(ROOT, full)) && full !== OUTPUT) { problems.push(`${file}: ${target} does not exist`); return target; }
    if (hash && full.endsWith(".md") && !headingsOf(full).has(hash)) problems.push(`${file}: ${target} has no such heading`);
    if (full === OUTPUT) return "#start";
    if (full === SPEC) return hash ? `#${specTarget(hash)}` : "#specification";
    const page = pageOf.get(full);
    return page ? `#${hash ? `${page}--${hash}` : page}` : path.posix.relative("docs", full);
  };
  md.core.ruler.push("portal", state => {
    state.tokens.forEach((token, position) => {
      if (token.type === "heading_open") {
        const base = slug(state.tokens[position + 1].children.filter(child => child.type === "text" || child.type === "code_inline").map(child => child.content).join(""));
        const count = used.get(base) ?? 0; used.set(base, count + 1);
        token.attrSet("id", token.tag === "h1" ? `${id}--title` : `${id}--${count ? `${base}-${count}` : base}`);
      }
      for (const child of token.children ?? []) if (child.type === "link_open") child.attrSet("href", link(child.attrGet("href")));
    });
  });
  md.renderer.rules.table_open = () => `<div class="table"><table>`;
  md.renderer.rules.table_close = () => "</table></div>";
  md.renderer.rules.bullet_list_open = (tokens, position) => {
    const items = []; let depth = 0;
    for (let at = position; at < tokens.length; at += 1) { const token = tokens[at]; if (token.type === "bullet_list_open") depth += 1; if (token.type === "bullet_list_close" && --depth === 0) break; if (token.type === "inline") items.push(token.content); }
    return items.length > 9 && items.every(item => item.length < 48) ? `<ul class="columns">` : "<ul>";
  };
  const fence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, position, ...rest) => {
    if (tokens[position].info !== "states") return fence(tokens, position, ...rest);
    return `<ul class="states">${statesIn(tokens[position].content).map(([state, sentence]) => `<li><span class="state ${slug(state)}">${state}</span> <span>${inline(sentence)}</span></li>`).join("")}</ul>`;
  };
  const inline = sentence => md.renderInline(sentence);
  let html = md.render(text);
  // Each second-level section of a specification part can be closed on its own.
  if (fold) html = html.replace(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>([\s\S]*?)(?=<h2 |$)/g, (_, anchor, title, body) => `<details class="part" open><summary id="${anchor}">${title}</summary>${body}</details>`);
  return { html, statement: inline };
}
const statesIn = text => [...text.matchAll(/^- \*\*(.+?):\*\* (.*)$/gm)].map(match => [match[1], match[2]]);

// The specification: an introduction and one page for each part.
const spec = read(SPEC);
const parts = spec.split(/^(?=## (?:Part \d+: |Final mission))/m);
const raise = text => { let fenced = false; return text.split("\n").map(line => { if (line.startsWith("```")) fenced = !fenced; return !fenced && /^##+ /.test(line) ? line.slice(1) : line; }).join("\n"); };
const partId = text => /^## Part (\d+)/.test(text) ? `part-${/^## Part (\d+)/.exec(text)[1]}` : "mission";
function specTarget(hash) {
  for (const part of parts.slice(1)) if (slug(/^## (.*)$/m.exec(part)[1].replace(/`/g, "")) === hash) return partId(part);
  return `specification--${hash}`;
}
const version = /Specification version: (.*)/.exec(spec)[1], revision = /Source revision: (.*)/.exec(spec)[1], date = /^- Date: (.*)$/m.exec(spec)[1];

const markdown = {}, pages = [];
const add = (group, id, title, html, source, number) => { pages.push({ group, id, title, html, number }); if (source) markdown[id] = source; };
const plain = text => text.replace(/[`*]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
const statements = [];

const specPages = parts.map((text, position) => {
  const id = position ? partId(text) : "specification", title = position ? plain(/^## (.*)$/m.exec(text)[1]) : "About the specification";
  const { html, statement } = render(SPEC, id, position ? raise(text) : text, { fold: position > 0 });
  const block = /<!-- status -->\n([\s\S]*?)<!-- \/status -->/.exec(text);
  if (block) for (const [state, sentence] of statesIn(block[1])) statements.push({ id, title, state, html: statement(sentence) });
  return { id, title, html, text };
});

// Interactive maps.
const REAL = [
  { id: "map-revim", title: "Revim, drawn by Revim", file: "architecture.revim", text: "Files, imports, routes and tables were read from this repository. The names and descriptions of the systems were written by its maintainers." },
  { id: "map-social", title: "From goal to code: a social app", file: "examples/social-app/architecture.revim", text: "The map was read from a small, unfinished example app. Its goal and requirements were written for the example. Press V to see which requirements have no code, which one failed, and which nobody has confirmed." }
];
if (!checking) writeIllustrations(new URL("../examples/illustrations/", import.meta.url));
const maps = Object.fromEntries(REAL.map(item => [item.id, parseRevim(read(item.file))]));
for (const item of ILLUSTRATIONS) maps[`map-${item.file}`] = illustration(item);
const map = (id, title) => `<div class="map" data-map="${id}" data-title="${escape(title)}"></div><p class="note">Double-click a part to look inside, and Escape to go back. Select a part or a wire to read about it. V shows the goal, slash searches the map.</p>`;
const relations = document => { const names = new Map(document.nodes.map(node => [node.id, node.presentation?.title ?? node.title])); return `<h2>Its connections in words</h2><div class="table"><table><thead><tr><th>From</th><th>Kind</th><th>What crosses</th><th>To</th></tr></thead><tbody>${document.relationships.map(edge => `<tr><td>${escape(names.get(edge.source))}</td><td><code>${escape(edge.kind)}</code></td><td>${escape(edge.label ?? "")}</td><td>${escape(names.get(edge.target))}</td></tr>`).join("")}</tbody></table></div>`; };

const states = ["Verified", "Implemented", "Proposed", "Research pending", "Blocked"];
const count = state => statements.filter(item => item.state === state).length;
add("Start here", "start", "Revim shows what your AI builds", `<h1>Revim shows what your AI builds</h1>
<p>Write down what you want. Revim reads the code and shows which parts exist, which are missing, and what nobody has checked. This is its own map.</p>
${map("map-revim", "Revim")}
<h2>What you can do here</h2><ul><li><a href="#state">See what exists and what is only planned</a></li><li><a href="#map-social">Follow a goal down to the code in an example app</a></li><li><a href="#specification">Read the complete specification</a>, all 50 parts</li><li><a href="#budget">Try the live streaming cost calculator</a></li></ul>
<p>Press <kbd>/</kbd> to search everything. On most pages, <b>Copy as Markdown</b> gives you the text to hand to a coding agent.</p>
<h2>About this file</h2><p>Specification ${escape(version)}, ${escape(date)}. Source revision ${escape(revision)}. It works without a network and sends nothing. It is built from the documents in the repository with <code>npm run docs</code>.</p>`);
add("Start here", "state", "What exists", `<h1>What exists</h1><p>Every statement about the state of the specification's 50 parts. “Verified” means used or tested in a real VS Code window. It does not mean that people have been shown to benefit.</p>
<div class="filters" role="group" aria-label="Show one state"><button class="btn" data-state-filter="" aria-pressed="true">All ${statements.length}</button>${states.map(state => `<button class="btn" data-state-filter="${state}" aria-pressed="false">${state} ${count(state)}</button>`).join("")}</div>
<div class="table"><table id="state-table"><thead><tr><th>State</th><th>Statement</th><th>Part</th></tr></thead><tbody>${statements.map(item => `<tr data-state="${item.state}"><td><span class="state ${slug(item.state)}">${item.state}</span></td><td>${item.html}</td><td><a href="#${item.id}">${escape(item.title)}</a></td></tr>`).join("")}</tbody></table></div>
<p class="note">These are counts of statements, not a measure of progress. The parts differ too much in size for a percentage to mean anything.</p>`);
for (const item of REAL) add("Maps", item.id, item.title, `<h1>${item.title}</h1><p class="origin"><b class="real">Read from source</b></p><p>${item.text}</p>${map(item.id, item.title)}`);
for (const item of ILLUSTRATIONS) { const id = `map-${item.file}`; add("Maps", id, item.name, `<h1>${item.name}</h1><p class="origin"><b class="made">Illustration</b><span>Written by hand. Not an analysis of a real project. Dotted lines mean planned.</span></p><p>${item.about}</p>${map(id, item.name)}${relations(maps[id])}`); }

const field = (name, label, max, step) => `<label>${label} <span><output data-of="${name}"></output></span><input type="range" name="${name}" min="0" max="${max}" step="${step}" value="${DEFAULTS[name]}"></label>`;
add("Try it", "budget", "What live streaming could cost", `<h1>What live streaming could cost</h1><p class="origin"><b class="made">Illustration</b><span>Estimates from public prices read on ${PRICES_CHECKED}. Not a quotation, and not a feature of the extension.</span></p>
<form id="cost-form"><div class="controls">${field("hours", "Hours streamed each month", 500, 5)}${field("viewers", "Average viewers at once", 1000, 5)}${field("kept", "Hours of recordings kept", 500, 5)}${field("megabits", "Video quality, megabits per second", 8, 0.5)}<label>Your own server, dollars a month<input type="number" name="serverPrice" min="0" value="${DEFAULTS.serverPrice}"></label><label>Your traffic price, dollars per GB<input type="number" name="trafficPrice" min="0" step="0.01" value="${DEFAULTS.trafficPrice}"></label></div></form>
<p id="cost-summary" aria-live="polite"></p><div class="table"><table id="cost-table"><thead><tr><th>Option</th><th class="num">Estimate a month</th><th>Made up of</th><th>Not included or uncertain</th></tr></thead><tbody></tbody></table></div>
<h2>What to notice</h2><ul><li>Viewer hours decide the cost. Move “viewers” and compare that with “hours”.</li><li>The two prices for your own server are your assumptions. They start at made-up values.</li><li>Cloudflare and AWS charge here by time, so quality changes nothing for them in this estimate. LiveKit and your own server also depend on traffic.</li><li>Your existing database is not in the table, because it is needed in every case and does not carry video.</li></ul><p>Sources and limits are in <a href="#streaming">the research on live streaming</a>.</p>`);
add("Try it", "computer", "What a computer offers", `<h1>What a computer offers</h1><p class="origin"><b class="made">Example</b><span>Made-up values in the form that <code>revim resources</code> prints.</span></p><p>Revim lists hardware and the names of tools, so that an agent does not suggest buying what is already there. It runs only when asked, starts no program and sends nothing.</p>
<div class="table"><table><thead><tr><th>Item</th><th>Example</th><th>How it is known</th></tr></thead><tbody>${[["Processor", "8 cores, arm64", "Read from the system"], ["Memory", "16 GB", "Read from the system"], ["Free disk space", "120 GB", "Read from the system"], ["Coding agents", "Claude Code, Codex", "A program with that name is on the search path"], ["Local models", "Ollama, with one model", "Name on the search path, and the model folder"], ["Containers", "Docker", "Name on the search path. It may not be running"], ["Subscriptions", "One coding subscription", "Typed in by the person"], ["Budget", "Nothing until launch", "Typed in by the person"], ["Graphics memory", "Unknown", "Revim cannot read it"], ["Usage limits and credits", "Unknown", "Revim does not read accounts"]].map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
<p>With 16 GB of memory, a small local model is possible. A large one is not. That is the kind of conclusion an agent can draw from the list. More in <a href="#resources">Resources and budget</a>.</p>`);
const folder = name => readdirSync(path.join(ROOT, "assets", name)).filter(file => file.endsWith(".svg")).sort();
const label = file => { const text = file.replace(".svg", "").replace(/-/g, " "); return text[0].toUpperCase() + text.slice(1); };
const grid = (name, big = false) => `<div class="icons${big ? " big" : ""}">${folder(name).map(file => `<figure><span class="tile">${big ? `<img src="${svg(`assets/${name}/${file}`)}" alt="">` : read(`assets/${name}/${file}`).replace(/<\?xml[^>]*>|<title>.*?<\/title>/g, "").replace("<svg", `<svg aria-hidden="true"`)}</span><figcaption>${label(file)}</figcaption></figure>`).join("")}</div>`;
add("Try it", "icons", "Icons, mascot and colours", `<h1>Icons, mascot and colours</h1><p>Everything here is an editable vector file in the repository. The mascot is redrawn from reference pictures generated with ChatGPT, as stated by the maintainer. <a href="#licensing--artwork">What that means for the licence</a>.</p>
<h2>Colours</h2><div class="swatches">${[["Orange", "#F97316", "Revim, selection"], ["Green", "#58B957", "Features"], ["Cream", "#FFF1DC", "Light artwork"], ["Charcoal", "#181A1F", "Canvas"], ["Grey", "#A1A1AA", "Quiet symbol"]].map(([name, hex, use]) => `<div><i style="background:${hex}"></i><b>${name}</b><br>${hex}<br>${use}</div>`).join("")}</div>
<h2>Parts of a map</h2>${grid("icons/nodes")}<h2>Controls</h2>${grid("icons/controls")}<h2>Mascot</h2>${grid("mascot", true)}<p>The rules are in the <a href="#design">design book</a>.</p>`);

for (const page of specPages) add("Specification", page.id, page.title.replace(/^Part \d+: /, ""), page.html, page.text, /^part-(\d+)/.exec(page.id)?.[1]);
for (const [group, items] of DOCUMENTS) for (const [id, file] of items) {
  const text = read(file), title = plain(/^# (.*)$/m.exec(text)[1]);
  add(group, id, title, render(file, id, text).html, text);
}

// Links in documents that are not pages are checked too.
for (const file of ["README.md", "CONTRIBUTING.md", "apps/vscode-extension/README.md", "examples/social-app/README.md"]) render(file, "check", readFileSync(path.join(ROOT, file), "utf8"));
const ids = new Set(pages.flatMap(page => [page.id, ...[...page.html.matchAll(/ id="([^"]+)"/g)].map(match => match[1])]));
for (const page of pages) for (const [, target] of page.html.matchAll(/href="#([^"]+)"/g)) if (!ids.has(target)) problems.push(`${page.id}: #${target} leads nowhere`);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }

const css = read("scripts/portal/page.css");
const script = `${read("scripts/streaming-cost.mjs").replace(/^export /gm, "")}\n${read("scripts/portal/page.js")}`.replace(/<\/script/gi, "<\\/script");
read("scripts/illustrations.mjs"); read("scripts/build-master-artifact.mjs");
const wordmark = svg("assets/brand/wordmark-dark.svg");
const fingerprint = createHash("sha256").update([...inputs].map(([file, text]) => `${file}\n${text}`).join("\n")).digest("hex").slice(0, 16);

if (checking) {
  const built = existsSync(path.join(ROOT, OUTPUT)) ? /data-sources="([0-9a-f]+)"/.exec(readFileSync(path.join(ROOT, OUTPUT), "utf8"))?.[1] : "missing";
  if (built !== fingerprint) { console.error(`${OUTPUT} is out of date. Run npm run docs.`); process.exit(1); }
  console.log(`${OUTPUT} is current. ${pages.length} pages, every link checked.`);
} else {
  const out = file => readFileSync(path.join(ROOT, "apps/vscode-extension/out", file), "utf8");
  const viewer = out("viewer.js").replace(/<\/script/gi, "<\\/script");
  const hash = text => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
  const groups = [...new Set(pages.map(page => page.group))];
  const data = { maps, markdown, viewer, viewerCss: out("editor.css"), mascots: Object.fromEntries(["welcome", "repair", "explaining"].map(name => [name, svg(`assets/mascot/${name}.svg`)])) };
  const html = `<!doctype html>
<html lang="en" data-sources="${fingerprint}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src ${hash(script)} ${hash(viewer)}">
<title>Revim</title><link rel="icon" href="${svg("assets/brand/symbol-mono.svg")}"><style>${css}</style><noscript><style>article[hidden] { display: block !important; } .bar, .side input { display: none; }</style></noscript></head>
<body><a class="skip" href="#start">Skip to the first page</a>
<div class="layout"><aside class="side"><a class="mark" href="#start"><img src="${wordmark}" alt="Revim, start page"></a><input id="search" type="search" placeholder="Search everything" aria-label="Search everything">
<nav aria-label="Pages">${groups.map((group, position) => `<details${position < 3 ? " open" : ""}><summary>${group}</summary>${pages.filter(page => page.group === group).map(page => `<a href="#${page.id}">${page.number ? `<span class="n">${page.number}</span>` : ""}<span>${escape(page.title)}</span></a>`).join("")}</details>`).join("")}</nav></aside>
<main class="main"><div class="bar"><button class="btn" id="menu" aria-expanded="true">Menu</button><span class="where"></span><button class="btn long" id="fold" hidden>Close all sections</button><button class="btn" id="copy" hidden>Copy as Markdown</button></div>
<article id="results" hidden></article>
${pages.map((page, position) => `<article data-page="${page.id}" id="${page.id}" hidden>${page.html}<div class="pager">${pages[position - 1] ? `<a href="#${pages[position - 1].id}">Previous: ${escape(pages[position - 1].title)}</a>` : "<span></span>"}${pages[position + 1] ? `<a href="#${pages[position + 1].id}">Next: ${escape(pages[position + 1].title)}</a>` : ""}</div></article>`).join("\n")}
</main></div><div id="status" role="status" style="position:absolute;left:-999px"></div>
<script type="application/json" id="portal-data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script><script>${script}</script></body></html>
`;
  writeFileSync(path.join(ROOT, OUTPUT), html);
  console.log(`Wrote ${OUTPUT}: ${pages.length} pages, ${(html.length / 1e6).toFixed(2)} MB, sources ${fingerprint}.`);
}
