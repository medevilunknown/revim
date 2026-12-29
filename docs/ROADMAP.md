# Roadmap and milestone gates

The immediate goal is a readable, evidence-backed software overview in the existing
VS Code workflow. The long-term brief is a direction, not a claim that all domains
are implemented or validated. Current test and UI evidence belong in DEVELOPMENT.md;
this roadmap does not convert intended behavior into completed functionality.

## Immediate milestone: from goal to code

Status on 2026-12-26: **implemented.** A person can install Revim, open a repository, write down a goal, see what exists, find what is missing, and give the gap to their own agent. [DEVELOPMENT.md](DEVELOPMENT.md) says how each part was checked. [AUDIT.md](AUDIT.md#blockers) lists what is blocked.

## Next, in this order

| # | Work | Why now | Done when |
|---|---|---|---|
| 1 | Watch five people use it on their own project | Every later choice depends on it | Notes on where each got stuck are in the repository |
| 2 | Accuracy test on 20 public projects. Uses are [measured](../benchmarks/README.md#accuracy) on eight in TypeScript, four Python packages, five in Java, five in C#, five in Go, six in Kotlin, eleven in Dart and 19 in Rust | Trust in the map | Found, missed and wrong are published per relationship, also for imports, routes and tables |
| 3 | Run a harness and the question box with real agents and models | Only stand-ins have been used | Runs with two agents are recorded with their versions. One small run is; larger work is left |
| 4 | Real parsers for the most used languages. Uses in Python, Java, Kotlin, Dart, Rust, C# and Go are done; other widely used languages remain | Reading as text misses calls and use without an import | The accuracy test shows fewer missed links than today |
| 5 | Marketplace package | Installing should not need a build | A stranger installs it in under two minutes |

## Phases

The phases of the [master specification](REVIM-MASTER-SPECIFICATION.md#part-43-development-roadmap).

| Phase | State | Left to do |
|---|---|---|
| 0. Understand and establish | Done | Independent review of the threat model |
| 1. Reliable visualization | Done | Frame rate measurement, matrix view |
| 2. Vision to reality | Done, first version | Contradictions |
| 3. Independent core and integrations | Done for the terminal, MCP and HTML | A published package for other tools |
| 4. Resources and cost | Started: inventory, budget as text, cost records with source and date, totals, scenarios and comparisons | When to change the architecture |
| 5. Agent workflow and sandbox | Started: checks and agents run in Docker, with a test for each limit | Runs with real agents, Podman |
| 6. Continuous quality | Not started | Import results of existing linters |
| 7. Security and evolution | Threat model only | Import results of existing scanners |
| 8. Runtime and other hosts | HTML viewer, cells of Python notebooks | Recorded traces |
| 9. Advanced intelligence | Not started | Maps across repositories |
| 10. Research and ecosystem | Started: accuracy of uses published, and compared with two other tools on one question | More questions, languages and tools, and a study with people |

A phase starts only when the one before has been used by someone outside the project.

## Commitment categories

Core commitments: portable format, semantics/evidence, editor, software analysis,
synchronization, history, contextual explanations, CLI and host independence.

Expansion candidates named in the brief: browser, Python SDK, Jupyter/Colab, ML,
federation, runtime and agent interoperability. These require validation; their
listing is not evidence of user demand or implementation readiness.

Research only: infrastructure, security context, data pipelines, hardware, robotics,
games, automation, spreadsheets, resource/cost annotations and research datasets.
Do not rebuild scanners, training platforms, orchestrators or cloud consoles.

## Verification and measurement backlog

- Integration: trust-disabled mode, extension disposal and reopen in the host test.
- Accessibility: keyboard-only navigation, screen reader order, contrast, reduced
  motion, light/dark and narrow layouts. Prefer semantic lists alongside graph views.
- Performance: realistic small/medium/large fixtures measuring indexing duration,
  update latency, memory, rendering interaction and layout stability. No performance
  target is claimed before baseline measurement.
- Accuracy: compare extracted relationships against labeled fixtures, explicitly
  count unresolved imports and heuristic grouping errors.
- Comprehension: compare feature identification, dependency explanations and evidence
  calibration against source/text/ordinary graphs. No user study completed yet.
- Fixtures: social app exists; multi-repository, notebook, model, training, RAG,
  agent and container fixtures belong to corresponding adapter phases. Examples
  alone must not be represented as implemented adapters.

## Discovery review after each milestone

Review the opportunity matrix, unsupported workflows, mistaken assumptions, mature
tools worth integrating, accessibility gaps and evidence for differentiation. Ask
whether a feature improves understanding enough to justify its complexity. Record
what to stop or defer as well as what to build. Improvements in agent capability
must not undermine the primary value hypothesis: human understanding, architecture
ownership, verification and interoperable evidence.
