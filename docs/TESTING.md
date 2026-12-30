# Tests and benchmarks

Specification deliverable 15. Results are in [DEVELOPMENT.md](DEVELOPMENT.md).

## What runs today

| Layer | Command | Covers |
|---|---|---|
| Unit | `npm test` | Format, hostile input, analysis of each language, SQL, merge, renames, edits, who may approve, history, layout, icons |
| Process | part of `npm test` | The terminal commands and the agent server as separate processes |
| Editor host | `npm run test:host` | Six real VS Code windows with mouse and keyboard input. In one, two agents and a person change the same map |
| Breaking it | `npm run break` | RevimBreak: agents at the same time, damaged files, processes stopped by force, forged records, limits. See below |
| Documents | `npm run docs:check` | The master artifact matches its sources, and every relative link leads somewhere |
| Accuracy | `npm run benchmark:accuracy -- <folders>` | Uses, changes and invalidation against the TypeScript checker |
| Accuracy, Python | `npm run benchmark:python -- <packages>` | What uses what, against Python's own parser. Needs `python3` |
| Accuracy, Java, Kotlin, Dart, Rust, C# and Go | `npm run benchmark:classes -- <source folders>` | What uses what, against the Java, Kotlin, C# or Go compiler, Dart's analysis server, or rust-analyzer. Java needs a JDK, 17 or newer. C# needs .NET 8 and the compiled `scripts/bench/CsharpTruth.cs`. Go needs Go 1.22 or newer. Kotlin uses `KOTLINC` (the compiler’s `lib` folder), `JAVA` (a JDK executable), and optional `JARS` (classpath entries); verified with Kotlin 2.1.10 and JDK 17. Dart uses `DART_SDK` (a Dart SDK folder; in Flutter it is `bin/cache/dart-sdk`) and a project whose packages have been fetched. Rust uses `RUST_ANALYZER` (the rust-analyzer program), optional `RUST_SRC` (the `library` folder of the Rust sources) and a project where `cargo fetch` has run. `--speed` measures edits in 2,000 files |
| Agents with and without Revim | `npm run benchmark:agents -- <folders>` | Prepared, not run. Without `--pay` it only lists the questions and the highest price |
| Which change was made | `npm run benchmark:changes -- <folders>` | Thousands of small random changes with a known answer |
| Out-of-date notes | `npm run benchmark:memory -- <folders>` | Whether notes stop counting when their code changes |
| Comparison with other tools | `scripts/bench/others/` | Which files use a definition, for Revim, GitNexus and Serena. The other tools are installed by hand |
| Reviewing a change | `node scripts/bench/review.mjs <folder with projects>` | Whether the review names faults that were put into real code |
| Work beyond the request | `node scripts/bench/scope.mjs <git folders> [--commits 15] [--list]` | Whether the files of another commit are named as unasked, and how often those of the commit itself are |
| Documents left behind | `node scripts/bench/documents.mjs <git folders> [--commits 200] [--list]` | Whether a sentence that Revim reports was corrected by the project's own authors |
| Changed lines that ran | `python3 scripts/bench/coverage.py <folder with coverage and diff-cover>` | Random edits to Python modules, against diff-cover |
| Inspection | `npm run benchmark:inspect -- <folders>` | Unused code and circular imports against the TypeScript compiler |
| Speed | `npm run benchmark` | Generated projects of 100, 500 and 2,000 files |

## RevimBreak

`npm run break` tries to break the built command line and agent server. Every scenario gets its own temporary project and real agent processes. It says what should happen and fails when something else does.

```sh
npm run break                          # all scenarios
npm run break -- agents R01            # one area, or one scenario
npm run break -- A01 A06 --repeat 12   # races that are only sometimes lost
npm run break -- --json result.json    # with revision and computer
```

| Result | Meaning |
|---|---|
| holds | Revim did what it should |
| breaks | A failure. The command and CI fail |
| known gap | A weakness that is written down and not repaired. When it no longer fails, the mark has to be removed |

A failure that someone finds becomes a scenario in [scenarios.mjs](../scripts/break/scenarios.mjs) before it is repaired. The first run, on 29 December 2026 against `c488017`, broke 10 of 24 scenarios and found two known gaps. [All results](../benchmarks/results/2026-12-29-break.json). Signed approvals later closed one of the two gaps, S02, and added S06 to S08 ([results](../benchmarks/results/2026-12-29-break-signed.json)). R04 came from a VS Code test that sometimes failed: a command read the map while the editor was saving it, and took it for damaged. Before the repair 118 of 120 such readings failed, and afterwards none. Receipts for records of work closed the last known gap, S03 ([results](../benchmarks/results/2026-12-29-break-receipts.json)). `REVIM_BREAK_SEED` changes the damage done to documents.

Not covered: Windows, a full disk, a lost network, two computers, a document open in VS Code while agents write, and runs of many hours.

## Gaps

No screen reader test, visual comparison test, long session test, or run on Windows or Linux. Frame rate is measured by hand only.

## Speed budgets

Chosen so that work feels immediate on an ordinary laptop. They are targets, not promises.

| Action | Budget | Measured, 2,000 generated files |
|---|---|---|
| First analysis | 2 s | See the benchmark table |
| Update after a save | 300 ms | See the benchmark table |
| Open a document | 100 ms | See the benchmark table |

## Accuracy of the map (next)

Twenty small public projects, with the correct imports, routes, requests and tables written down by hand by someone who did not write the analyzer. Report found, missed and wrong per relationship type. Never one combined score. **Not started.**

## Does it help agents? (proposed)

Same model, tasks, tools and budget, five runs each:

1. Agent alone.
2. Agent with written review instructions.
3. Agent with ordinary search and lint tools.
4. Agent with the Revim map.

Measure tasks solved, wrong claims, tokens, time and money. Publish the tasks and the failures. A result where Revim does not help is published too. This costs money and needs the maintainer's approval.

## Does it help people? (proposed)

Compare source only, a plain dependency graph, and Revim, in a different order for each person. Include people who cannot program. Tasks: find a feature, name what is missing, explain a connection, and notice a false claim by an AI. Measure correct answers, time, effort, and confidence compared with correctness.

The last one matters most. A clear map could make people trust a wrong answer. Participation needs informed consent, and no recording without it.

## Benchmark families

The specification names twelve, from RevimMapBench to RevimEfficiencyBench. None exists. The accuracy test above is the first candidate, because every other claim depends on it.
