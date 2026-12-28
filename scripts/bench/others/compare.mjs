// Scores every tool on the same definitions. Usage: node compare.mjs <folder with <project>.json, gn-<project>.json and serena-<project>.json> <project>...
import * as fs from "node:fs"; import * as path from "node:path"; import { score } from "../truth.mjs";
const [folder, ...projects] = process.argv.slice(2), read = name => { const file = path.join(folder, name); if (!fs.existsSync(file)) return undefined; const text = fs.readFileSync(file, "utf8"); return JSON.parse(text.slice(text.indexOf("{"))); };
const CALLABLE = /^(?:FunctionDeclaration|ClassDeclaration)$/;
/** Links between files that say "uses", whichever kind. Containment and membership are not uses, and an import names a file only. */
const gitnexus = (project, sure) => { const answer = read(`gn-${project}.json`); return answer && answer.markdown.split("\n").slice(2).map(row => row.split(" | ").map(cell => cell.replace(/^\| | \|$/g, "").trim())).filter(([type, confidence]) => !/^(?:CONTAINS|DEFINES|MEMBER_OF|STEP_IN_PROCESS|HAS_|IMPORTS)/.test(type) && Number(confidence) >= sure).map(([, , from, to, name]) => `${from} > ${to}#${name}`); };
const serena = project => { const answer = read(`serena-${project}.json`); return answer && answer.answers.flatMap(({ file, name, text }) => { let places; try { places = JSON.parse(text); } catch { return []; } return Object.keys(places).filter(from => from !== file).map(from => `${from} > ${file}#${name}`); }); };
const result = [];
for (const project of projects) {
  const data = read(`${project}.json`), truth = new Set(data.truth), mentioned = new Set(data.mentioned), unread = new Set(data.unread), asked = read(`serena-${project}.json`)?.answers, files = new Set(data.files);
  const id = item => `${item.file}#${item.name}`, all = new Set(data.definitions.map(id)), callable = new Set(data.definitions.filter(item => CALLABLE.test(item.kind)).map(id)), sample = asked && new Set(asked.map(id));
  const tools = { revim: data.revim.uses, "revim, with could use": [...new Set([...data.revim.uses, ...data.revim.could])], gitnexus: gitnexus(project, 0), serena: serena(project) };
  const judge = (uses, targets) => { const within = [...truth].filter(use => targets.has(use.split(" > ")[1])), found = new Set(uses.filter(use => { const [from, to] = use.split(" > "); return files.has(from) && targets.has(to) && (truth.has(use) || !mentioned.has(use) && !unread.has(from)); })); return score(new Set(within), found); };
  for (const [tool, uses] of Object.entries(tools)) if (uses) result.push({ project, tool, sampled: sample && judge(uses, sample), sampledCallable: sample && judge(uses, new Set([...sample].filter(item => callable.has(item)))), ...(tool === "serena" ? {} : { every: judge(uses, all), everyCallable: judge(uses, callable) }) });
}
const cell = value => value ? `${value.precision === null ? "-" : (value.precision * 100).toFixed(1)} / ${value.recall === null ? "-" : (value.recall * 100).toFixed(1)} (${value.expected})` : "";
console.table(result.map(({ project, tool, ...scores }) => ({ project, tool, ...Object.fromEntries(Object.entries(scores).map(([name, value]) => [name, cell(value)])) })));
if (process.env.OUT) fs.writeFileSync(process.env.OUT, `${JSON.stringify(result, null, 2)}\n`);
