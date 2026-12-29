// What uses what in Rust, according to rust-analyzer. Usage: RUST_ANALYZER=<program> [RUST_SRC=<library folder of the Rust sources>] node RustTruth.mjs <cargo project> < list-of-files
// Prints "read <file>", "def <file>#<Top> <part>" for what it knows, "off <file>#<Top> <part>" for what is not part of this build, "half <file>#<Top> <part>" where only some of it is, "head <file>#<Top>" where only an `impl` of it stands, "blind <file>#<Top> <part> <name>" for a name it cannot follow, and "<file>#<Top> <part> <file>#<Top> <part>" for a use.
// Build scripts and procedural macros stay off and cargo stays offline, so nothing of the project is run and nothing is downloaded.
import fs from "node:fs"; import path from "node:path"; import { spawn, spawnSync } from "node:child_process"; import { fileURLToPath, pathToFileURL } from "node:url";
const root = fs.realpathSync(process.argv[2]), names = fs.readFileSync(0, "utf8").split("\n").filter(Boolean); if (!process.env.RUST_ANALYZER) throw new Error("Set RUST_ANALYZER to the rust-analyzer program.");
// Without a complete plan rust-analyzer quietly drops every feature, and the answers are about another program.
const plan = spawnSync("cargo", ["metadata", "--offline", "--all-features", "--format-version", "1"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }); if (plan.status !== 0) throw new Error(`cargo cannot plan ${root}. Run "cargo fetch" there first.\n${plan.stderr?.trim().slice(0, 600)}`);
const server = spawn(process.env.RUST_ANALYZER, [], { cwd: root, stdio: ["pipe", "pipe", "ignore"], env: { ...process.env, CARGO_NET_OFFLINE: "true" } });
const options = {
  cargo: { buildScripts: { enable: false }, features: "all", noDeps: false, extraArgs: ["--offline"], cfgs: ["debug_assertions"], ...(process.env.RUST_SRC ? { sysrootSrc: path.resolve(process.env.RUST_SRC) } : {}) }, cfg: { setTest: true },
  procMacro: { enable: false }, checkOnSave: false, cachePriming: { enable: false }, diagnostics: { enable: true }, files: { watcher: "client" }, workspace: { discoverConfig: null }, numThreads: 4, linkedProjects: [path.join(root, "Cargo.toml")]
};
const waiting = new Map(); let sequence = 0, rest = Buffer.alloc(0), quiet, trouble = ""; const ready = new Promise(done => { quiet = done; });
const send = message => { const text = JSON.stringify({ jsonrpc: "2.0", ...message }); server.stdin.write(`Content-Length: ${Buffer.byteLength(text)}\r\n\r\n${text}`); };
const ask = (method, params) => new Promise((yes, no) => { sequence += 1; waiting.set(sequence, { yes, no, again: 3, method, params }); send({ id: sequence, method, params }); });
server.stdout.on("data", data => {
  rest = Buffer.concat([rest, data]);
  for (;;) {
    const head = rest.indexOf("\r\n\r\n"); if (head < 0) return; const size = Number(/Content-Length: (\d+)/i.exec(rest.subarray(0, head).toString())?.[1]); if (rest.length < head + 4 + size) return;
    const message = JSON.parse(rest.subarray(head + 4, head + 4 + size).toString("utf8")); rest = rest.subarray(head + 4 + size);
    if (message.method === "experimental/serverStatus") { if (message.params.health === "error") trouble = message.params.message; if (message.params.quiescent) quiet(); continue; }
    if (message.method && message.id !== undefined) { send({ id: message.id, result: message.method === "workspace/configuration" ? message.params.items.map(() => options) : null }); continue; }
    const one = waiting.get(message.id); if (!one) continue; waiting.delete(message.id);
    if (message.error && one.again > 0 && [-32801, -32800, -32802].includes(message.error.code)) { sequence += 1; waiting.set(sequence, { ...one, again: one.again - 1 }); send({ id: sequence, method: one.method, params: one.params }); }
    else if (message.error) one.no(new Error(`${one.method}: ${JSON.stringify(message.error).slice(0, 300)}`)); else one.yes(message.result);
  }
});
server.on("exit", code => { for (const { no } of waiting.values()) no(new Error(`rust-analyzer stopped (${code}).`)); });
const uri = file => pathToFileURL(path.join(root, file)).href, fileOf = link => { const file = path.relative(root, fileURLToPath(link)); return file.startsWith("..") ? undefined : file.split(path.sep).join("/"); };
await ask("initialize", { processId: process.pid, rootUri: pathToFileURL(root).href, workspaceFolders: [{ uri: pathToFileURL(root).href, name: "x" }], initializationOptions: options, capabilities: { experimental: { serverStatusNotification: true }, textDocument: { documentSymbol: { hierarchicalDocumentSymbolSupport: true }, definition: { linkSupport: true }, diagnostic: {} }, workspace: { configuration: true } } });
send({ method: "initialized", params: {} }); await ready; if (trouble) process.stderr.write(`${trouble}\n`);

