import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, mergeGeneratedDocument } from "../out/index.js";
import { namesIn, notebookCells, notebookCode } from "../out/notebook.js";
import { compareMaps, explainNode, findContradictions, follow, GraphIndex, outlineMap, requirementBasis } from "@revim/core";
import { validateRevim } from "@revim/format";

const lines = text => text.split("\n").map((line, at, all) => at < all.length - 1 ? `${line}\n` : line);
const code = (text, id) => ({ cell_type: "code", execution_count: 1, ...(id ? { id } : {}), metadata: {}, outputs: [{ output_type: "stream", text: ["leaked = output\n"] }], source: lines(text) });
const note = text => ({ cell_type: "markdown", metadata: {}, source: lines(text) });
const book = (cells, space = 1, language = "python") => JSON.stringify({ cells, metadata: { kernelspec: { language } }, nbformat: 4, nbformat_minor: 5 }, null, space);
const names = map => [...map.keys()].sort();
const read = text => { const found = namesIn(text); return [names(found.defines), names(found.uses)]; };
const analyze = (cells, more = []) => analyzeSources("x", [{ path: "nb/a.ipynb", content: typeof cells === "string" ? cells : book(cells) }, ...more]);
const links = map => map.relationships.filter(edge => edge.id.startsWith("cell-")).map(edge => `${edge.source.split("#")[1]} ${edge.kind} ${edge.target.replace(/^.*#/, "")}`).sort();
const cellsOf = map => map.nodes.filter(node => node.kind === "notebook:cell");

const SALES = [
  note("# Sales\nWhat the shop sold in each month."), code("%matplotlib inline\nimport pandas as pd\nfrom lib.clean import clean", "load"),
  code("API_KEY = 'sk-very-secret'\nraw = pd.read_csv('orders.csv')", "raw"), code("# Remove test orders\ndf = clean(raw)", "clean"),
  code("df['tax'] = df.price * RATE", "tax"), code("print(f\"{df.tax.sum():.2f}\")", "show"), code("RATE = 1.2", "rate")
];
const LIB = [{ path: "lib/clean.py", content: "def clean(x):\n    return x\n" }, { path: "lib/other.py", content: "x = 1\n" }];

test("Python names: what a piece of code creates and needs", () => {
  assert.deepEqual(read("a, (b, *c) = d\nx: int = y\nz += 1\nq = w = e"), [["a", "b", "c", "q", "w", "x", "z"], ["d", "e", "int", "y", "z"]]);
  assert.deepEqual(read("import a.b\nimport c.d as e\nfrom f import (g,\n  h as i)"), [["a", "e", "g", "i"], []]);
  assert.deepEqual(read("def f(a, *b, c=d, **e) -> g:\n    h = a\n    return h + i + f(c=j)\nclass K(L):\n    m = 1\n    def n(self):\n        return m"), [["K", "f"], ["L", "d", "g", "i", "j", "m"]]);
  assert.deepEqual(read("[x for x in y if x.z]\nsorted(a, key=lambda b: b.c)\nwith open(p) as f, g() as h: k = f\nfor i, j in enumerate(l): pass"), [["f", "h", "i", "j", "k"], ["a", "enumerate", "g", "l", "open", "p", "sorted", "y"]]);
  assert.deepEqual(read("while part := take(): use(part)\ntry:\n    go()\nexcept Bad as e:\n    print(e)"), [["part"], ["Bad", "go", "print", "take", "use"]]);
  assert.deepEqual(read("def f():\n    global g\n    g = 1\nif a:\n    b = 1\nelse: c = 2"), [["b", "c", "f", "g"], ["a"]]);
  // Setting part of a value changes it and does not create it.
  const changed = namesIn("df['a'] = 1\ns.b = 2"); assert.deepEqual([names(changed.changes), names(changed.defines)], [["df", "s"], []]);
});

test("Python names: text is not code, except inside an f-string", () => {
  assert.deepEqual(read("a = 'b' # c\nd = r'e' + b'f'\ng = '''\nh = i\n'''"), [["a", "d", "g"], []]);
  assert.deepEqual(read("x = f\"{a:.2f} {{b}} {c['d']!r} {e[:-1]:{f}}\" + g"), [["x"], ["a", "c", "e", "f", "g"]]);
  assert.deepEqual(read("x = f'{a('b', c)}'\ny = d"), [["x", "y"], ["a", "c", "d"]]);
  assert.deepEqual(read("x = f'{a('\ny = d"), [["x", "y"], ["d"]]);
});

