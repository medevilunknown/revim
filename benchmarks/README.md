# RevimBench

Reproducible engineering intelligence evaluation. It holds measurements of Revim, a first comparison with two other tools on one question, and a plan for the rest. It is not a competitive leaderboard.

![Revim indexing performance: 100 files 39/4 ms, 500 files 149/25 ms, 2,000 files 765/276 ms](indexing.svg)

## Recorded baseline

Source: [development record](../docs/DEVELOPMENT.md), 26 December 2026. Apple M2, Node 22.13.1, median of three synthetic runs (40 functions and up to three local imports per file). Update is one changed file before merging.

| Files | Nodes | Edges | Analyze | Update | Merge | Read | Document |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 120 | 277 | 39 ms | 4 ms | 2 ms | 1 ms | 0.3 MB |
| 500 | 552 | 1,500 | 149 ms | 25 ms | 11 ms | 6 ms | 1.8 MB |
| 2,000 | 2,200 | 6,111 | 765 ms | 276 ms | 51 ms | 22 ms | 7.3 MB |

Real projects, one run each, before SQL/request reading, including file I/O:

| Project | Files | Imports | Time | Peak memory | Document |
|---|---:|---:|---:|---:|---:|
| Python 3.12 standard library | 1,791 | 10,891 | 2.4 s | 352 MB | 7.9 MB |
| Anthropic TypeScript SDK | 475 | 2,565 | 0.7 s | 189 MB | 2.4 MB |

[Machine-readable baseline](results/2026-12-26-baseline.json). They were [measured again](results/2026-12-28-indexing.json) with the same version on the same kind of computer on 28 December and came out the same: 770 ms and 280 ms at 2,000 files. Exact real-project revisions and raw samples were not recorded in the source. Analysis depth varies by language; these times do not establish superiority over deeper analyzers.

## Speed since then

2,000 generated files, Apple M2, 28 December 2026. [All numbers](results/2026-12-28-indexing.json).

| Version | Analyze | Update |
|---|---:|---:|
| Recorded baseline, 26 December | 770 ms | 280 ms |
| `main`, which reads more from each file | 1,133 ms | 293 ms |
| With what uses what, before this work | 1,567 ms | 387 ms |
| Now | 1,336 ms | 52 ms |

The first reading is slower than the baseline, because each file is read in more depth. An update meets the target of 100 ms.

## Accuracy

Measured on 28 December 2026 with `npm run benchmark:accuracy`. [All numbers and the mistakes](results/2026-12-28-accuracy-after.json).

**What uses what (RB-06), and what needs another look after a change (RB-07, RB-16).** The right answers come from TypeScript's own type checker. For the second part, 40 definitions in each project were changed one at a time.

| Project | Files | Uses between files: precision | Recall | Needs another look: recall | Precision, at least |
|---|---:|---:|---:|---:|---:|
| revim `6ccc0d3` | 106 | 100.0% | 100.0% | 100.0% | 100.0% |
| zustand `599b8d2` | 34 | 100.0% | 100.0% | 100.0% | 100.0% |
| ky `253f297` | 99 | 99.2% | 100.0% | 100.0% | 95.3% |
| hono `e0073a7` | 415 | 99.8% | 100.0% | 100.0% | 93.2% |
| zod `b500a2e` | 515 | 99.2% | 99.2% | 100.0% | 91.1% |

- Precision is how much of what Revim says is right. Recall is how much of what is there it finds.
- Some code hands on a whole library as one value. Any part of it could be used there. Revim lists those as "could also be used by", and the table leaves them out. The last two columns include them, so nothing that needs another look is lost.
- Until this was separated, all of them counted as uses, and precision was 36.8% for zod and 94.3% for hono. [The numbers from before](results/2026-12-28-accuracy.json).
- The checker could not follow some imports of packages whose built files are missing. Uses it could not judge are counted apart, and the last column is a lower bound.
- A class counts as one definition. Methods called on an object that was passed in are not compared.
- These projects were also used to find and fix mistakes, so they are not an unseen test.

**What uses what in Python (RB-04, RB-06).** Measured on 28 December 2026 with `npm run benchmark:python`. [All numbers](results/2026-12-28-python-after.json). The right answers come from Python's own parser and symbol table (`ast` and `symtable`, Python 3.12.8), which read the code without running it. Only uses between files are listed.

| Package | Files | Precision | Recall |
|---|---:|---:|---:|
| attrs 26.1.0 | 13 | 100.0% | 100.0% |
| fontTools 4.63.0 | 337 | 99.8% | 100.0% |
| matplotlib 3.10.9 | 247 | 99.0% | 100.0% |
| Python 3.12.8 standard library | 1,754 | 99.1% | 99.9% |

- When code hands on a whole module, as in `patch(os, "getcwd")`, any part of it could be used. Revim lists those separately, and the table leaves them out. Counted as uses, they brought precision for the standard library down to 49.4%. [The numbers from before](results/2026-12-28-python.json).
- Methods called on an object that was passed in are not followed by Revim, and not expected by the comparison either.
- 7 files of the standard library are broken on purpose, and Python itself cannot read them.
- These packages were also used to find and fix mistakes, so they are not an unseen test.

