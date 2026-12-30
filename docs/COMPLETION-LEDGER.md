# Completion ledger

Status on 2026-12-30. One row for each part of the completion plan. "Automated" means tests in this repository. "In VS Code" means a real VS Code window was driven by the host test or by hand.

| State | Meaning |
|---|---|
| Verified | It works, and a test or a real window showed it |
| Stand-in | It works against a substitute for the real service or program. The real one has not been tried |
| Partial | Part of it works. The last column says what is missing |
| Not built | Nothing usable exists |

## Seeing and understanding

| ID | Requirement | State | Where | Evidence | Missing or limited |
|---|---|---|---|---|---|
| L01 | Say what changed as statements about the product | Verified | `packages/core/src/changes.ts` | Automated, in VS Code | Docker, workflow, infrastructure and other formats Revim reads are compared. Plain data files such as JSON and YAML settings are not |
| L56 | Explain a whole project to someone new to it | Verified | `packages/core/src/project.ts`, `packages/analyzer/src/starts.ts` | Automated, in VS Code, and starts [compared](../benchmarks/README.md#where-a-project-starts) with the tools of each language on 24 projects | Whether it helps people was not tested. It cannot say why a part exists unless the project does. `setup.cfg` and `setup.py` are not read for commands |
| L02 | Changes only, side by side, affected parts, expandable areas | Verified | `packages/editor/src/work.ts`, `editor.ts` | In VS Code, on a change of 48 files | Not measured on hundreds of changed files |
| L57 | Review a change independently of who made it, with place, evidence, possible effect and a way to check | Partial | `packages/core/src/review.ts`, `packages/core/src/setaside.ts`, `packages/analyzer/src/signals.ts` | Automated, in VS Code, RevimBreak S11 and S12, and [measured](../benchmarks/README.md#reviewing-a-change) with faults put into real code and on 495 real commits | Fixed rules only. Wrong logic, slower code, and needless complexity are not judged. A person can set a finding aside with a signed reason, in VS Code only. Money figures and switched off protections were tested with small samples only |
| L58 | Say which documents a change left behind | Partial | `packages/analyzer/src/documents.ts` | Automated, in VS Code, RevimBreak S13, and [measured](../benchmarks/README.md#documents-that-a-change-left-behind) on the history of 14 projects | Names, routes, options, files, npm commands and plain values only. A sentence that is wrong in other words, values in other units (`10 * 1024 * 1024` and "10 MB"), pictures and comments in code are not checked. Documents that were wrong before the change are not reported |
| L59 | Say which changes go beyond the request | Partial | `packages/core/src/scope.ts` | Automated, in VS Code, RevimBreak S14, and [measured](../benchmarks/README.md#work-beyond-the-request) on commits of 14 projects | Misses most: 38% of unrelated work was named with a selected file, 12% with a commit message alone. Extra work inside a file that belongs to the request, settings, tests and texts are not named. Only for a project in Git. One change across unconnected files is reported although it was asked for |
| L60 | Say at which routes and pages a changed rule, figure or removed check comes out, and the way there | Partial | `packages/analyzer/src/outlets.ts`, `uses.ts` | Automated, in VS Code, RevimBreak S15, and [measured](../benchmarks/README.md#where-a-change-comes-out) on 22 projects | Checks that run for every request (`app.use`, `before_request`, filters) are not followed. Handlers kept in a class in TypeScript are missed or only possible. Prefixes from other files are not shown. Not for PHP, Ruby and other languages whose uses are not followed. Commands and screens outside Next.js and Flutter are not named |
| L03 | Tie a request to the change it caused | Verified | `packages/cli/src/store.ts` | Automated | Only when the agent reports its task. Nothing is attributed by guessing |
| L50 | Keep the work of several agents apart, and lose none of it | Verified | `packages/cli/src/store.ts`, `lock.ts`, `apps/vscode-extension/src/save.ts` | Automated, and [RevimBreak](TESTING.md#revimbreak) with up to six agent processes at once. In VS Code, two agents, live updates and a person work on one map | On one computer. Agents that do not report a task are not seen. A map that a person edits as text is saved by VS Code without the lock. Where two change the same field, one of them counts |
| L51 | Point out a test that was made weaker | Verified | `packages/analyzer/src/checks.ts` | Automated, and no false alarm on 41 changed test files of this repository | Counts tests and assertions. Languages other than TypeScript and JavaScript are read as text |
| L52 | Show a forged approval as not verified | Verified | `packages/core/src/approvals.ts`, `packages/cli/src/signing.ts` | Automated, RevimBreak S02 and S06 to S08, and in VS Code | On macOS, with a stand-in for the system's keychain. An older approval can be put back. [All limits](THREAT-MODEL.md#signed-approvals) |
| L53 | Point out records of work that were changed outside Revim | Verified | `packages/cli/src/receipts.ts` | RevimBreak S03 and S09 | A program that may write in the home folder can change the receipts too. Findings and runs are not covered |
| L54 | Name changed code that no test reaches | Verified | `packages/core/src/changes.ts` | Automated, in VS Code, and compared with esbuild on this repository: none of 77 files listed wrongly | Follows imports. A test that starts the program is not seen |
| L55 | Say which changed lines ran, from a coverage report | Verified | `packages/core/src/coverage.ts` | Automated with a report made by Node, in VS Code, RevimBreak S10, and compared with diff-cover on 376 randomly edited Python files with 1,211 changed lines, without a difference | LCOV and Cobertura XML. The newest report of a file counts, so several reports have to be joined first. A line that ran may not be checked by any test |
| L04 | Show evidence as out of date when code changes, also when code that it uses in another file changes | Verified | `packages/core/src/vision.ts`, `findings.ts`, `packages/analyzer/src/uses.ts` | Automated, and [measured](../benchmarks/README.md#accuracy) on five projects against the TypeScript checker | Based on code digests, not on behaviour. Other files are followed for TypeScript and JavaScript only |
| L40 | Say what is different inside a file: which value, condition or calculation, and who uses it | Verified | `packages/analyzer/src/semantics.ts`, `packages/core/src/code.ts` | Automated, on 50 real commits of two projects, and [measured](../benchmarks/README.md#accuracy) on 44 written examples and 6,528 random changes in eight projects | TypeScript and JavaScript by their parser, JSON and YAML by the path to each value, other languages line by line. Users are known for TypeScript, JavaScript and Python. A renamed local variable looks like a change. Other settings formats, such as TOML, are not compared. It says what is different, not what it causes |
| L39 | Draw a Mend program from its compiler: calls, effects and broken promises, and what changed between two versions | Verified | `packages/core/src/programs.ts`, `packages/editor/src/hosts/program.ts` | Automated, with graphs written by Anvil. Seen in Chrome | One program at a time. Not part of a project map, and the VS Code extension does not start Anvil |
| L05 | Engineering Map beside the application map | Verified | `packages/core/src/tools.ts` | Automated, in VS Code | Tools are found by name. None is started or tested |

## Working with an agent

| ID | Requirement | State | Where | Evidence | Missing or limited |
|---|---|---|---|---|---|
| L10 | Stable references, multiple selection, copy and share | Verified | `packages/core/src/references.ts` | Automated, in VS Code | |
| L11 | Focused context with a preview, choices and a size | Verified | `packages/core/src/context.ts` | Automated, in VS Code | Size is in characters. No saving in tokens is claimed |
| L12 | Show which agent is connected | Verified | `packages/cli/src/mcp.ts`, `apps/vscode-extension/src/connections.ts` | Automated, in VS Code with a test client | The agent's own model is not visible to Revim |
| L13 | Choose model and effort, add files, pick a mode | Stand-in | `packages/editor/src/composer.ts`, `apps/vscode-extension/src/ai.ts` | Automated, controls seen in VS Code | No paid question has been sent to a real model |
| L14 | Hand work to Claude Code from the question box | Partial | `apps/vscode-extension/src/agent.ts` | Automated, and one small real task with a follow-up in Claude Code 2.1.337 | Larger real tasks have not been tried. Claude Code only |
| L15 | Record a question, talk with the AI | Stand-in | `apps/vscode-extension/src/voice.ts` | Automated | No real microphone, transcriber or spoken answer has been tried. Not on Windows |
| L16 | Remember decisions, rules, facts and failed attempts, and notice when they no longer hold | Verified | `packages/core/src/memory.ts` | Automated, in VS Code | It notices changed code by the same check as L04. On eight TypeScript projects [every stale note was caught](../benchmarks/README.md#accuracy). A note that depends on something outside its code is not. Whether notes help an agent has not been tested |
| L17 | Record what the agent did: model, tools, files, commands, permissions, tokens and cost | Verified | `apps/vscode-extension/src/trace.ts` | Automated, and two small real runs of Claude Code 2.1.358 in VS Code | Claude Code in the chat only. Larger tasks and helpers have not been tried for real. Kept on this computer, not in the map |
| L18 | Compare the code before and after the agent's work, instead of trusting its summary | Verified | `packages/core/src/trace.ts`, `packages/cli/src/store.ts` | Automated, and two small real runs in VS Code | Claude Code in the chat only. Says what changed, not whether it is right. Changes made by someone else at the same time are included |

## Tools, harnesses and safety

| ID | Requirement | State | Where | Evidence | Missing or limited |
|---|---|---|---|---|---|
| L20 | Parts library that works without AI | Verified | `registry/`, `packages/core/src/tools.ts` | Automated, in VS Code | 45 tools |
| L21 | Add a tool description without changing the core | Verified | `registry/README.md` | Automated | Descriptions only, no executable adapters |
| L22 | Keep, use, replace or remove advice | Verified | `packages/core/src/tools.ts` | Automated | Simple rules over the map. No preview of adopting a tool |
| L23 | Compose, check and run a harness | Partial | `packages/core/src/harness.ts`, `packages/cli/src/runner.ts` | Automated, checks run for real, and one small real run with a writer and a reviewer | Larger real work has not been tried. Five presets of the nine requested. A review can send work back; there are no other branches |
| L24 | Isolated execution | Partial | `packages/cli/src/runner.ts`, `packages/cli/src/sandbox.ts` | Automated, with attacks on each limit | `--sandbox` isolates checks in Docker, and agents too with `--agent-image`. Tested with a stand-in, not yet with a real agent. Scans run outside it |
| L25 | Unattended runs | Partial | `packages/cli/src/cli.ts` | Automated | One approved run. No scheduler |
| L26 | Import scanner, test and crash reports | Verified | `packages/core/src/findings.ts` | Automated | SARIF, JUnit XML and stack traces. A crash is placed, its cause is not claimed |
| L27 | Find unused code, circular imports and repeated code | Verified | `packages/analyzer/src/inspect.ts` | Automated, in VS Code, and [compared with the TypeScript compiler](../benchmarks/README.md#unused-code-and-circles) | TypeScript and JavaScript only. Repeated code was not judged by anything independent |
| L41 | Say when a tool found here has a newer version, a security notice or no maintainer | Verified | `packages/cli/src/updates.ts` | Automated with a pretend GitHub, and one real question | Only on request, only for tools in Revim's own list, and only what GitHub publishes. It does not know which version is installed |
| L43 | Say what uses what in Java, also inside one package | Verified | `packages/analyzer/src/classes.ts` | [Measured](../benchmarks/README.md#accuracy) against the Java compiler on five projects, two of them unseen | An edit takes up to half a second with 2,000 full-size files |
| L45 | Say what uses what in C#, also inside one namespace | Verified | `packages/analyzer/src/csflow.ts`, `packages/analyzer/src/csindex.ts` | [Measured](../benchmarks/README.md#accuracy) against Microsoft's compiler on five projects, two of them unseen | Operators and implicit conversions are not followed. An edit takes up to a third of a second with 2,000 full-size files |
| L46 | Say what uses what in Go, also inside one package | Verified | `packages/analyzer/src/goflow.ts`, `packages/analyzer/src/goindex.ts` | [Measured](../benchmarks/README.md#accuracy) against Go's own type checker on five projects, two of them unseen | A call through an interface leads to the interface, not to the types that meet it. An edit takes up to 0.4 seconds with 2,000 full-size files |
| L47 | Say what uses what in Kotlin, including Java alongside it | Verified | `packages/analyzer/src/ktflow.ts`, `packages/analyzer/src/ktindex.ts` | [Measured](../benchmarks/README.md#accuracy) against JetBrains’ compiler on six projects | Scripts are still read as text. Final results use projects that informed fixes. An edit takes 331–386 ms with 2,000 full-size files |
| L48 | Say what uses what in Dart, also in Flutter projects | Verified | `packages/analyzer/src/dartflow.ts`, `packages/analyzer/src/dartindex.ts` | [Measured](../benchmarks/README.md#accuracy) against Dart's own analysis server on eleven packages, four of them unseen | Types from other packages are not known, so an extension on such a type can be missed. Generated files are left out. An edit takes 345–472 ms with 2,000 full-size files |
| L49 | Say what uses what in Rust | Verified | `packages/analyzer/src/rustflow.ts`, `packages/analyzer/src/rustindex.ts` | [Measured](../benchmarks/README.md#accuracy) against rust-analyzer on 19 crates, three of them unseen | What a macro writes is not read. Types from other crates are known by name only. An edit takes about a second with 2,000 full-size files |
| L42 | Compare what uses what with other tools | Verified | `scripts/bench/others/` | [Measured](../benchmarks/README.md#compared-with-gitnexus-and-serena) on eight projects against GitNexus 1.6.12 and Serena 2.1.0, with the TypeScript checker as judge | One question, one computer, TypeScript only. Six of the eight projects were used to improve Revim |

## Not built

| ID | Requirement | Why it is not here |
|---|---|---|
| L44 | Measure whether an agent answers better with Revim | Prepared: `scripts/bench/agents.mjs` asks the same question with and without the map, and TypeScript's checker grades it. Tried with a stand-in only. Real runs cost money and need approval |
| L30 | Comparing harnesses by measurement, and other tools on more than one question | Harnesses need many paid runs with real agents, and only small ones were approved. GitNexus and Serena were compared on one question (L42) |
| L31 | Watching for new tool versions and advisories by itself | Needs scheduled network access. `revim updates` looks when someone asks (L41) |
| L32 | Community submissions beyond a pull request | Needs maintainers who review them |
| L33 | Projection of a design system on the map | Not started |
| L34 | Advice on cost and resources | Started: totals, and what is out of date, unknown or recorded twice. Scenarios with ranges, comparison and the quantity that matters most work. When to change the architecture is not started |
| L35 | Real parsers and uses for languages other than TypeScript, JavaScript, Python, Java, Kotlin, Dart, Rust, C# and Go, and data flow and runtime for all | Other languages, among them PHP and Ruby, are read as text today. See the [roadmap](ROADMAP.md) |
| L36 | Trying Revim on a private product | Needs access and permission from its owner |
| L37 | Study with five people | Needs people |
| L38 | Teams of agents that share work through Revim | One small real run with a writer and a reviewer was made. A trial that shows whether a team does better needs many paid runs |

`npm audit` reports open advisories in `cheerio`, which only the packaging tool `vsce` uses. The extension and the command line do not contain it.