test("cells become parts of their notebook, linked by the names they share", () => {
  const map = analyze(SALES, LIB), cells = cellsOf(map);
  assert.deepEqual(cells.map(cell => cell.title), ["1. Sales", "2. API_KEY, raw", "3. Remove test orders", "4. Changes df", "5. Uses df", "6. RATE"]);
  assert.ok(cells.every(cell => cell.parentId === "file:nb/a.ipynb"));
  assert.deepEqual(links(map), ["clean uses file:lib/clean.py", "clean uses raw", "load imports external:py:pandas", "load imports file:lib/clean.py", "raw uses external:py:pandas", "show uses tax", "tax uses clean", "tax uses rate"]);
  const content = book(SALES).split("\n"), evidence = new Map(map.evidence.map(item => [item.id, item]));
  assert.match(content[cells[2].sources[0].line - 1], /Remove test orders/);
  for (const edge of map.relationships.filter(item => item.id.startsWith("cell-use:"))) {
    assert.equal(edge.certainty, "inferred");
    for (const ref of edge.evidenceRefs) { const { summary, source } = evidence.get(ref); assert.ok(content[source.line - 1].includes(/uses (\w+)/.exec(summary)[1]), summary); }
  }
  assert.ok(cells[3].claims.some(claim => /^Needs RATE, which only a later cell defines\./.test(claim.text)));
  assert.equal(cells.filter(cell => cell.claims?.some(claim => /later cell/.test(claim.text))).length, 1);
  assert.deepEqual(validateRevim(map), { valid: true, errors: [] });
  assert.equal(cells[2].claims.find(claim => claim.plane === "documented").text, "Remove test orders");
  assert.match(explainNode(map, cells[2].id, "explain").steps[0].text, /^3\. Remove test orders\. Defines df\./);
  // Neither values nor outputs get onto the map.
  assert.ok(!/sk-very-secret|leaked|orders\.csv/.test(JSON.stringify(map)));
});

test("a function needs a name only when it is called, and unread code may create names", () => {
  const late = cells => cellsOf(analyze(cells)).flatMap(cell => cell.claims ?? []).filter(claim => /later cell/.test(claim.text)).length;
  assert.equal(late([code("print(a)"), code("a = 1")]), 1);
  assert.equal(late([code("def f():\n    return a"), code("a = 1")]), 0);
  assert.equal(late([code("from numpy import *"), code("print(a)"), code("a = 1")]), 0);
  assert.equal(late([code("%run setup.py"), code("print(a)"), code("a = 1")]), 0);
  assert.equal(late([code("%%bash\nls"), code("print(a)"), code("a = 1")]), 1);
  assert.equal(late([code("print(sum(x for x in []))"), code("sum = 1")]), 0);
});

test("outside the notebook, answers count it as one file", () => {
  const map = analyze(SALES, LIB), index = new GraphIndex(map), id = "file:lib/clean.py", cell = "cell:nb/a.ipynb#clean";
  assert.deepEqual([...follow(index, id, "in").keys()], ["file:nb/a.ipynb"]);
  const impact = explainNode(map, id, "impact").steps[0];
  assert.match(impact.text, /can break 1 file\b/);
  assert.deepEqual(impact.work.find(part => /^Cells of a\.ipynb/.test(part.title)).items.map(item => item.text).sort(), ["1. Sales", "3. Remove test orders"]);
  assert.deepEqual([...follow(index, cell, "in").keys()], ["cell:nb/a.ipynb#tax", "cell:nb/a.ipynb#show"]);
  assert.match(explainNode(map, cell, "impact").steps[0].text, /can break 2 cells\. 1 uses it directly/);
  assert.match(explainNode(map, "cell:nb/a.ipynb#show", "impact").steps[0].text, /^No other cell of this notebook uses/);
  for (const node of map.nodes.filter(item => item.kind !== "external")) for (const question of ["explain", "how", "impact", "why"]) {
    const { steps } = explainNode(map, node.id, question);
    assert.deepEqual(findContradictions(map, steps), [], `${node.id} ${question}`);
  }
  const outline = outlineMap(map);
  assert.match(outline, /- nb\/a\.ipynb/); assert.match(outline, /3\. Remove test orders[^\n]*\n\s+uses\?: (?:lib\/clean\.py, 2\. API_KEY, raw|2\. API_KEY, raw, lib\/clean\.py)/);
});