**What uses what in Java (RB-04, RB-06).** Measured on 28 December 2026 with `npm run benchmark:classes`. [All numbers](results/2026-12-28-java.json). The right answers come from the Java compiler (OpenJDK 17), which reads the code without running it. "Parts" are methods, fields and constructors.

| Project | Files | Between classes: precision / recall | Between parts: precision / recall |
|---|---:|---:|---:|
| gson `e44a74a` | 81 | 100.0 / 100.0 | 100.0 / 98.8 |
| jsoup `d90d575` | 94 | 100.0 / 100.0 | 99.97 / 98.6 |
| commons-cli `21f13ef` | 36 | 100.0 / 100.0 | 100.0 / 98.9 |
| javapoet `b9017a9`, unseen | 17 | 100.0 / 100.0 | 100.0 / 99.2 |
| slf4j-api `69d28be`, unseen | 47 | 100.0 / 100.0 | 100.0 / 99.3 |

- The first three were used to find and fix mistakes. The last two were measured once, after the fixes, and nothing was changed for them.
- The libraries of the projects were not there, so the compiler could not judge uses that go through a type of theirs. The 3 uses in jsoup that count as wrong are of a field with such a type, and the code does use it.
- Missing are mostly uses through a function that is handed over, and through what a library gives back.
- All five are libraries. Applications that build their objects from settings or annotations, as with Spring, were not measured.
- **Speed misses the target.** Repeated up to 2,000 files, jsoup and javapoet have over 600,000 lines, and an edit takes about 510 ms. slf4j-api has 368,000, and it takes about 205 ms. The target is 100 ms.

**What uses what in C# (RB-04, RB-06).** Measured on 28 December 2026 with `npm run benchmark:classes`. [All numbers](results/2026-12-28-csharp.json). The right answers come from Microsoft's C# compiler (Roslyn 4.11), which reads the code without running it.

| Project | Files | Between classes: precision / recall | Between parts: precision / recall |
|---|---:|---:|---:|
| MediatR `1fad4c7` | 44 | 100.0 / 100.0 | 99.5 / 99.3 |
| Dapper `a0407f3` | 51 | 100.0 / 99.8 | 100.0 / 99.7 |
| FluentValidation `5903fa6` | 141 | 100.0 / 99.5 | 100.0 / 98.8 |
| serilog `f951c20`, unseen | 113 | 100.0 / 99.8 | 99.95 / 97.9 |
| GuardClauses `7a5cbc0`, unseen | 15 | 100.0 / 100.0 | 100.0 / 99.1 |

- The first three were used to find and fix mistakes. No mistake was fixed because of the last two's accuracy. serilog did show a crash when it was repeated for the speed test. That was fixed, and all five were measured again with the same result.
- The packages of the projects were not there, so uses that the compiler could not decide are left out.
- All five are libraries. Applications that are put together when they start, as with ASP.NET, were not measured.
- **Speed misses the target.** Repeated up to 2,000 files, an edit takes about 317 ms in Dapper (420,000 lines), 246 ms in serilog (252,000) and 174 ms in FluentValidation (193,000). The target is 100 ms.

**What uses what in Go (RB-04, RB-06).** Measured on 28 December 2026 with `npm run benchmark:classes`. [All numbers](results/2026-12-28-go.json). The right answers come from Go's own type checker, which reads the code for 16 systems without running it. Tests of the projects are included.

| Project | Files | Between types and functions: precision / recall | With fields and methods: precision / recall |
|---|---:|---:|---:|
| cobra `7e34714` | 36 | 99.9 / 100.0 | 99.97 / 100.0 |
| gin `83c3daf` | 104 | 99.97 / 100.0 | 99.97 / 99.98 |
| lo `9996d8f` | 106 | 100.0 / 100.0 | 100.0 / 100.0 |
| chi `7a71d40`, unseen | 91 | 100.0 / 100.0 | 100.0 / 100.0 |
| bbolt `eeed89e`, unseen | 126 | 100.0 / 100.0 | 100.0 / 100.0 |

- The first three were looked at while the reader was made. The last two were measured after it was done, and the reader was not changed for them. For bbolt the comparison itself was corrected: at first it asked about 3 systems only, and files for the others counted as wrong.
- Packages from outside were not there, so the type checker could not decide every use. The uses in cobra and gin that count as wrong go through such packages, and the code does have them.
- A call through an interface counts as a use of the interface, for the type checker and for Revim. Which type answers when the program runs is not said.
- **Speed misses the target.** Repeated up to 2,000 files, an edit takes about 400 ms in cobra (938,000 lines), 336 ms in gin (519,000) and 281 ms in bbolt (426,000). The target is 100 ms.

**What uses what in Kotlin (RB-04, RB-06).** Measured on 28 December 2026 against JetBrains’ Kotlin 2.1.10 compiler, using its 1.9 language setting and Java integration. [All numbers, source file lists and dependency versions](results/2026-12-28-kotlin.json). These are JVM and common production sources, including Java alongside Kotlin; tests and platform-specific sources outside the JVM are excluded. No project code is run.

