# RevimBench

Reproducible engineering intelligence evaluation. This is an initial **reported baseline and evaluation plan**, not a competitive leaderboard.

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

[Machine-readable baseline](results/2026-12-26-baseline.json). These are historical repository-reported results, not newly reproduced measurements. Exact real-project revisions and raw samples were not recorded in the source. Analysis depth varies by language; these times do not establish superiority over deeper analyzers.

## Reproduce

From the repository root after installing the project's dependencies:

```sh
npm run benchmark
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

## Controlled semantic fixtures to implement

Change a commission from 5% to 8%, authorization AND to OR, session expiry from one hour to 24 hours, database constraints, API types, retry limits, rounding, async ordering, game damage, learning rate, design tokens and test assertions. Include equivalent refactors and unchanged public signatures. Independently label affected entities, behavior and tests. Measure false positives as well as misses. These fixtures are proposed, not implemented here.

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

The current implementation status is tracked in the [completion ledger](../docs/COMPLETION-LEDGER.md). This initial publication does not add a new benchmark runner or claim that planned capabilities are implemented.
