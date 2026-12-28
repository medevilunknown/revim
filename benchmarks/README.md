# RevimBench

Reproducible engineering intelligence evaluation. It holds measurements of Revim and a plan for comparing it with other tools. It is not a competitive leaderboard.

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

Measured on 28 December 2026 with `npm run benchmark:accuracy`. [All numbers and the mistakes](results/2026-12-28-accuracy.json).

**What uses what (RB-06), and what needs another look after a change (RB-07, RB-16).** The right answers come from TypeScript's own type checker. For the second part, 40 definitions in each project were changed one at a time.

| Project | Files | Uses between files: precision | Recall | Needs another look: recall | Precision, at least |
|---|---:|---:|---:|---:|---:|
| revim `c41a3c6` | 98 | 100.0% | 100.0% | 100.0% | 100.0% |
| zustand `599b8d2` | 34 | 100.0% | 100.0% | 100.0% | 100.0% |
| ky `253f297` | 99 | 99.2% | 100.0% | 100.0% | 95.3% |
| hono `e0073a7` | 415 | 94.3% | 100.0% | 100.0% | 93.2% |
| zod `b500a2e` | 515 | 36.8% | 99.2% | 100.0% | 91.1% |

- Precision is how much of what Revim says is right. Recall is how much of what is there it finds.
- A few places in zod pass the whole library on as a value. Any part of it could be used there, so Revim counts all of it. That is why the precision is low.
- The checker could not follow some imports of packages whose built files are missing. Uses it could not judge are counted apart, and the last column is a lower bound.
- A class counts as one definition. Methods called on an object that was passed in are not compared.
- These projects were also used to find and fix mistakes, so they are not an unseen test.

**What uses what in Python (RB-04, RB-06).** Measured on 28 December 2026 with `npm run benchmark:python`. [All numbers](results/2026-12-28-python.json). The right answers come from Python's own parser and symbol table (`ast` and `symtable`, Python 3.12.8), which read the code without running it. Only uses between files are listed.

| Package | Files | Precision by name | Recall | Precision, counting whole modules |
|---|---:|---:|---:|---:|
| attrs 26.1.0 | 13 | 100.0% | 100.0% | 87.6% |
| fontTools 4.63.0 | 337 | 99.8% | 100.0% | 79.6% |
| matplotlib 3.10.9 | 247 | 99.0% | 100.0% | 81.3% |
| Python 3.12.8 standard library | 1,754 | 99.3% | 99.97% | 49.4% |

- When code hands on a whole module, as in `patch(os, "getcwd")`, any part of it could be used, so Revim counts all of it. The last column includes those, and the others leave them out.
- Methods called on an object that was passed in are not followed by Revim, and not expected by the comparison either.
- 7 files of the standard library are broken on purpose, and Python itself cannot read them.
- These packages were also used to find and fix mistakes, so they are not an unseen test.

**Which change was made (RB-06).** Of 33 small changes in 12 languages and formats, 30 were named, which is 91% and below the target of 95%. Missed: a value in plain JSON, a value in a YAML file of no known kind, and a test assertion replaced by a weaker one, which appears as one removed and one added. Of 11 rewrites that change nothing, 1 was reported as a change: a renamed local variable. The [examples](../scripts/bench/changes.json) were written by the same project that wrote the analyzer.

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

## Reproduce

From the repository root after installing the project's dependencies:

```sh
npm run benchmark
npm run benchmark:accuracy -- path/to/project another/project
npm run benchmark:inspect -- path/to/project another/project
npm run benchmark:python -- path/to/package
```

See the [development record](../docs/DEVELOPMENT.md) for the existing command. Record commit, hardware, OS, runtime, dependency versions, fixture, repetitions, raw samples, failures and analysis coverage. Keep historical results separate.

## Competitor evaluation queue

All head-to-head results are **not run**. These are candidate tools, not claims of feature parity or verified current capabilities.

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

The current implementation status is tracked in the [completion ledger](../docs/COMPLETION-LEDGER.md). Tracks RB-01, RB-02 and parts of RB-04, RB-06, RB-07, RB-14 and RB-16 have results. The others have not been run.
