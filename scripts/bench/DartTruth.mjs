// What uses what in Dart, according to Dart's own analysis server. Usage: DART_SDK=<sdk folder> node DartTruth.mjs <source folder> < list-of-files
// Prints "read <file>" and "<file>#<Top> <part> <file>#<Top> <part>". It reads the code and resolves names; nothing of the project is run, and nothing is downloaded.
import fs from "node:fs"; import path from "node:path"; import { spawn } from "node:child_process";
const sdk = process.env.DART_SDK, root = fs.realpathSync(process.argv[2]), names = fs.readFileSync(0, "utf8").split("\n").filter(Boolean);
if (!sdk) throw new Error("Set DART_SDK to a Dart SDK folder. In Flutter it is bin/cache/dart-sdk.");
const server = spawn(path.join(sdk, "bin", process.platform === "win32" ? "dart.exe" : "dart"), [path.join(sdk, "bin/snapshots/analysis_server.dart.snapshot"), "--suppress-analytics"], { stdio: ["pipe", "pipe", "ignore"] });
const waiting = new Map(), outlines = new Map(); let sequence = 0, rest = "";
server.stdout.setEncoding("utf8").on("data", data => {
  const lines = (rest + data).split("\n"); rest = lines.pop();
  for (const line of lines) { let message; try { message = JSON.parse(line); } catch { continue; } if (message.event === "analysis.outline") outlines.set(message.params.file, message.params.outline); const one = waiting.get(message.id); if (one) { waiting.delete(message.id); if (message.error) one.no(new Error(JSON.stringify(message.error).slice(0, 300))); else one.yes(message.result); } }
});
server.on("exit", code => { for (const { no } of waiting.values()) no(new Error(`The analysis server stopped (${code}).`)); });
const ask = (method, params) => new Promise((yes, no) => { const id = String(sequence += 1); waiting.set(id, { yes, no }); server.stdin.write(`${JSON.stringify({ id, method, params })}\n`); });
const full = names.map(name => path.join(root, name));
await ask("analysis.setAnalysisRoots", { included: [root], excluded: [] });
await ask("analysis.setSubscriptions", { subscriptions: { OUTLINE: full } });
const text = new Map(full.map(file => [file, fs.readFileSync(file, "utf8")])), found = new Map(); let errors = 0;
for (let at = 0; at < full.length; at += 16) await Promise.all(full.slice(at, at + 16).map(async file => { errors += (await ask("analysis.getErrors", { file })).errors.filter(item => item.severity === "ERROR").length; found.set(file, await ask("analysis.getNavigation", { file, offset: 0, length: text.get(file).length })); }));
for (let turn = 0; turn < 200 && full.some(file => !outlines.has(file)); turn += 1) await new Promise(done => { setTimeout(done, 50); });
/** Every definition with its place. Parts of a class are "Class part". */
const parts = new Map(), TYPES = new Set(["CLASS", "MIXIN", "ENUM", "EXTENSION", "EXTENSION_TYPE", "CLASS_TYPE_ALIAS"]);
for (const file of full) {
  const list = [], outline = outlines.get(file); if (!outline) throw new Error(`No outline for ${file}`);
  for (const one of outline.children ?? []) {
    const { kind } = one.element, source = text.get(file); let top = one.element.name;
    if (kind === "EXTENSION" && /^extension\s*(?:<|on\b(?!\s+on\b))/.test(source.slice(one.codeOffset))) top = `extension on ${/\bon\s+([^{]*)\{/.exec(source.slice(one.codeOffset))[1].replace(/\s+/g, "")}`;
    list.push({ top, part: "", from: one.offset, to: one.offset + one.length });
    if (TYPES.has(kind)) for (const { element, offset, length } of one.children ?? []) { let part = element.name; if (element.kind === "CONSTRUCTOR") part = part.includes(".") ? part.split(".").at(-1) : "constructor"; if (part === "new") part = "constructor"; if (part === "unary-") part = "-"; list.push({ top, part, from: offset, to: offset + length }); }
  }
  parts.set(file, list);
}
const around = (file, offset) => parts.get(file)?.filter(({ from, to }) => offset >= from && offset < to).sort((a, b) => a.to - a.from - b.to + b.from)[0];
const uses = new Set(), shown = (file, { top, part }) => `${path.relative(root, file).replaceAll("\\", "/")}#${top}\t${part}`;
for (const file of full) {
  const { regions, targets, files } = found.get(file), source = text.get(file); console.log(`read\t${path.relative(root, file).replaceAll("\\", "/")}`);
  if (!regions.length && /^(?:import|export|part)\b/m.test(source)) throw new Error(`The server says nothing about ${file}`);
  for (const { offset, targets: list } of regions) {
    if (/^\s*(?:\/\/\/|\/?\*)/.test(source.slice(source.lastIndexOf("\n", offset - 1) + 1, offset))) continue;
    // The server leads from `var` to the type it stands for. Nobody wrote that type there.
    if (/^(?:var|final)\b/.test(source.slice(offset, offset + 6))) continue;
    const from = around(file, offset); if (!from) continue;
    // The name of a constructor starts with its class. That is not a use of it.
    const own = from.part && source.startsWith(from.part === "constructor" ? from.top : `${from.top}.${from.part}`, offset);
    for (const index of list) { const target = targets[index]; if (["PARAMETER", "LOCAL_VARIABLE", "TYPE_PARAMETER", "LIBRARY", "PREFIX", "LABEL"].includes(target.kind)) continue; const to = around(files[target.fileIndex], target.offset); if (to && !(own && !to.part && to.top === from.top)) uses.add(`${shown(file, from)}\t${shown(files[target.fileIndex], to)}`); }
  }
}
for (const use of [...uses].sort()) console.log(use);
console.error(`${uses.size} uses; ${errors} errors that the server reports`);
server.kill();
