// RB-12: does the review name a fault that was put into real code? Usage: node scripts/bench/review.mjs <folder with projects> [faults of each kind]
// The faults are plain text edits. Nothing in the projects is run or written.
import fs from "node:fs";
import path from "node:path";
import { sourceChanges } from "../../packages/analyzer/out/index.js";
import { GraphIndex, reviewChanges } from "../../packages/core/out/index.js";

const [root, most = "100"] = process.argv.slice(2);
if (!root) throw new Error("Give a folder that holds the projects");
const ASIDE = /^(?:\.git|node_modules|vendor|dist|tests?|__tests__|testdata|examples?|benchmarks?|docs?|fixtures)$/, files = [];
const walk = folder => { for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
  const place = path.join(folder, entry.name);
  if (entry.isDirectory()) { if (!ASIDE.test(entry.name)) walk(place); }
  else if (entry.isFile() && /\.(?:ts|js|py|go|rs|java)$/.test(entry.name) && !/[._-](?:test|spec)\.|_test\.go|\.min\.|\.d\.ts/.test(entry.name) && fs.statSync(place).size < 150_000) files.push({ path: path.relative(root, place), content: fs.readFileSync(place, "utf8") });
} };
walk(root);
let seed = 7;
const random = below => (seed = (seed * 1103515245 + 12345) % 2147483648) % below, pick = list => list[random(list.length)];
const indent = line => line.match(/^\s*/)[0], python = file => /\.py$/.test(file.path);
const places = (lines, test) => lines.flatMap((line, at) => test(line, at) ? [at] : []);

const FAULTS = {
  "A check with its refusal removed": { rule: "guard-removed", make(file, lines) {
    const found = places(lines, (line, at) => /^\s+if\b/.test(line) && /^\s*(?:throw|raise)\b/.test(lines[at + 1] ?? "") && lines[at + 2] !== undefined && (python(file) ? /:\s*$/.test(line) && indent(lines[at + 2]).length <= indent(line).length && !/^\s*(?:elif|else)/.test(lines[at + 2]) : /\{\s*$/.test(line) && lines[at + 2] === `${indent(line)}}`));
    if (found.length) { const at = pick(found); return [at, lines.toSpliced(at, python(file) ? 2 : 3)]; }
  } },
  "The handling of an error removed": { rule: "error-hidden", make(file, lines) {
    if (python(file)) {
      const found = places(lines, (line, at) => /^\s*except\b.*:\s*$/.test(line) && !/^\s*(?:pass|#)/.test(lines[at + 1] ?? "")); if (!found.length) return;
      const at = pick(found); let end = at + 1; while (end < lines.length && (!lines[end].trim() || indent(lines[end]).length > indent(lines[at]).length)) end += 1;
      return [at, lines.toSpliced(at + 1, end - at - 1, `${indent(lines[at])}    pass`)];
    }
    const close = at => { const end = lines.indexOf(`${indent(lines[at])}}`, at); return end > at + 1 && end - at < 12 ? end : 0; };
    const found = places(lines, (line, at) => /\}\s*catch\b.*\{\s*$/.test(line) && !/catch \(\{/.test(line) && !/^\s*(?:\/\/|\/\*)/.test(lines[at + 1] ?? "") && close(at) > 0);
    if (found.length) { const at = pick(found); return [at, lines.toSpliced(at + 1, close(at) - at - 1)]; }
  } },
  "A warning silenced": { rule: "check-silenced", make(file, lines) {
    const mark = { ".py": "  # noqa", ".go": " //nolint", ".java": " // NOSONAR", ".js": " // eslint-disable-line", ".ts": " // eslint-disable-line" }[path.extname(file.path)], found = mark ? places(lines, line => /[;){]$/.test(line) && !/^\s*[*/#]/.test(line)) : [];
    if (found.length) { const at = pick(found); return [at, lines.with(at, lines[at] + mark)]; }
  } },
  "\"And\" turned into \"or\" in a rule about access": { rule: "access-rule", make(file, lines) {
    const bare = line => line.replace(/"[^"]*"|'[^']*'|`[^`]*`/g, ""), sign = python(file) ? / and / : /&&/;
    const found = places(lines, line => /\b(?:if|return)\b/.test(bare(line)) && /auth|admin|permission|owner|allowed|login|role/i.test(bare(line)) && sign.test(bare(line)) && (bare(line) === line || !/ and /.test(line)) && !/^\s*(?:\/\/|#|\*)/.test(line));
    if (found.length) { const at = pick(found); return [at, lines.with(at, lines[at].replace(sign, python(file) ? " or " : "||"))]; }
  } }
};
const index = new GraphIndex({ nodes: [], relationships: [] }), result = {}, missed = [];
for (const [name, { rule, make }] of Object.entries(FAULTS)) {
  let made = 0, named = 0;
  for (const file of files.map(item => ({ item, order: random(1e9) })).sort((a, b) => a.order - b.order).map(({ item }) => item)) {
    if (made >= Number(most)) break;
    const fault = make(file, file.content.split("\n")); if (!fault) continue;
    const [at, lines] = fault, code = sourceChanges([file], [{ path: file.path, content: lines.join("\n") }], () => "now");
    const part = { nodeId: `file:${file.path}`, path: file.path, title: file.path, state: "changed", facts: [], code: code[file.path]?.changes ?? [] };
    const found = reviewChanges({ areas: [{ nodeId: null, title: "", kinds: [], files: 1, parts: [part], areas: [] }], requirements: [] }, code, index);
    made += 1; if (found.some(item => item.rule === rule && Math.abs(item.line - at - 1) <= 2)) named += 1; else missed.push(`${name}: ${file.path}:${at + 1}`);
  }
  result[name] = { made, named };
}
console.log(JSON.stringify({ files: files.length, result, missed }, null, 1));