test("a changed cell is a change to its notebook, once", () => {
  const before = analyze(SALES, LIB), after = analyze(SALES.map(cell => cell.id === "rate" ? code("RATE = 1.3", "rate") : cell), LIB);
  const changes = compareMaps(before, after);
  assert.deepEqual(changes.areas.flatMap(area => area.parts.map(part => part.nodeId)), ["file:nb/a.ipynb"]);
  const basis = (map, id) => requirementBasis(new GraphIndex(map), [id]);
  assert.notEqual(basis(before, "file:nb/a.ipynb"), basis(after, "file:nb/a.ipynb"));
  assert.notEqual(basis(before, "cell:nb/a.ipynb#rate"), basis(after, "cell:nb/a.ipynb#rate"));
  assert.equal(basis(before, "cell:nb/a.ipynb#raw"), basis(after, "cell:nb/a.ipynb#raw"));
  // A confirmation from before cells were shown must keep holding.
  const plain = { ...before, nodes: before.nodes.filter(node => node.kind !== "notebook:cell"), relationships: before.relationships.filter(edge => !edge.id.startsWith("cell-")) };
  assert.equal(basis(plain, "file:nb/a.ipynb"), basis(before, "file:nb/a.ipynb"));
});

test("a cell keeps its place and name when others are added, and when the notebook moves", () => {
  const first = analyze(SALES, LIB), cell = first.nodes.find(node => node.id === "cell:nb/a.ipynb#clean");
  cell.position = { x: 900, y: 700 }; cell.presentation = { title: "Cleaning" };
  const same = mergeGeneratedDocument(analyze([code("first = 1", "first"), ...SALES], LIB), first).nodes.find(node => node.id === cell.id);
  assert.deepEqual([same.position, same.presentation, same.title], [{ x: 900, y: 700 }, { title: "Cleaning" }, "4. Remove test orders"]);
  const moved = mergeGeneratedDocument(analyzeSources("x", [{ path: "nb/b.ipynb", content: book(SALES) }, ...LIB]), first), there = moved.nodes.find(node => node.id === "cell:nb/b.ipynb#clean");
  assert.deepEqual([there.position, there.presentation, there.parentId], [{ x: 900, y: 700 }, { title: "Cleaning" }, "file:nb/b.ipynb"]);
  const gone = mergeGeneratedDocument(analyze(SALES.slice(0, 3), LIB), first);
  assert.equal(cellsOf(gone).length, 2);
  assert.ok(gone.relationships.every(edge => gone.nodes.some(node => node.id === edge.source) && gone.nodes.some(node => node.id === edge.target)));
});

test("unusual notebooks", () => {
  // Without ids the code stands for the cell, and equal cells stay apart.
  const old = cellsOf(analyze([code("a = 1"), code("a = 1"), code("b = a")]));
  assert.equal(new Set(old.map(cell => cell.id)).size, 3);
  // Saved on one line there is nothing to point at, but the links are the same.
  const flat = analyze(book(SALES, 0), LIB);
  assert.deepEqual(links(flat), links(analyze(SALES, LIB))); assert.ok(cellsOf(flat).every(cell => cell.sources[0].line === undefined));
  assert.equal(cellsOf(analyze(book([code("x <- 1")], 1, "R"))).length, 0);
  assert.equal(cellsOf(analyze([code(""), note("only text")])).length, 0);
  assert.match(cellsOf(analyze([code("%%bash\nls")]))[0].summary, /does not read/);
  const many = analyze(Array.from({ length: 251 }, (_, at) => code(`a${at} = 1`)));
  assert.equal(cellsOf(many).length, 0); assert.match(JSON.stringify(many.nodes), /Its 251 cells are not shown/);
  for (const text of ["", "{", "[]", "null", '{"cells":[null,3,{"cell_type":"code"},{"cell_type":"code","source":[1,null]}]}']) assert.deepEqual([notebookCells(text), notebookCode(text)], [[], ""]);
  // While a notebook is broken, such as during a merge, the last complete reading stays.
  const cache = new Map(), problems = [], run = content => analyzeSources("x", [{ path: "a.ipynb", content }], [], { cache, problems });
  run(book(SALES)); assert.equal(cellsOf(run(`<<<<<<< HEAD\n${book(SALES)}`)).length, 6); assert.equal(problems[0].usedEarlierVersion, true);
});

test("a notebook with a long text at its start is read quickly", () => {
  const start = Date.now();
  const map = analyze([note(Array.from({ length: 3000 }, (_, at) => `Line ${at}`).join("\n")), code("import json\nx = 1")]);
  assert.equal(cellsOf(map).length, 1);
  assert.equal(analyzeSources("x", [{ path: "a.py", content: `${"\n".repeat(5000)}# a\n${" \n".repeat(5000)}"""Reads the orders of a shop."""\n` }]).nodes.find(node => node.id === "file:a.py").summary, "Reads the orders of a shop.");
  assert.ok(Date.now() - start < 3000);
});
