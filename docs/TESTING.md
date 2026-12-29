# Tests and benchmarks

Specification deliverable 15. Results are in [DEVELOPMENT.md](DEVELOPMENT.md).

## What runs today

| Layer | Command | Covers |
|---|---|---|
| Unit | `npm test` | Format, hostile input, analysis of each language, SQL, merge, renames, edits, who may approve, history, layout, icons |
| Process | part of `npm test` | The terminal commands and the agent server as separate processes |
| Editor host | `npm run test:host` | Two real VS Code windows with mouse and keyboard input |
| Breaking it | `npm run break` | RevimBreak: agents at the same time, damaged files, processes stopped by force, forged records, limits. See below |
| Documents | `npm run docs:check` | The master artifact matches its sources, and every relative link leads somewhere |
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

A failure that someone finds becomes a scenario in [scenarios.mjs](../scripts/break/scenarios.mjs) before it is repaired. The first run, on 29 December 2026 against `c488017`, broke 10 of 24 scenarios and found two known gaps. [All results](../benchmarks/results/2026-12-29-break.json). Signed approvals later closed one of the two gaps, S02, and added S06 and S07 ([results](../benchmarks/results/2026-12-29-break-signed.json)). `REVIM_BREAK_SEED` changes the damage done to documents.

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
