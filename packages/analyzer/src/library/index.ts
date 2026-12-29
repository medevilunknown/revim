import type { LanguagePack, Rule } from "../packs.js";
import type { Masking } from "../facts.js";
import { APPLICATIONS } from "./applications.js";
import { FORMATS } from "./formats.js";
import { SYSTEMS } from "./systems.js";

/** Order matters only where languages share a file ending: the first whose text fits is used. */
const QUERIES = new Set("c cpp objective-c rust nim d crystal julia r csharp fsharp visual-basic php ruby scala groovy clojure elixir erlang gleam haskell ocaml haxe vala ballerina coffeescript pascal shell powershell perl tcl lua".split(" "));
export const PACKS: readonly LanguagePack[] = [...SYSTEMS, ...APPLICATIONS, ...FORMATS].map(pack => QUERIES.has(pack.id) ? { ...pack, queries: true } : pack);

/** What is particular to the languages that have a reader of their own. */
export const NATIVE: Record<string, { style: Masking; concepts: Record<string, Rule>; ignoreCase?: boolean; about: LanguagePack["about"]; limits: string }> = {
  typescript: { style: { line: ["//"], block: ["/*", "*/"], quotes: ['"', "'", "`"] }, about: { paradigms: ["functional", "object-oriented", "event-driven"], memory: "Garbage collection", concurrency: "One event loop, with promises and workers", runs: "Run by a browser or a server runtime" }, limits: "Calls between functions and the types of values are not followed.",
    concepts: { "workers": /\bnew[ \t]+(?:Shared|Service)?Worker\(/, "generators": /\bfunction\*/, "live connections": /\bnew[ \t]+(?:WebSocket|EventSource|RTCPeerConnection)\(/, "WebAssembly": /\bWebAssembly\.\w/ } },
  python: { style: { line: ["#"], quotes: ['"', "'"], triple: ['"""', "'''"] }, about: { paradigms: ["object-oriented", "functional", "scripting"], memory: "Reference counting and garbage collection", concurrency: "Coroutines, threads and processes", runs: "Interpreted" }, limits: "Uses are followed by name. Types, and names built while running, are not followed.",
    concepts: { "coroutines": /^[ \t]*async[ \t]+def\b/, "threads and processes": /\b(?:threading\.Thread|multiprocessing\.\w+|ThreadPoolExecutor|ProcessPoolExecutor)\b/, "neural networks": /\((?:torch\.)?nn\.Module\)|\bkeras\.Model\b/, "GPU work": /\.cuda\(|\.to\([ \t]*(?:device|["']cuda)/, "C interoperability": /\bctypes\.(?:CDLL|cdll)\b|\bcffi\b/, "prompt programs": /\bdspy\.(?:Module|Signature)\b/ } },
  go: { style: { line: ["//"], block: ["/*", "*/"], quotes: ['"', "`", "'"] }, about: { paradigms: ["procedural", "concurrent"], memory: "Garbage collection", concurrency: "Goroutines and channels", runs: "Compiled to machine code" }, limits: "Uses are followed through functions, methods, fields and types, also inside one package and for each system a file is built for. A call through an interface leads to the interface, not to the types that meet it.",
    concepts: { "goroutines": /^[ \t]*go[ \t]+(?:func\b|[\w.]+\()/, "channels": /\bmake\(chan\b|<-[ \t]*\w|\bchan[ \t]+\w/, "locks": /\bsync\.(?:RW)?Mutex\b/, "interfaces": /^type[ \t]+\w+(?:\[[^\]\n]*\])?[ \t]+interface\b/, "C interoperability": /^import[ \t]+"C"/ } },
  jvm: { style: { line: ["//"], block: ["/*", "*/"], quotes: ['"', "'"], triple: ['"""'] }, about: { paradigms: ["object-oriented", "functional"], memory: "Garbage collection", concurrency: "Threads, and coroutines in Kotlin", runs: "Compiled for the Java virtual machine or Android" }, limits: "In Java and Kotlin (.kt), uses are followed through classes, functions, methods, fields and types, also inside one package and between the two languages. Kotlin extensions, receiver lambdas, operators and delegated properties are followed. Scripts (.kts) are still read as text. Injected services lead to the declared type, not to the class chosen when the program starts. Generated code and arbitrary external library types are not known.",
    concepts: { "coroutines": /\bsuspend[ \t]+fun\b|\blaunch[ \t]*\{/, "threads": /\bExecutorService\b|\bsynchronized\b|\bThread\.(?:start|of)\w*/, "streams of values": /\b(?:Flow|Flux|Mono|Observable)</, "native code": /\bexternal[ \t]+fun\b|\bnative[ \t]+\w+[ \t]+\w+\(/, "composable screens": /^[ \t]*@Composable\b/ } },
  dart: { style: { line: ["//"], block: ["/*", "*/"], quotes: ['"', "'"], triple: ['"""', "'''"] }, about: { paradigms: ["object-oriented", "reactive"], memory: "Garbage collection", concurrency: "One event loop for each isolate", runs: "Compiled to machine code or JavaScript" }, limits: "The tree of widgets is not drawn.",
    concepts: { "isolates": /\bIsolate\.(?:run|spawn)\b/, "streams of values": /\basync\*|\bStream(?:Controller)?</, "native code": /\bMethodChannel\(|\bDynamicLibrary\./ } },
  swift: { style: { line: ["//"], block: ["/*", "*/"], quotes: ['"'], triple: ['"""'] }, about: { paradigms: ["object-oriented", "functional", "reactive"], memory: "Reference counting", concurrency: "Tasks and actors", runs: "Compiled to machine code" }, limits: "Files of one app use each other without importing, and that is not followed.",
    concepts: { "actors": /^[ \t]*(?:(?:public|final|distributed)[ \t]+)*actor[ \t]+\w/, "async code": /\basync\b[^\n]*(?:->|\{)|\bTask[ \t]*\{/, "unsafe memory": /\bUnsafe(?:Mutable)?(?:Raw)?(?:Buffer)?Pointer\b/, "queues": /\bDispatchQueue\b/ } },
  sql: { style: { line: ["--"], block: ["/*", "*/"], quotes: ["'"] }, ignoreCase: true, about: { paradigms: ["declarative", "relational"], concurrency: "Transactions", runs: "Planned and run by a database" }, limits: "Written for PostgreSQL. Other dialects are read as far as their statements agree. Functions and triggers are named but not linked.",
    concepts: { "transactions": /^[ \t]*(?:begin|start[ \t]+transaction)[ \t]*;/, "functions": /^[ \t]*create[ \t]+(?:or[ \t]+replace[ \t]+)?(?:function|procedure)\b/, "triggers": /^[ \t]*create[ \t]+(?:or[ \t]+replace[ \t]+)?(?:constraint[ \t]+)?trigger\b/, "indexes": /^[ \t]*create[ \t]+(?:unique[ \t]+)?index\b/, "scheduled jobs": /\bcron\.schedule\b/, "vector search": /\bvector\(\d+\)/, "code that runs with its owner's rights": /\bsecurity[ \t]+definer\b/ } }
};

/** Known to Revim, with no reader yet. Files are counted, so that a map can say what it lacks. */
export const UNREAD: Record<string, string> = {
  jai: "Jai", vale: "Vale", bend: "Bend", stan: "Stan", sas: "SAS", pony: "Pony", forth: "Forth", apl: "APL", purs: "PureScript", elm: "Elm", res: "ReScript",
  cypher: "Cypher", rq: "SPARQL", sparql: "SPARQL", promql: "PromQL", ftl: "FreeMarker", jsp: "JSP", cfm: "ColdFusion", mdx: "MDX", mlir: "MLIR", spvasm: "SPIR-V"
};
/** Data and documents. They hold no definitions that Revim could draw, so they are neither read nor reported as missing. */
export const DATA = "JSON, YAML, TOML, XML, INI, CSV, Markdown, SVG, images, model weights and other data";
