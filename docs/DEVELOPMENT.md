# Development record

Last updated 2026-12-26.

## Current milestone: from goal to code

| Deliverable | Checked by |
|---|---|
| Vision, requirements and acceptance criteria | Core tests; the host test types a goal and a requirement with the keyboard |
| Links from requirements to code | Host test links the selected part |
| Missing, unverified and out-of-date markers | Core tests for all eight states; host test changes an import and sees "Check again" |
| Only a person approves or confirms | Core and MCP tests try it as an agent and are refused |
| SQL, browser requests and table access | Seven analyzer tests, partly on `examples/social-app` |
| Computer inventory | CLI and MCP tests; run on one Mac |
| Goal and gaps for agents | MCP tests; `revim gaps` |
| Costs with source and date | Core, format and MCP tests; `revim costs`; a VS Code window test |
| Cost totals, exact and with what was left out | Core and MCP tests; `revim costs`; a VS Code window test |
| What uses what in Python | Analyzer tests; compared with Python's own parser on four packages with 2,351 files |
| What uses what in Java | Analyzer tests; compared with the Java compiler on five projects with 275 files |
| What uses what in C# | Analyzer tests; compared with Microsoft's compiler on five projects with 364 files |
| What uses what in Kotlin | Analyzer tests; compared with JetBrains’ compiler on six projects with 1,210 files, including Java alongside Kotlin |
| What uses what in Rust | Analyzer tests; compared with rust-analyzer on 19 crates with 850 files, three of them unseen. 345 published crates (8,646 files) were read without a failure; one file, broken on purpose, is refused |
| What uses what in Dart | Analyzer tests; compared with Dart's own analysis server on eleven packages with 1,221 files, three of them for Flutter |
| What uses what in Go | Analyzer tests; compared with Go's own type checker on five projects with 463 files |
| One agent writes, another session reviews and can send the work back | Harness tests with a stand-in agent; one small real run of Claude Code on 28 December 2026, which passed the review at the first try and stopped at the person's decision. Work sent back has only been tried with the stand-in |
| New versions and security notices of tools | Tests with a pretend GitHub, and one real question to GitHub |
| Notes that stop counting when their code changes | Core, format, analyzer and MCP tests; `revim memory`; a VS Code window test that changes a used file |
| Unused code, circular imports, repeated code | Analyzer and MCP tests; `revim inspect`; compared with the TypeScript compiler on five projects; a VS Code window test |
| What Claude Code did, and a comparison of the code before and after | Core and extension tests; a VS Code window test with a stand-in agent; two small real runs of Claude Code 2.1.358 in a VS Code window on 28 December 2026. Tokens, cost, turns and permissions matched its own messages. In one a command was refused and nothing changed; in the other it corrected a value, and Revim named the old and new one |
| Master specification and portal | `npm run docs:check`; opened in Chrome without network |

## First milestone: feature-first exploration

All 15 deliverables are implemented. The table says how each was checked, because working code is not proof that people understand the result.

| Deliverable | Checked by |
|---|---|
| Feature-first overview | Analyzer tests; screenshots of this repository |
| Original icon system | Uniqueness test; catalog viewed at 16 to 32 px |
| Native `.revim` branding | Seen in the VS Code Explorer, tab and Activity Bar |
| Node design | Screenshots: dark, light, high contrast, 1440 to 520 px |
| Nested navigation | View tests; used in VS Code |
| Typed connections | View tests; connection inspector viewed |
| Collapsible descriptions, collapsible inspector | Used in the HTML export and VS Code |
| Source navigation | Source preview viewed in VS Code; path tests |
| Live synchronization | VS Code host test; add and remove timed by script |
| Visual history | History tests; recorded live changes in VS Code |
| Explanation protocol | Core tests: every built-in answer validates |
| Host-independent core and editor | Same editor runs in VS Code and as a static page |
| Extensible domain types | Format tests with `notebook:cell` |
| Revim's own architecture document | `architecture.revim` validates |

## Second milestone: agents, your own AI, and the recorded limitations

| Deliverable | Checked by |
|---|---|
| Agent access over MCP | Child-process tests with both protocol versions, traversal, links, stale edits, undo; Claude Code 2.1.337 reports "Connected"; Codex 0.166.0 and Gemini CLI accepted the configuration |
| Agent edits appear live | Host test: an edit from another process shows on the open canvas |
| Your own AI | Tests against local stand-in servers for the OpenAI format and Claude; the whole flow used in an installed copy with a stand-in model |
| Over 100 languages and formats | One sample project each, a test that no level is claimed without a sample, and hostile text for every reader. Read once by hand, as text only: before C#, C/C++, PHP, Ruby and Rust got the readers they have now: Tokio, rustls, syn, Homebrew, Plug, Slim, Dapper, xmonad, PicoRV32, Ring, DataStructures.jl, Fortran stdlib, llm.c, Cowboy, os-lib, Sinatra, Pinia, Zap, terraform-aws-vpc, OpenZeppelin, Lean batteries and the Gleam standard library |
| Readers of C#, C/C++, PHP, Ruby, Rust | Analyzer tests. Rust was also run on four published crates and Ruby on Homebrew (2,085 files in 1.2 seconds). PHP has not been run on a real project |
| Dart, Swift, missing languages, generated files, reasons for unconnected files | Analyzer tests; one private Flutter and Next.js project with about 1,800 source files scanned |
| Python, Go, Java, Kotlin, routes, `extends` | Analyzer tests; Python standard library scanned |
| Renames keep layout, name and group | Analyzer tests |
| Undo survives live updates | Core tests; host test |
| Parts outside a narrow window are announced | Seen in VS Code at 820 px |
| Setup while VS Code is open, without a reload | Reproduced the blank map when files of the same version were replaced; fixed with a version for each setup. Tried by hand on macOS as a first install, over 0.1.0 with a map open, and twice in a row |
| First map on a new profile opens as a map | Reproduced and fixed in an installed copy |