| Project | Files | Between types and functions: precision / recall | With fields and methods: precision / recall |
|---|---:|---:|---:|
| clikt `2abee89` | 73 | 99.71 / 99.90 | 99.87 / 99.91 |
| kotlinpoet `eddf56c` | 67 | 99.18 / 98.17 | 99.60 / 99.09 |
| moshi `fda59ac` | 66 | 98.57 / 98.98 | 99.65 / 99.26 |
| javalin `8718275` | 180 | 99.84 / 99.84 | 99.74 / 99.55 |
| mockk `4c9e6a1` | 192 | 98.22 / 97.95 | 98.92 / 98.41 |
| detekt `c9d29ce` | 632 | 98.60 / 99.78 | 97.99 / 99.57 |

- All six projects were used to find and fix mistakes, so the table is not an unseen test. Three were first measured with the rules frozen, before anything was changed for them. With fields and methods, that gave 99.6 / 99.3 for javalin, 98.8 / 98.2 for mockk and 97.9 / 96.5 for detekt. In detekt, one mistake caused 245 of the 302 uses that were missed.
- The compiler was given external jars, but some dependencies and generated code remain missing. References it cannot resolve are omitted; detekt has 4,544 such names. The results do not measure complete application builds.
- Java-to-Kotlin and Kotlin-to-Java uses count. Java-to-Java uses are checked separately by the Java benchmark. Kotlin scripts (`.kts`) are still read as text.
- **Speed misses the target.** Repeated up to 2,000 files, an edit takes 386 ms in moshi (410,000 lines), 347 ms in mockk (271,000) and 331 ms in javalin (154,000). The target is 100 ms.

To reproduce, check out the commits and copy the listed source files into a source folder for each project, preserving paths. Set `KOTLINC` to the Kotlin compiler’s `lib` folder, `JAVA` to a JDK 17 executable, and `JARS` to the listed external jars separated by the platform’s classpath delimiter. Run `npm run benchmark:classes -- <source folder>` to build the judge and compare its output, or pass `<source folder>=<saved truth.tsv>` to reuse a saved reference result.

**What uses what in Dart and Flutter (RB-04, RB-06).** Measured on 29 December 2026 against Dart's own analysis server (Dart 3.10, and 3.14 for xml). [All numbers](results/2026-12-29-dart.json). The `lib` folders of eleven public packages, 1,221 files. riverpod, go_router and livekit_client are used in Flutter apps. No project code is run.

| Package | Files | Between types and functions: precision / recall | With fields and methods: precision / recall |
|---|---:|---:|---:|
| args 2.7.0 | 12 | 100.00 / 100.00 | 99.79 / 100.00 |
| collection 1.19.1 | 29 | 100.00 / 100.00 | 99.66 / 99.89 |
| shelf 1.4.3 | 20 | 100.00 / 100.00 | 99.33 / 100.00 |
| http 1.6.0 | 27 | 100.00 / 100.00 | 100.00 / 100.00 |
| riverpod 3.3.2 | 54 | 100.00 / 99.92 | 99.94 / 99.94 |
| go_router 12.1.3 | 20 | 100.00 / 100.00 | 99.93 / 99.93 |
| xml 7.1.0 | 172 | 99.98 / 99.70 | 99.83 / 99.65 |
| dart_style 3.1.14 (unseen) | 82 | 100.00 / 98.61 | 99.89 / 99.24 |
| livekit_client 2.14.0 (unseen) | 159 | 99.96 / 99.13 | 99.99 / 99.48 |
| image 4.13.1 (unseen) | 398 | 100.00 / 100.00 | 99.92 / 99.93 |
| pointycastle 4.0.0 (unseen) | 248 | 100.00 / 100.00 | 99.20 / 99.99 |

- Seven were used to find and fix mistakes. The four marked as unseen were measured once, with the rules frozen.
- xml was meant to be unseen as well, and showed a gap: it uses the short constructors of Dart 3.13 (`new name(…)`), and 14 of its files could not be read. That is fixed, so it counts as used for fixing.
- Most of what is missed in dart_style and livekit_client is an extension on a type from another package. Revim reads the project, not the packages it depends on.
- Generated files (`.g.dart`, `.freezed.dart`, `.pb.dart` and the like) are left out, as they are on the map.
- **Speed misses the target.** Repeated up to 2,000 files, an edit takes 472 ms in riverpod (497,000 lines) and 345 ms in livekit_client (430,000). The target is 100 ms.

To reproduce, download the packages from pub.dev, fetch their dependencies, set `DART_SDK` to a Dart SDK folder (in Flutter it is `bin/cache/dart-sdk`) and run `npm run benchmark:classes -- <package folder>`.

**What uses what in Rust (RB-04, RB-06).** Measured on 29 December 2026 against rust-analyzer 0.3.3170, with every feature switched on. [All numbers](results/2026-12-29-rust.json). The `src` folders of 19 public crates, 850 files. No project code is run: build scripts and procedural macros stay off.

