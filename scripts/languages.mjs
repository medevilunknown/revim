// Writes docs/LANGUAGES.md from the readers themselves, so that the page cannot claim more than the code does.
import { readFileSync, writeFileSync } from "node:fs";
import { DATA, LANGUAGES, LANGUAGE_FOLDER, UNREAD, supportOf } from "../packages/analyzer/out/index.js";

const FILE = new URL("../docs/LANGUAGES.md", import.meta.url);
const cell = value => ({ yes: "Yes", part: "Partly", no: "-" })[value];
const names = files => { const shown = files.slice(0, 5).map(file => `\`${file}\``).join(", "); return files.length > 5 ? `${shown} and ${files.length - 5} more` : shown; };
const table = list => ["| Language | Files | Definitions | Links between files | Addresses | Particular concepts | Links to other languages |", "|---|---|---|---|---|---|---|",
  ...list.map(({ name, files, levels }) => `| ${name} | ${names(files)} | ${cell(levels.symbols)} | ${cell(levels.links)} | ${cell(levels.framework)} | ${cell(levels.semantics)} | ${cell(levels.crossLanguage)} |`)].join("\n");
const all = LANGUAGES.map(supportOf).sort((a, b) => a.name.localeCompare(b.name)), code = all.filter(item => !item.format), formats = all.filter(item => item.format);
const about = code.filter(item => item.about).map(({ name, about }) => `| ${name} | ${about.paradigms?.join(", ") ?? ""} | ${about.memory ?? ""} | ${about.concurrency ?? ""} | ${about.runs ?? ""} |`);

const page = `# Languages

This page is written by \`npm run docs\` from the readers in the code. Do not edit it by hand.

Revim reads ${code.length} programming languages and ${formats.length} formats for layout, interfaces, infrastructure, builds and policies. **Reading is not full understanding.** The levels below say how far it goes, and each one is proved by a sample in \`packages/analyzer/test/packs.test.js\` or by the tests of the seven older readers.

## What the levels mean

| Level | Meaning | Today |
|---|---|---|
| 0 Detected | Revim knows what a file is | Every language on this page |
| 1 Syntax | A real parser reads the file | TypeScript and JavaScript only, also inside Vue, Svelte and Astro. All others are read as text, with comments and strings set aside |
| 2 Definitions | Functions, classes, modules and the like | Partly: mostly those at the top of a file |
| 3 Links between files | An import leads to the file it names | Partly: see each language |
| 4 Control and data flow | What calls what, and where values go | Partly, for TypeScript, JavaScript, Python, Java, Kotlin, Dart, Rust, C# and Go: which function, method or constant uses which other one, across files. Java, Kotlin, Dart, Rust, C# and Go also by the type of a value. The order of steps and the way of a value at run time are not followed |
| 5 Frameworks | Addresses that code serves | Partly, for common web frameworks |
| 6 Particular concepts | Ownership, goroutines, GPU kernels, clocks and so on | Partly: recognised by keywords and marked as inferred. Never checked |
| 7 Links to other languages | A page calls a server in another language, or code uses a table | Partly, and marked as inferred |
| 8 Running programs | What happens when it runs | None. Revim never runs a program |
| 9 Effects of a change | What a change could reach | Partly: through the links of level 3 |

## Programming languages

${table(code)}

## Layout, interfaces, infrastructure, builds and policies

${table(formats)}

## What each reader leaves out

${all.filter(item => item.limits).map(item => `- **${item.name}:** ${item.limits}`).join("\n")}

## How the languages differ

A shared map must not make every language look like JavaScript. These are the differences a reader records about each one.

| Language | Style | Memory | Several things at once | How it runs |
|---|---|---|---|---|
${about.join("\n")}

## Not read

- **Known, with no reader yet:** ${[...new Set(Object.values(UNREAD))].sort().join(", ")}. A map says how many such files it is missing.
- **Data, on purpose:** ${DATA}. They hold no definitions to draw.
- **Visual tools whose files are binary or data:** Unreal Blueprints, Unity Visual Scripting, material graphs, Node-RED and ONNX.
- **Any other file ending** is not noticed at all. Add the language yourself, as below.

## Add your own language

Put a description in \`${LANGUAGE_FOLDER}/\` at the top of your project. It needs no change to Revim. See [Extending Revim](EXTENDING.md#add-a-language).
`;
export function languagesPage(checking) {
  let current = ""; try { current = readFileSync(FILE, "utf8"); } catch { /* First run. */ }
  if (current === page) return true;
  if (!checking) writeFileSync(FILE, page);
  return !checking;
}