## Commands

| Command | Use |
|---|---|
| `npm run check` | Build and run every unit test |
| `npm run test:host` | Integration test in the VS Code installed on this computer |
| `npm run benchmark` | Indexing times on generated projects |
| `npm run benchmark:accuracy -- <folders>` | What Revim says uses what, against TypeScript's own type checker |
| `scripts/bench/others/` | The same question asked of other tools. [How to run it](../benchmarks/README.md#reproduce) |
| `npm run docs`, `npm run docs:check` | Build the master artifact, or check that it is current |
| `npm run assets` | Rebuild icons, artwork, manifest and catalog (PNG files need Chrome) |
| `npm run setup [folder]` | Build, install into VS Code, map the folder and open it |
| `npm run package:vsix` | Build the installable extension |

Press `F5` in VS Code to open a development window.

## Test results, 2026-12-26

- Unit tests: 106 passed, 0 failed (core 32, format 8, editor 10, analyzer 38, extension, CLI and agent 18).
- Host test in VS Code 1.150.0: 15 of 15 checks passed, in two windows at the same time, 22 seconds.
- While the host test was still one long window, it stopped without an error in three runs. The cause was not found. It has not happened since the split, and every call to the canvas now has a time limit.
- `npm audit --omit=dev`: 0 known vulnerabilities.

## Benchmark, 2026-12-26

Apple M2, Node 22.13.1, median of 3 runs. The projects are generated: 40 functions and up to 3 local imports per file. "Update" is one changed file, before merging.

| Files | Nodes | Connections | Analyze | Update | Merge | Read | Document |
|---|---|---|---|---|---|---|---|
| 100 | 120 | 277 | 39 ms | 4 ms | 2 ms | 1 ms | 0.3 MB |
| 500 | 552 | 1,500 | 149 ms | 25 ms | 11 ms | 6 ms | 1.8 MB |
| 2,000 | 2,200 | 6,111 | 765 ms | 276 ms | 51 ms | 22 ms | 7.3 MB |

Real code, one run each, before SQL and request reading were added, including reading and writing files:

| Project | Files | Imports | Time | Peak memory | Document |
|---|---|---|---|---|---|
| Python 3.12 standard library | 1,791 | 10,891 | 2.4 s | 352 MB | 7.9 MB |
| Anthropic TypeScript SDK | 475 | 2,565 | 0.7 s | 189 MB | 2.4 MB |

Frame rate while dragging has not been measured.

## Known issues

- TypeScript and JavaScript use the TypeScript compiler. Python has its own reader for statements and names, not for types. Go, Kotlin (.kt), Dart and Rust have their own parsers and type indexes. Java and C# have readers for declarations, statements and types. The other languages are read as text, to the level in [LANGUAGES.md](LANGUAGES.md).
- In Dart, table names are found when written in the call or in a constant of the same file, and nested `GoRoute` paths are listed without their parent.
- PHP and Swift files that use each other within one package without an import are not connected. Go blank imports are skipped.
- Tables and routes whose names are built at run time are not linked. SQL views, functions and triggers are not read.
- Route prefixes added in another file, such as a mounted Express router, are not included.
- History shows a rename as one part removed and one added, although the map keeps its layout.
- Removal of keys and passwords from text sent to an AI works by pattern and can miss some.

## Technical debt

- An update parses only changed files but rebuilds the whole graph. The [current times](../benchmarks/README.md) are kept with the benchmarks.
- Documents take about 3.7 KB per file on generated projects and 4.5 KB on the Python library.
- The extension and the command line each bundle the TypeScript compiler, which makes the package 2.4 MB.

## Not verified

- Screen readers. Labels, keyboard use and a text outline exist, but nobody has tested them with one.
- Comprehension. No study has been run, so no claim is made that people understand code faster.
- Windows and Linux by hand. Unit tests pass on both in CI, and the VS Code window test passes on Linux. The window test has not run on Windows, and `npm run setup` has not run on either. Remote and web versions of VS Code are untested.
- Answers from a real model through the question box. Only stand-in servers were called. Claude Code did one small real task in the chat.
- A full session in which a real agent decides to use the tools.

## Next actions

See [ROADMAP.md](ROADMAP.md#next-in-this-order).