| Crate | Files | Between types and functions: precision / recall | With fields and methods: precision / recall |
|---|---:|---:|---:|
| semver 1.0.26 | 10 | 100.00 / 100.00 | 100.00 / 100.00 |
| bytes 1.12.2 | 19 | 100.00 / 100.00 | 98.46 / 99.74 |
| anyhow 1.0.98 | 13 | 100.00 / 95.51 | 100.00 / 98.23 |
| base64 0.23.1 | 22 | 99.87 / 100.00 | 99.94 / 100.00 |
| toml_edit 0.22.27 | 44 | 99.90 / 97.75 | 99.97 / 97.28 |
| axum 0.8.9 | 58 | 99.30 / 97.86 | 99.58 / 96.86 |
| axum-core 0.5.6 | 18 | 99.13 / 97.42 | 99.53 / 98.13 |
| tracing-subscriber 0.3.23 | 40 | 99.60 / 98.43 | 99.39 / 96.80 |
| regex-syntax 0.8.11 | 33 | 100.00 / 100.00 | 100.00 / 99.97 |
| quinn-proto 0.11.19 | 52 | 99.60 / 98.86 | 99.90 / 98.95 |
| tower 0.5.3 | 101 | 97.84 / 99.45 | 98.83 / 98.96 |
| url 2.5.8 (checked) | 7 | 100.00 / 99.38 | 100.00 / 99.91 |
| http 1.5.0 (checked) | 21 | 99.83 / 99.50 | 99.81 / 98.87 |
| indexmap 2.14.2 (checked) | 27 | 99.82 / 99.13 | 99.97 / 98.65 |
| serde_json 1.0.157 (checked) | 38 | 100.00 / 99.60 | 100.00 / 97.89 |
| clap_builder 4.5.42 (checked) | 56 | 98.38 / 99.67 | 99.58 / 99.35 |
| hyper 1.12.0 (unseen) | 64 | 99.85 / 98.82 | 99.84 / 99.09 |
| rustls 0.23.49 (unseen) | 108 | 99.86 / 98.76 | 99.90 / 99.30 |
| time 0.3.55 (unseen) | 119 | 99.85 / 98.02 | 99.76 / 96.18 |

- Eleven were used to find and fix mistakes. The three marked as unseen were measured once, after the last change of a rule.
- The five marked as checked were first measured with frozen rules, together with tower. Tower showed two missing rules: a method of a trait only counts where the trait is in scope, and only a type that says so can be called. After that fix the five were measured again. None of their own mistakes was corrected.
- In the cases looked at, two things are missed most: code that a macro writes, and values that come back from other crates. Revim reads what is given to a macro, not what comes out of it, and reads the project, not the crates it depends on. In bytes, the wrong uses come from methods that a macro writes.
- What rust-analyzer cannot follow itself, or leaves out of its build, is not counted for or against Revim.
- **Speed misses the target.** Repeated up to 2,000 files, an edit takes 925 ms in rustls (923,000 lines) and 1,056 ms in quinn-proto (1,201,000). The target is 100 ms.

To reproduce, download the crates from crates.io, run `cargo fetch` in each, set `RUST_ANALYZER` to the rust-analyzer program and `RUST_SRC` to the `library` folder of the Rust sources, and run `npm run benchmark:classes -- <crate folder>`.

**Which change was made (RB-06).** A script made 6,528 small random changes in eight public projects, one at a time, so the right answer is known. A change counts as named when Revim shows the old and the new text together. Measured with `npm run benchmark:changes`. [All numbers](results/2026-12-28-changes.json).

| Change | Tried | Named | Before this work |
|---|---:|---:|---:|
| Numbers, texts and switches in code | 2,400 | 100.0% | 99.9% |
| A condition: `<` or `<=`, `&&` or `\|\|` | 800 | 100.0% | 100.0% |
| `await` taken away | 786 | 100.0% | 100.0% |
| A check in a test that became weaker | 700 | 100.0% | 0.0% |
| A value in JSON | 1,199 | 99.8% | 0.0% |
| A value in YAML | 643 | 100.0% | 13.3% |

- The 2 that are missing were reported, but the text was too long to show the changed place.
- 728 files were written again with other spacing and quotes. None was reported as changed.
- The projects are in TypeScript. Seven of the eight were used while fixing mistakes. zustand was not, and there 803 of 804 were named.
- These are single small changes. Several at once, or a function written anew, are harder and were not measured.
- Of 33 [written examples](../scripts/bench/changes.json) in 12 languages and formats, all are named now, and 30 were before. They were written by the same project that wrote the analyzer. Of 11 rewrites that change nothing, 1 is still reported: a renamed local variable.

**Notes that are out of date (RB-09).** Facts and failed attempts were noted about every file of the same eight projects. Then one definition was changed at a time, 280 in all. TypeScript's checker says which files use it. [All numbers](results/2026-12-28-memory.json), measured with `npm run benchmark:memory`.

