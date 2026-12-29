// Does Revim know what uses what in Java, Kotlin, Dart, Rust, C# or Go? Usage: node scripts/bench/classes.mjs <source folder>...   With --speed: how long an edit takes when the folder is repeated up to 2,000 files.  For Java it needs a JDK (17 or newer) as JAVA, and for C# the compiled judge CsharpTruth.cs as CSHARP. Kotlin needs KOTLINC set to the compiler lib folder and optional JARS classpath entries. Dart needs DART_SDK set to a Dart SDK folder. Rust needs RUST_ANALYZER set to the rust-analyzer program, optional RUST_SRC set to the library folder of the Rust sources, and a project where cargo fetch has run. Never runs the project's code.
import * as fs from "node:fs"; import * as path from "node:path"; import * as os from "node:os"; import { execFileSync } from "node:child_process";
import { score } from "./truth.mjs"; import { analyzeSources, isGeneratedCode } from "../../packages/analyzer/out/index.js";
const LANGUAGES = { java: /\.java$/, kt: /\.(?:kt|java)$/, cs: /\.cs$/, go: /\.go$/, dart: /\.dart$/, rs: /\.rs$/ }, OWN = /(?:^|\/)(?:(?:module|package)-info\.java$|(?:obj|bin|vendor|testdata)\/)/;
/** In Rust `bin` holds programs, and `target` what was built. */
const ours = (item, language) => language === "rs" ? !/(?:^|\/)target\//.test(item) : !OWN.test(item);
const languageOf = root => { const files = fs.readdirSync(root, { recursive: true }); return ["cs", "go", "dart", "rs"].find(name => files.some(item => LANGUAGES[name].test(item))) ?? (files.some(item => item.endsWith(".kt")) ? "kt" : "java"); };
/** Builds the Kotlin judge once, with the compiler that it asks. */
let judge;
const kotlin = (root, paths) => {
  const lib = process.env.KOTLINC, java = process.env.JAVA ?? "java"; if (!lib) throw new Error("Set KOTLINC to the lib folder of a Kotlin compiler.");
  const jars = names => names.map(name => path.join(lib, `${name}.jar`)), own = jars(["kotlin-compiler", "kotlin-stdlib", "trove4j", "kotlin-reflect", "kotlinx-coroutines-core-jvm", "annotations-13.0"]).join(path.delimiter);
  if (!judge) { judge = fs.mkdtempSync(path.join(os.tmpdir(), "revim-kotlin-")); execFileSync(java, ["-cp", own, "org.jetbrains.kotlin.cli.jvm.K2JVMCompiler", "-no-stdlib", "-no-reflect", "-nowarn", "-cp", jars(["kotlin-compiler", "kotlin-stdlib"]).join(path.delimiter), "-d", judge, path.join(import.meta.dirname, "KotlinTruth.kt")]); process.on("exit", () => fs.rmSync(judge, { recursive: true, force: true })); }
  return [java, ["-cp", `${judge}${path.delimiter}${own}`, "KotlinTruthKt", root, [...jars(["kotlin-stdlib", "kotlin-reflect", "kotlinx-coroutines-core-jvm", "annotations-13.0"]), ...(process.env.JARS ?? "").split(path.delimiter).filter(Boolean)].join(path.delimiter)]];
};
/** Go, Dart and Rust say in these files how a folder is called when it is imported. */
const settingsOf = root => fs.readdirSync(root, { recursive: true }).filter(item => /(?:^|[\\/])(?:go\.mod|pubspec\.yaml|Cargo\.toml)$/.test(item)).map(item => ({ path: item.replaceAll("\\", "/"), content: fs.readFileSync(path.join(root, item), "utf8") }));
export function compareClasses(root, saved) {
  const language = languageOf(root);
  const paths = fs.readdirSync(root, { recursive: true }).map(item => item.replaceAll("\\", "/")).filter(item => LANGUAGES[language].test(item) && ours(item, language) && !(language === "dart" && isGeneratedCode(item, ""))).sort();
  const text = saved ? fs.readFileSync(saved, "utf8") : execFileSync(...(language === "dart" || language === "rs" ? [process.execPath, [path.join(import.meta.dirname, language === "rs" ? "RustTruth.mjs" : "DartTruth.mjs"), root]] : language === "kt" ? kotlin(root, paths) : language === "go" ? [process.env.GO ?? "go", ["run", path.join(import.meta.dirname, "GoTruth.go"), root]] : language === "cs" ? [(process.env.CSHARP ?? "").split(" ")[0], [...(process.env.CSHARP ?? "").split(" ").slice(1), root, process.env.CSHARP_REFS ?? ""]] : [process.env.JAVA ?? "java", [path.join(import.meta.dirname, "JavaTruth.java"), root]]), { input: paths.join("\n"), maxBuffer: 1 << 30, encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] });
  let graph; const began = performance.now();
  analyzeSources("Benchmark", paths.map(item => ({ path: item, content: fs.readFileSync(path.join(root, item), "utf8") })), settingsOf(root), { uses: value => { graph = value; } });
  const milliseconds = Math.round(performance.now() - began), types = [new Set(), new Set()], parts = [new Set(), new Set()], between = [new Set(), new Set()];
  const lines = text.split("\n").filter(Boolean), read = new Set(lines.filter(line => line.startsWith("read\t")).map(line => line.slice(5)));
  // The Rust judge says which parts it knows, and which are not part of this build.
  const known = new Set(lines.filter(line => line.startsWith("def\t")).map(line => line.slice(4))), idle = new Set(lines.filter(line => line.startsWith("off\t")).map(line => line.slice(4))), half = new Set(lines.filter(line => line.startsWith("half\t")).map(line => line.slice(5)));
  const heads = new Set(lines.filter(line => line.startsWith("head\t")).map(line => line.slice(5))), blind = new Set(lines.filter(line => line.startsWith("blind\t")).map(line => line.slice(6)));
  const labelOf = (file, name) => { const at = name.indexOf("."); return `${file}#${at < 0 ? name : name.slice(0, at)}\t${at < 0 ? "" : name.slice(at + 1)}`; };
  const asked = (file, name, asks) => { if (!known.size) return true; const key = labelOf(file, name); return (known.has(key) || asks && heads.has(key)) && !idle.has(key) && !(asks && half.has(key)); };
  const put = (at, fromFile, from, toFile, to) => {
    // Revim leaves out what a tool wrote, so that is not asked either.
    if (language === "dart" && (isGeneratedCode(fromFile, "") || isGeneratedCode(toFile, ""))) return;
    // Next to Kotlin, Java counts where it uses Kotlin.
    if (read.size && !read.has(fromFile) || !asked(fromFile, from, true) || !asked(toFile, to) || language === "kt" && fromFile.endsWith(".java") && toFile.endsWith(".java")) return;
    // What the judge itself cannot follow is no mistake of Revim.
    if (at && blind.size && !parts[0].has(`${fromFile}#${from} > ${toFile}#${to}`) && blind.has(`${labelOf(fromFile, from)}\t${to.split(".").at(-1)}`)) return;
    const [a, b] = [from, to].map(name => name.split(".")[0]);
    if (fromFile + a !== toFile + b) { const use = `${fromFile}#${a} > ${toFile}#${b}`; types[at].add(use); if (fromFile !== toFile) between[at].add(use); }
    if (fromFile + from !== toFile + to && !(a === from && fromFile === toFile && to.startsWith(`${a}.`))) parts[at].add(`${fromFile}#${from} > ${toFile}#${to}`);
  };
  for (const line of lines) { if (/^(?:read|def|off|half|head|blind)\t/.test(line)) continue; const [from, part, to, target] = line.split("\t"); if (from.endsWith("#")) continue; const [fromFile, a] = from.split("#"), [toFile, b] = to.split("#"); put(0, fromFile, part ? `${a}.${part}` : a, toFile, target ? `${b}.${target}` : b); }
  for (const [from, targets] of graph.uses) for (const target of targets) { const [a, b] = from.split("\0"), [c, d] = target.split("\0"); if (b && d) put(1, a, b, c, d); }
  const off = ([truth, found]) => ({ missed: [...truth].filter(use => !found.has(use)), extra: [...found].filter(use => !truth.has(use)) });
  return { files: paths.length, milliseconds, notFollowed: paths.filter(item => !graph.follows(item)), types: score(...types), betweenFiles: score(...between), parts: score(...parts), wrong: { types: off(types), parts: off(parts) } };
}
/** Repeats a project under other package names until there are 2,000 files, then changes one file at a time. */
export function speedClasses(root, count = 2000) {
  const language = languageOf(root);
  const files = fs.readdirSync(root, { recursive: true }).map(item => item.replaceAll("\\", "/")).filter(item => LANGUAGES[language].test(item) && ours(item, language) && !(language === "dart" && isGeneratedCode(item, ""))).sort().map(item => ({ path: item, content: fs.readFileSync(path.join(root, item), "utf8") }));
  const packages = files.map(file => /^\s*(?:package|namespace)\s+([\w.]+)/m.exec(file.content)?.[1]).filter(Boolean).sort(), base = packages[0], list = [], cache = new Map(), times = [];
  for (let copy = 0; list.length < count; copy += 1) for (const file of files) if (list.length < count) list.push({ path: `c${copy}/${file.path}`, content: file.content.replaceAll(base, `c${copy}.${base}`) });
  // Go says in go.mod what a folder is called, so every copy gets its own module.
  const modules = language === "go" ? settingsOf(root) : [], names = modules.map(item => /^module[ \t]+"?([^\s"]+)/m.exec(item.content)?.[1]).filter(Boolean).sort((a, b) => a.length - b.length), settings = [];
  if (names.length) { for (const [at, item] of list.entries()) item.content = files[at % files.length].content.replaceAll(`"${names[0]}`, `"${item.path.split("/")[0]}.x/${names[0]}`); for (let copy = 0; copy * files.length < count; copy += 1) for (const item of modules) settings.push({ path: `c${copy}/${item.path}`, content: item.content.replace(names[0], `c${copy}.x/${names[0]}`) }); }
  if (language === "rs") for (let copy = 0; copy * files.length < count; copy += 1) for (const item of settingsOf(root)) settings.push({ path: `c${copy}/${item.path}`, content: item.content });
  const run = () => { const began = performance.now(); analyzeSources("Benchmark", list, settings, { cache }); return Math.round(performance.now() - began); }, first = run();
  for (let turn = 0; turn < 11; turn += 1) { const at = (turn * 131) % count; list[at] = { ...list[at], content: `${list[at].content}\n// ${turn}\n` }; times.push(run()); }
  return { files: count, lines: list.reduce((sum, file) => sum + file.content.split("\n").length, 0), firstMs: first, updateMs: times.sort((a, b) => a - b)[5] };
}
const folders = process.argv.slice(2).filter(item => item !== "--speed");
if (import.meta.filename === process.argv[1] && process.argv.includes("--speed")) for (const folder of folders) console.log(folder, JSON.stringify(speedClasses(path.resolve(folder))));
else if (import.meta.filename === process.argv[1]) for (const folder of folders) {
  const [root, saved] = folder.split("="), { wrong, notFollowed, ...result } = compareClasses(path.resolve(root), saved), show = Number(process.env.SHOW ?? 0), some = list => list.filter((_, index) => index % Math.max(1, Math.floor(list.length / show)) === 0).slice(0, show);
  console.log(root, JSON.stringify({ ...result, notFollowed: notFollowed.length }));
  if (show) for (const [name, { missed, extra }] of Object.entries(wrong)) console.log(name, "missed", missed.length, some(missed), "extra", extra.length, some(extra));
}