/** The name a type has on the map: \`impl<T> Read for &mut a::Vec<T>\` belongs to \`Vec\`. */
const typeOf = text => {
  let t = text.replace(/^impl\s*/, ""); const skip = from => { let depth = 0; for (let i = from; i < t.length; i += 1) { if (t[i] === "<") depth += 1; else if (t[i] === ">" && t[i - 1] !== "-") { depth -= 1; if (!depth) return i + 1; } } return t.length; };
  if (t.startsWith("<")) t = t.slice(skip(0)).trim();
  for (let i = 0, depth = 0; i < t.length; i += 1) { if ("<([".includes(t[i])) depth += 1; else if (")]".includes(t[i]) || t[i] === ">" && t[i - 1] !== "-") depth -= 1; else if (!depth && t.startsWith(" for ", i) && !t.startsWith(" for <", i) && !t.startsWith(" for<", i)) { t = t.slice(i + 5).trim(); break; } }
  t = t.replace(/^(?:&|\*const\b|\*mut\b|mut\b|const\b|dyn\b|'\w+|::|\s)+/, ""); const named = /^(?:r#)?[\p{ID_Start}_][\p{ID_Continue}]*(?:\s*::\s*(?:r#)?[\p{ID_Start}_][\p{ID_Continue}]*)*/u.exec(t);
  return named ? named[0].split("::").at(-1).trim().replace(/^r#/, "") : t.replace(/'\w+/g, "").replace(/[\s.]/g, "") || "?";
};
const files = new Map(), clean = name => name.replace(/^r#/, "");
/** Every definition with its place: the smallest one around a place is the one that uses or is used. */
const defs = (list, into, up) => {
  for (const one of list ?? []) {
    const put = (top, part) => into.push({ top, part, range: one.range, name: one.selectionRange });
    if (one.kind === 2) { defs(one.children, into, up); continue; }
    if (one.kind === 19) { const top = typeOf(one.name); into.push({ top, part: "", range: one.range }); defs(one.children, into, top); continue; }
    if (up !== undefined) { put(up, clean(one.name)); continue; }
    if ([12, 14, 26, 23, 10, 11, 6, 13].includes(one.kind)) { put(clean(one.name), ""); if (one.kind === 23 || one.kind === 10 || one.kind === 11) defs(one.children?.filter(item => item.kind === 8 || item.kind === 22 || one.kind === 11), into, clean(one.name)); }
  }
};
const before = (a, b) => a.line - b.line || a.character - b.character, holds = (range, at) => before(range.start, at) <= 0 && before(at, range.end) < 0, same = (a, b) => a && b && !before(a.start, b.start) && !before(a.end, b.end);
const around = (file, at) => { let best; for (const one of files.get(file)?.defs ?? []) if (holds(one.range, at) && (!best || before(best.range.start, one.range.start) <= 0 && before(one.range.end, best.range.end) <= 0)) best = one; return best; };
const many = async (list, run, width) => { let at = 0; await Promise.all(Array.from({ length: width }, async () => { while (at < list.length) await run(list[at++]); })); };
await many(names, async name => {
  const text = fs.readFileSync(path.join(root, name), "utf8"); send({ method: "textDocument/didOpen", params: { textDocument: { uri: uri(name), languageId: "rust", version: 1, text } } });
  const list = []; defs(await ask("textDocument/documentSymbol", { textDocument: { uri: uri(name) } }), list);
  const found = await ask("textDocument/diagnostic", { textDocument: { uri: uri(name) } }).catch(() => ({ items: [] })); files.set(name, { text, defs: list, off: (found?.items ?? []).filter(item => /^inactive.code$/.test(item.code)).map(item => item.range), alone: (found?.items ?? []).some(item => /^unlinked.file$/.test(item.code)) });
}, 4);
const out = new Set(); let asked = 0;
const label = (file, one) => `${file}#${one.top}\t${one.part}`;
for (const [name, file] of files) { if (file.alone) continue; out.add(`read\t${name}`); for (const one of file.defs) out.add(`${one.name ? "def" : "head"}\t${label(name, one)}`); 
  // A part that is written for two systems counts as one. What only stands there for another one is off; where some of it is, the judge cannot say all that it uses.
  const idle = one => file.off.some(range => holds(range, one.range.start)), live = new Set(file.defs.filter(one => !idle(one)).map(one => label(name, one)));
  for (const one of file.defs) if (idle(one)) out.add(`${live.has(label(name, one)) ? "half" : "off"}\t${label(name, one)}`); else if (file.off.some(range => holds(one.range, range.start)) && !file.defs.some(more => more !== one && holds(one.range, more.range.start) && file.off.some(range => holds(more.range, range.start) || holds(range, more.range.start)))) out.add(`half\t${label(name, one)}`);
}
const PIECE = /\/\/[^\n]*|\/\*|(?:[bc]?r(#*)|[bc]?)"|b?'(?:\\(?:x[\da-fA-F]{2}|u\{[\da-fA-F_]+\}|[^])|[^\\'])'|'[\p{ID_Start}_][\p{ID_Continue}]*|(?:r#)?[\p{ID_Start}_][\p{ID_Continue}]*|\d[\p{ID_Continue}]*|==|!=|->|=>|[-+*/%^!<>|&[]=?/gu;
const WORDS = new Set("as break const continue else enum extern false fn for if impl in let loop match mod move mut pub ref return self static struct super trait true type unsafe use where while async await dyn crate".split(" "));
for (const [name, { text, defs: own, off, alone }] of files) {
  if (alone) continue; const places = [], starts = [0]; for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  let line = 0; PIECE.lastIndex = 0;
  for (let found; (found = PIECE.exec(text));) {
    const piece = found[0];
    if (piece === "/*") { let depth = 1; const mark = /\/\*|\*\//g; mark.lastIndex = PIECE.lastIndex; while (depth) { const next = mark.exec(text); if (!next) break; depth += next[0] === "/*" ? 1 : -1; PIECE.lastIndex = mark.lastIndex; } continue; }
    if (piece.startsWith("//")) continue;
    if (piece.endsWith('"') && !piece.startsWith("'") && !piece.startsWith("b'")) { if (found[1] !== undefined) { const end = text.indexOf(`"${found[1]}`, PIECE.lastIndex); PIECE.lastIndex = end < 0 ? text.length : end + 1 + found[1].length; } else for (let i = PIECE.lastIndex; i < text.length; i += 1) { if (text[i] === "\\") i += 1; else if (text[i] === '"') { PIECE.lastIndex = i + 1; break; } } continue; }
    if (piece[0] === "/" && piece[1] === "/" || piece.includes("'") || /^\d/.test(piece) && text[found.index - 1] !== "." || piece === "->" || piece === "=>" || WORDS.has(piece)) continue;
    while (starts[line + 1] <= found.index) line += 1; const at = { line, character: found.index - starts[line] };
    if (off.some(range => holds(range, at)) || own.some(one => one.name && holds(one.name, at))) continue; places.push({ at, piece });
  }
  await many(places, async ({ at, piece }) => {
    const from = around(name, at); if (!from) return; asked += 1;
    const links = await ask("textDocument/definition", { textDocument: { uri: uri(name) }, position: at }) ?? []; if (!links.length && /^[\p{ID_Start}_]/u.test(piece)) out.add(`blind\t${label(name, from)}\t${clean(piece)}`);
    for (const link of links) {
      const file = fileOf(link.targetUri), place = link.targetSelectionRange.start, entry = file && files.get(file); if (!entry) continue; const to = around(file, place); if (!to) continue;
      // Only what has a name of its own on the map: a local variable or a parameter is not a use of the function around it.
      if (to.name && !same(to.name, link.targetSelectionRange) && !(/^\d+$/.test(piece) && !to.part)) continue; if (!to.name) continue;
      if (to !== from) out.add(`${label(name, from)}\t${label(file, to)}`);
    }
  }, 48);
}
process.stdout.write(`${[...out].join("\n")}\n`); process.stderr.write(`${asked} names asked, ${out.size} lines\n`); server.kill();