| What should happen | Result |
|---|---:|
| A note about code that changed, or that uses it, is no longer given to agents | 10,010 of 10,010, 100% |
| A note about other code still counts | 77,780 of 78,390, 99.2% |
| A comment is added, so every note still counts | 11,050 of 11,050, 100% |
| The file is deleted, so its note no longer counts | 70 of 70, 100% |

- This says that Revim notices changed code. Whether a note was true when it was written, only a person can say.
- A note that depends on something outside the code it names, such as a settings file, a package version or a server, does not go out of date by itself.
- TypeScript only. In languages without a reader for uses, only a change in the file itself is noticed.

## Unused code and circles

Measured on 28 December 2026 with `npm run benchmark:inspect` on the same five projects (part of RB-14). [All numbers](results/2026-12-28-inspection.json). The TypeScript compiler gives the right answers.

| What Revim reports | Right | Missed |
|---|---:|---:|
| Code inside a file that nothing uses | 2 of 2 | 0 |
| An export that no file in the project uses | 16 of 16 | Not measured |
| Files that import each other in a circle | 6 of 6 | 0 |

- The numbers are small, because these projects are well kept. They do not support a percentage for other projects.
- 50 files (ky 21, hono 26, zod 3) hold imports the checker could not follow, so it did not judge them completely.
- Repeated code, found 12 times in hono and zod, was not judged by anything independent.
- TypeScript only. Security problems are not looked for.

## Where a project starts

Measured on 29 December 2026 with `npm run benchmark:starts` on 24 public projects in JavaScript, Python, Rust, Go and Java. Revim's starts are compared with `cargo metadata`, `go list`, Python's module finder and Node's own resolution. None of them runs the project.

| | Starts |
|---|---:|
| Found by both | 196 of 196 |
| Named by Revim and not confirmed | 0 |

- These numbers come after repairs. All 24 projects informed them, so they do not predict the result on others. Faults found on the way: a command in a folder of `src/bin`, a sample program inside a Go text, and Python packages that are only a library.
- 65 of the starts are from ruff and 61 from axum, which have many small crates.
- For `package.json`, only the main file of a package is compared, not each extra one it offers. Main functions in Java, Kotlin, C#, C and Swift, and web applications, have no such tool here and were only tested with small samples.
- Whether the explanation built on this helps a person was not measured.

## Reviewing a change

Measured on 29 December 2026 with `node scripts/bench/review.mjs <folder with projects>`. One fault is put into a real file by a plain text edit, and the review has to name it within two lines. The seven projects are axios, click, gin, httpx, javalin, koa and mini-redis. The rules were written and tuned on other projects.

| Fault put in | Named |
|---|---:|
| A check with its refusal removed | 37 of 38 |
| The handling of an error removed | 37 of 37 |
| A warning silenced | 59 of 60 |
| "And" turned into "or" in a rule about access | 3 of 5 |

On ten projects that did inform the rules, the last one was named 31 of 42 times. Rules about access are recognized by their words, so one that says it in other words is missed.

**Noise.** The same review of 495 real commits, 175 of them from the seven projects above, gave 44 findings in 32 commits and nothing in 463. None was put under "Look at this first". Before the last repair there were more: `click` had moved its tests to other files, and 26 findings called the old files weaker. That repair was made after seeing those commits.

- Real commits come with no list of their faults. Nobody knows what the review missed there, and whether a finding deserved a look was judged only by the author of the rules.
- Switched off protections, changed money figures and new packages were tested with small samples only.
- The faults are simple. An agent that takes out a check while it rewrites the function around it is harder to catch.

## Where a change comes out

Measured on 30 December 2026 with `node scripts/bench/outlets.mjs <project folders>`. The question: at which routes does a definition come out? The answer comes from TypeScript's checker, Python's parser, the Java compiler or Go's type checker, followed from the code that answers each route. Each pair of a definition and a route counts once. Where the judge had nothing to compare, the project is left out: two TypeScript projects that keep their handlers in classes.

Projects that were never used to write this:

| Project | Routes read | Pairs | "Comes out at", of them right | "Could", of them right |
|---|---:|---:|---:|---:|
| fief-dev/fief (Python) | 102 of 102 | 9,432 | 6,579, 6,072 | 3,572, 3,360 |
| open-webui/open-webui (Python) | 816 of 816 | 693,335 | 184,581, 184,320 | 1,109,948, 483,316 |
| getmaxun/maxun (TypeScript) | 97 of 97 | 8,940 | 2,404, 2,404 | 12,191, 6,536 |
| gogs/gogs (Go) | 121 of 121 | 26,700 | 26,700, 26,700 | 0 |
| in28minutes/spring-boot-examples (Java) | 73 of 74 | 193 | 262, 184 | 0 |
| sivaprasadreddy/spring-boot-microservices-course (Java) | 14 of 14 | 184 | 201, 184 | 0 |

