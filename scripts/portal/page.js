const data = JSON.parse(document.getElementById("portal-data").textContent);
const $ = (selector, root = document) => root.querySelector(selector);
const pages = new Map([...document.querySelectorAll("article[data-page]")].map(page => [page.dataset.page, page]));
const order = [...pages.keys()];
const nav = $(".side nav"), search = $("#search"), results = $("#results"), where = $(".where"), root = document.documentElement;
const narrow = matchMedia("(max-width: 860px)");
const say = text => { $("#status").textContent = text; };
let current = "";

function setNav(open) { root.classList.toggle("nav-hidden", !open); $("#menu").setAttribute("aria-expanded", String(open)); }

// Maps are created when their page is opened, so the portal starts quickly.
function loadMaps(page) {
  for (const holder of page.querySelectorAll(".map:empty")) {
    const embed = value => JSON.stringify(value).replace(/</g, "\\u003c");
    const frame = document.createElement("iframe");
    frame.title = `Interactive map: ${holder.dataset.title}`;
    frame.allow = "clipboard-write";
    frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${data.viewerCss}</style></head><body><div id="revim"></div><script type="application/json" id="revim-document">${embed(data.maps[holder.dataset.map])}</script><script type="application/json" id="revim-mascots">${embed(data.mascots)}</script><script>${data.viewer}</script></body></html>`;
    holder.append(frame);
  }
}

function show(id, focus = true) {
  const heading = document.getElementById(id);
  const page = pages.get(id) ?? heading?.closest("article[data-page]") ?? pages.get("start");
  const key = page.dataset.page;
  search.value = ""; results.hidden = true;
  for (const [name, item] of pages) item.hidden = name !== key;
  for (const link of nav.querySelectorAll("a")) { const active = link.hash === `#${key}`; if (active) { link.setAttribute("aria-current", "page"); link.closest("details").open = true; link.scrollIntoView({ block: "nearest" }); } else link.removeAttribute("aria-current"); }
  const title = $("h1", page).textContent;
  where.textContent = title; document.title = `${title} | Revim`;
  $("#copy").hidden = !data.markdown[key]; $("#fold").hidden = !$("details.part", page);
  current = key; loadMaps(page); updateFold();
  if (heading && heading !== page) { const fold = heading.closest("details.part"); if (fold) fold.open = true; heading.scrollIntoView(); } else scrollTo(0, 0);
  if (focus) $("h1", page).focus({ preventScroll: true });
  if (narrow.matches) setNav(false);
}
const route = focus => show(decodeURIComponent(location.hash.slice(1)) || "start", focus);

const folds = () => [...pages.get(current).querySelectorAll("details.part")];
function updateFold() { $("#fold").textContent = folds().some(item => item.open) ? "Close all sections" : "Open all sections"; }
$("#fold").onclick = () => { const open = !folds().some(item => item.open); for (const item of folds()) item.open = open; updateFold(); };
$("#menu").onclick = () => setNav(root.classList.contains("nav-hidden"));

async function copy(text, label) {
  try { await navigator.clipboard.writeText(text); }
  catch { const area = document.createElement("textarea"); area.value = text; document.body.append(area); area.select(); document.execCommand("copy"); area.remove(); }
  say(label);
  const button = $("#copy"), before = button.textContent; button.textContent = "Copied"; setTimeout(() => { button.textContent = before; }, 1500);
}
$("#copy").onclick = () => copy(data.markdown[current], "Copied as Markdown");

// Search looks at every section of every page, including closed ones.
const index = [];
for (const [id, page] of pages) {
  if (id === "state") continue; // Repeats what each part says.
  let entry = { id, title: $("h1", page).textContent, page: "", text: "" };
  index.push(entry);
  const walk = node => {
    for (const child of node.children) {
      if (child.matches(".map, .pager, script, .controls")) continue;
      const heading = child.matches("h2, h3") ? child : child.matches("summary") ? child : null;
      if (heading) { entry = { id: heading.id || id, title: heading.textContent, page: $("h1", page).textContent, text: "" }; index.push(entry); }
      else if (child.matches("details, section, div:not(.table)")) walk(child);
      else if (!child.matches("h1")) entry.text += ` ${[...child.querySelectorAll("li, td, th")].map(item => item.textContent).join(" ") || child.textContent}`;
    }
  };
  walk(page);
}
for (const entry of index) { entry.text = entry.text.replace(/\s+/g, " ").trim(); entry.low = `${entry.title} ${entry.page} ${entry.text}`.toLowerCase(); }
function find() {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) { results.hidden = true; pages.get(current).hidden = false; where.textContent = $("h1", pages.get(current)).textContent; return; }
  const score = entry => words.reduce((sum, word) => sum + (entry.title.toLowerCase().includes(word) ? 10 : 0) + Math.min(5, entry.low.split(word).length - 1), 0);
  const hits = index.filter(entry => words.every(word => entry.low.includes(word))).sort((a, b) => score(b) - score(a));
  for (const page of pages.values()) page.hidden = true;
  results.hidden = false; results.replaceChildren();
  const heading = document.createElement("h1"); heading.textContent = hits.length ? `${hits.length} section${hits.length === 1 ? "" : "s"} with “${search.value.trim()}”` : `Nothing found for “${search.value.trim()}”`;
  results.append(heading); where.textContent = "Search"; say(heading.textContent);
  if (!hits.length) { const tip = document.createElement("p"); tip.textContent = "Try one shorter word. All words must appear in the same section."; results.append(tip); }
  const box = document.createElement("div"); box.className = "results"; results.append(box);
  for (const hit of hits.slice(0, 60)) {
    const link = document.createElement("a"), title = document.createElement("strong"), text = document.createElement("span");
    link.href = `#${hit.id}`; title.textContent = hit.page ? `${hit.title}, in ${hit.page}` : hit.title;
    const at = Math.max(0, hit.text.toLowerCase().indexOf(words[0]) - 60), piece = hit.text.slice(at, at + 200);
    const pattern = new RegExp(`(${words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
    piece.split(pattern).forEach((part, position) => { if (position % 2) { const mark = document.createElement("mark"); mark.textContent = part; text.append(mark); } else text.append(part); });
    link.append(title, text); link.onclick = () => { if (location.hash === link.hash) route(true); }; box.append(link);
  }
  if (hits.length > 60) { const more = document.createElement("p"); more.className = "note"; more.textContent = "Showing the best 60. Add a word to narrow the search."; results.append(more); }
}
search.oninput = find;
search.onkeydown = event => { if (event.key === "Escape") { search.value = ""; find(); } if (event.key === "Enter") $(".results a", results)?.click(); };
addEventListener("keydown", event => { if (event.key === "/" && !event.target.closest("input, textarea, select")) { event.preventDefault(); setNav(true); search.focus(); } });

// On a narrow screen the menu covers the page, so Escape or a tap beside it closes it.
$(".main").addEventListener("click", event => { if (narrow.matches && !event.target.closest("#menu")) setNav(false); });
addEventListener("keydown", event => { if (event.key === "Escape" && narrow.matches && !search.value) { setNav(false); $("#menu").focus(); } });

// The state overview can be narrowed to one state.
for (const button of document.querySelectorAll("[data-state-filter]")) button.onclick = () => {
  for (const other of document.querySelectorAll("[data-state-filter]")) other.setAttribute("aria-pressed", String(other === button));
  let shown = 0;
  for (const row of document.querySelectorAll("#state-table tbody tr")) { row.hidden = Boolean(button.dataset.stateFilter) && row.dataset.state !== button.dataset.stateFilter; if (!row.hidden) shown += 1; }
  say(`${shown} statements shown`);
};

// The cost illustration.
const form = $("#cost-form");
if (form) {
  const money = amount => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: amount < 100 ? 2 : 0 }).format(amount);
  const number = value => new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
  const calculate = () => {
    const input = Object.fromEntries([...form.elements].filter(item => item.name).map(item => [item.name, Math.max(0, Number(item.value) || 0)]));
    for (const output of form.querySelectorAll("output")) output.textContent = number(input[output.dataset.of]);
    const { viewerHours, deliveredGb, options } = streamingCost(input);
    $("#cost-summary").textContent = `${number(viewerHours)} viewer hours and about ${number(deliveredGb)} GB delivered in a month.`;
    $("#cost-table tbody").replaceChildren(...options.map(option => {
      const row = document.createElement("tr");
      const cell = (text, name) => { const item = document.createElement("td"); item.textContent = text; if (name) item.className = name; return item; };
      row.append(cell(option.name), cell(money(option.total), "num"), cell(option.parts.filter(([, amount]) => amount > 0).map(([label, amount]) => `${label}: ${money(amount)}`).join(". ") || "Within the free plan"), cell(option.missing));
      return row;
    }));
  };
  form.oninput = calculate; form.onsubmit = event => event.preventDefault(); calculate();
}

for (const heading of document.querySelectorAll("article h1")) heading.tabIndex = -1;
addEventListener("hashchange", () => route(true));
setNav(!narrow.matches);
route(false);