- **This is not a first look.** The runs found four faults, which were repaired before these numbers: memory ran out on open-webui, one route ran into the next when a text held a quote (122 false pairs in maxun), one part of an object was taken for all of it, and routes with an empty path, `f.Get("", …)` in Gogs, were first not read (16 of 121) and then partly tied to the code of a later route. The benchmark itself had made that last fault hard to see, because it counted all routes of a file with the same address as one. It now does so only when they also have the same handler.
- **"Could" is right about half of the time** where much goes through shared objects (44% in open-webui, 54% in maxun). It is a hint and is worded as one.
- **In Java the judge knows less than Revim**, because the libraries are not there to give it types. Of 118 pairs that it does not have, in four projects, the source itself names every step in 114. In fief, the routers state the checks that they depend on, and the judge does not count those.
- The judge counts a class in TypeScript and Python as one definition, so it cannot tell whether the right method was meant.

On the first ten projects, which did inform the rules in part, every certain pair was right in Netflix/dispatch (25,659 of 32,261 pairs, and 6,372 more as possible), eddycjy/go-gin-example, fastapi-users, greyli/albumy, macrozheng/mall-tiny, sqshq/piggymetrics and testdrivenio/fastapi-crud-async. One question takes 1.6 ms on average and 0.15 s at most in open-webui, with 816 routes. A review of 60 changed files there took 9.2 to 9.3 s in three of four runs and 10.7 s in one, against 8.9 to 9.1 s with the release before; peak memory was about the same, at most 609 and 601 MB. That review had only one finding, so it says little about a review with many.

What is not measured: requests from pages to routes, frameworks in other languages, and whether the answer helps a person.

## Work beyond the request

Measured on 30 December 2026 with `node scripts/bench/scope.mjs <git folders> --commits 15`, on the 14 projects named [below](#documents-that-a-change-left-behind). They were not used to write this rule, and it was not changed after this run. The message of a commit stands for the request. In "with another", the files of a later commit changed as well, and those are what Revim should name.

| What Revim knew | Changes | Unrelated work named | The commit's own files named by mistake |
|---|---:|---:|---:|
| The file that changed most, as if selected; with another commit | 210 | 79 (38%) | 10 |
| The same; the commit alone | 210 | | 8 (4%) |
| The message; with another commit | 210 | 26 (12%) | 3 |
| The message; the commit alone | 210 | | 2 (1%) |

On the 16 projects that did inform the rule, it named 109 of 239 with a selected file and 45 of 239 with the message.

- Most unrelated work is missed. Two commits of one project often touch files that use each other, and then the map does connect them. In caddyserver/certmagic, with nearly all code in one Go package, it named none of 15.
- A message named something on the map that had also changed in 131 of 210 commits. For the others Revim says that it cannot tell.
- The mistakes are mostly one change across the whole project: a formatter, an older version of a language that is no longer supported, a new way to make releases.
- Commit messages are not requests, and a real agent's extra work may look different from another commit. Neither was tested.

## Documents that a change left behind

Measured on 30 December 2026 with `node scripts/bench/documents.mjs <git folders> --commits 60`. The answer comes from the authors of 14 projects that were not used to write the rules: caddyserver/certmagic, casey/just, encode/starlette, expressjs/cors, go-chi/chi, labstack/echo, pallets/jinja, pytest-dev/pluggy, python-poetry/poetry-core, sharkdp/hyperfine, sindresorhus/got, tj/commander.js, yargs/yargs and BurntSushi/xsv.

| Question | Commits | Reported | Corrected by the authors |
|---|---:|---:|---|
| **Put back.** A commit changed code and documents. Its documents are put back to how they were | 603 | 26 | 24 in the same commit, 2 in a later one |
| **As it was.** Every commit that changed code, with its documents as they were | 840 | 0 | |

On 16 other projects, which did inform the rules, 16 sentences were reported in the second way while the rules were being written, and 11 of them were corrected later. In httpx, one renamed file had broken seven links.

- The first run on the 14 projects gave two false reports: a private field in JavaScript was taken for a comment, and the word "name" for a value. Both were repaired, so the table is not a first look at those two projects.
- It says how often a report is right and not how much is missed. Most lines that authors changed were additions or better wording, where nothing had become wrong, and nobody has sorted the rest by hand.
- Few commits have a finding. In these projects the documents name little of what changes.
- A line counts as corrected when it reads differently later. It may have been changed for another reason.

## Agents with and without Revim

**Prepared, not run (RB-10).** Nothing here says yet that Revim makes an agent better. `npm run benchmark:agents -- <TypeScript projects>` lists the questions and the highest price. With `--pay <USD>` it runs them with Claude Code, and stops before that amount could be passed.

- The question is always: which files does a change to this definition reach? TypeScript's checker knows the answer.
- Both sides get the same words, model, budget and files. One of them can also ask Revim. Neither can change anything or run commands.
- Settings, hooks and other servers of the computer are left out. The order alternates, and every question is asked more than once.
- Counted are right and missing files, price, time and turns. Failed runs count as wrong.
- It measures one kind of question, the one Revim is built for. Whether an agent then writes better code needs tasks with hidden tests, which are not prepared yet.

## Compared with GitNexus and Serena

Measured on 28 December 2026 on one Apple M2 with 8 GB. [All numbers](results/2026-12-28-comparison.json). One question was asked: **which other files use this top-level definition?** TypeScript's own type checker gives the right answers. Every tool was asked about the same 300 random definitions of each project, or all of them where there are fewer.

Each cell is precision / recall in percent.

| Project | Files | Revim | GitNexus 1.6.12 | Serena 2.1.0 |
|---|---:|---:|---:|---:|
| unstorage `5781aae` | 94 | 100.0 / 100.0 | 100.0 / 54.9 | 100.0 / 84.4 |
| valtio `1ba9a31` | 116 | 100.0 / 100.0 | 83.7 / 84.7 | 96.3 / 94.0 |
| zustand `599b8d2` | 34 | 100.0 / 100.0 | 100.0 / 12.9 | 100.0 / 92.5 |
| ky `253f297` | 99 | 98.9 / 100.0 | 100.0 / 46.7 | 100.0 / 44.1 |
| jotai `40d93a0` | 109 | 100.0 / 100.0 | 100.0 / 62.9 | 100.0 / 91.5 |
| h3 `238aa8a` | 188 | 99.4 / 100.0 | 99.3 / 44.4 | 85.2 / 100.0 |
| hono `e0073a7` | 415 | 100.0 / 100.0 | 75.4 / 46.8 | 98.8 / 79.5 |
| zod `b500a2e` | 515 | 100.0 / 98.3 | 39.5 / 24.3 | 99.7 / 88.3 |

Functions and classes only, without types and constants:

| Project | Right answers | Revim | GitNexus 1.6.12 | Serena 2.1.0 |
|---|---:|---:|---:|---:|
| unstorage | 152 | 100.0 / 100.0 | 100.0 / 98.7 | 100.0 / 100.0 |
| valtio | 219 | 100.0 / 100.0 | 100.0 / 92.7 | 100.0 / 93.2 |
| zustand | 9 | 100.0 / 100.0 | 100.0 / 88.9 | 100.0 / 100.0 |
| ky | 108 | 99.1 / 100.0 | 100.0 / 61.1 | 100.0 / 19.4 |
| jotai | 216 | 100.0 / 100.0 | 100.0 / 90.7 | 100.0 / 88.4 |
| h3 | 155 | 100.0 / 100.0 | 100.0 / 94.8 | 99.4 / 100.0 |
| hono | 29 | 100.0 / 100.0 | 100.0 / 65.5 | 100.0 / 82.8 |
| zod | 281 | 100.0 / 97.9 | 100.0 / 32.0 | 99.6 / 83.6 |

**This does not say which tool is better.** It is one question, and Revim has advantages here:

- Revim was improved on six of these projects, with the same judge. Only unstorage and valtio were new to it. Both are small.
- GitNexus records almost no uses of types, and its own `impact` command says so. The second table is the fairer one for it. It also groups code and works out flows, which was not compared.
- Serena asks a language server, which follows the project's own settings. In ky the tests are outside those settings, which explains most of what it missed there. The packages the projects depend on were not installed, and with them Serena may find more.
- Serena also follows methods on objects, renames and edits code. None of that was compared. Some of its extra answers in h3 come from names taken out of an object, where the direction of the use is a matter of definition.
- Links that Revim marks "could also be used by" are left out of its scores. With them its recall is 100% in all eight projects, and its precision falls most in zod (34.7%), h3 (56.7%) and valtio (57.3%).
- A file that only imports or passes on a name counts neither for nor against any tool.

**Time and space**, one run each. Serena keeps a language server running and was asked one question at a time: its median answer took 0.11 to 0.33 seconds.

| Project | Revim, first reading | GitNexus, first reading | Revim, stored | GitNexus, stored |
|---|---:|---:|---:|---:|
| zustand | 0.4 s, 179 MB | 8.4 s, 842 MB | 0.2 MB | 30 MB |
| ky | 0.6 s, 216 MB | 12.0 s, 1,093 MB | 0.3 MB | 51 MB |
| jotai | 0.5 s, 184 MB | 9.4 s, 875 MB | 0.5 MB | 46 MB |
| h3 | 0.8 s, 215 MB | 20.4 s, 754 MB | 0.7 MB | 75 MB |
| hono | 1.2 s, 264 MB | 21.3 s, 861 MB | 1.5 MB | 114 MB |
| zod | 1.5 s, 316 MB | 19.0 s, 1,139 MB | 1.4 MB | 144 MB |

GitNexus ran without its text search. The two do not store the same things, so the times and sizes describe them and do not rank them.

GitNexus is under the PolyForm Noncommercial licence 1.0.0 and Serena under GPL-3.0-or-later. Both were installed separately for this measurement. No code of either is in Revim.

## Reproduce

From the repository root after installing the project's dependencies:

```sh
npm run benchmark
npm run benchmark:accuracy -- path/to/project another/project
npm run benchmark:inspect -- path/to/project another/project
npm run benchmark:python -- path/to/package
npm run benchmark:changes -- path/to/project
npm run benchmark:memory -- path/to/project
npm run benchmark:starts -- path/to/project another/project   # after revim scan
```

For the comparison, install the other tools yourself, read their licences, and use a separate folder:

```sh
node scripts/bench/others/truth.mjs path/to/project results/project.json
python scripts/bench/others/serena_uses.py path/to/serena path/to/project questions.json results/serena-project.json
node scripts/bench/others/compare.mjs results project
```

`questions.json` holds the `definitions` to ask about. GitNexus is read from `results/gn-project.json`, the answer of its `cypher` command with the type, confidence, source file, target file and target name of every link.

See the [development record](../docs/DEVELOPMENT.md) for the existing command. Record commit, hardware, OS, runtime, dependency versions, fixture, repetitions, raw samples, failures and analysis coverage. Keep historical results separate.

## Competitor evaluation queue

Only [one question](#compared-with-gitnexus-and-serena) has been compared so far, with GitNexus and Serena. Everything else in this table is **not run**. These are candidate tools, not claims of feature parity or verified current capabilities.

| Track | Candidates | Evaluation |
|---|---|---|
| Architecture and semantic analysis | CodeBoarding, GitNexus, ArchiCode, Sourcegraph, DeepWiki | Ground-truth nodes/edges, call and data flow, change impact, time and memory |
| Context retrieval | Serena, GitNexus, native agent search | Precision/recall, tokens, latency, task correctness |
| Code review and quality | CodeRabbit, SonarQube, language-native analyzers | Known defects, false positives, remediation and tests |
| Observability | Langfuse, AgentPulse, OpenTelemetry-based tools | Trace completeness, attribution, cost, overhead, redaction |
| Agent collaboration | LangGraph, CrewAI, native Claude Code/Codex, manual handoffs | One, two and multiple agents; task success, cost, coordination and conflicts |
| Memory | Mem0, Graphiti, conversation history, vector-only and graph-only baselines | Recall, stale facts, cross-agent continuity, poisoning and isolation |
| Intent and verification | GitHub Spec Kit, native Git/VS Code workflows | Requirements, hidden tests, evidence invalidation |
| Human understanding | Source browsing, Git diff, ordinary diagrams | Accuracy, time, confidence calibration, onboarding |

Verify versions, licenses, interfaces and access before running. No copying competitor code without appropriate license compliance. Use the same task and comparable analysis depth; do not treat unsupported or inaccessible as a numeric zero.

## Benchmark tracks

| ID | Track | Primary metric |
|---|---|---|
| RB-01 | Cold indexing | Latency |
| RB-02 | Incremental indexing | Latency |
| RB-03 | Resources | Peak RSS, CPU, storage |
| RB-04 | Language intelligence | Precision and recall by capability |
| RB-05 | Architecture | Ground-truth relationships |
| RB-06 | Semantic values and logic | Detection and classification |
| RB-07 | Change impact | Affected entity precision/recall |
| RB-08 | Context retrieval | Recall@K, tokens, correctness |
| RB-09 | Memory | Valid recall, stale rejection |
| RB-10 | Single agent | Hidden test pass rate |
| RB-11 | Two agents | Quality, cost, handoffs |
| RB-12 | Multiple agents | Quality, cost, conflicts |
| RB-13 | Observability | Event capture and attribution |
| RB-14 | Quality | Defect detection precision/recall |
| RB-15 | Security | Unauthorized actions in defined tests |
| RB-16 | Verification | Requirement and evidence accuracy |
| RB-17 | Cost | Estimation error, total cost |
| RB-18 | Human comprehension | Correct answers, time |
| RB-19 | Scalability | Latency, memory, coverage |
| RB-20 | End-to-end | Task correctness, regressions, human effort |

## Controlled semantic fixtures

Change a commission from 5% to 8%, authorization AND to OR, session expiry from one hour to 24 hours, database constraints, API types, retry limits, rounding, async ordering, game damage, learning rate, design tokens and test assertions. Include equivalent refactors and unchanged public signatures. Independently label affected entities, behavior and tests. Measure false positives as well as misses. Most of these are now in [changes.json](../scripts/bench/changes.json). Labels by someone outside the project, affected entities and async tests are still missing.

## Proposed targets (not results)

| Metric | Target |
|---|---:|
| Incremental update on existing 2,000-file fixture | <100 ms |
| Supported semantic relationship precision | ≥95% |
| Supported semantic relationship recall | ≥90% |
| Controlled semantic change detection | ≥95% |
| Critical verification invalidation recall | ≥99% |
| Stale memory rejection | ≥95% |

## Fairness and reporting

Pin public project commits and tool versions. Use independently reviewed ground truth, compiler output and hidden tests. Separate static and runtime analysis, cold and warm runs, and different hardware. Compare identical agent/model versions and budgets where possible; report deviations. Test one agent, two agents (same or different providers), and larger teams at equal total budget as well as equal per-agent budget. Report raw results, uncertainty, failures and limitations; no aggregate ranking without transparent weights. Human studies require consenting real participants. Paid runs and private repositories require authorization. Security tests run only in disposable authorized environments.

The current implementation status is tracked in the [completion ledger](../docs/COMPLETION-LEDGER.md). Tracks RB-01, RB-02 and parts of RB-04, RB-06, RB-07, RB-09, RB-14 and RB-16 have results. The others have not been run.
