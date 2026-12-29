# Repository audit

Specification deliverables 1, 2 and 19. Audited 2026-12-26 at commit `6213b51` plus the uncommitted work of this milestone, on macOS (Apple M2, 8 GB), Node 22.13.1 and VS Code 1.150.0.

## What is here

About 6,500 lines of TypeScript in six workspaces. The extension ships one runtime library, the TypeScript compiler, plus two bundled ones: the MCP server library and the Anthropic SDK.

| Workspace | Lines | Responsibility | Depends on |
|---|---|---|---|
| `packages/core` | 1,500 | Graph types, edits, vision and requirements, explanations, layout | nothing |
| `packages/format` | 230 | Read, check and write `.revim` | core |
| `packages/analyzer` | 1,440 | Read source and find structure | core, TypeScript compiler |
| `packages/editor` | 1,920 | Canvas, inspector, Vision panel, history | core |
| `packages/cli` | 370 | Terminal commands, agent server, computer inventory | analyzer, core, format |
| `apps/vscode-extension` | 1,000 | VS Code host, AI providers, consent | all of the above |

Nothing under `packages/` imports VS Code.

## Implementation inventory

**Verified** means used in a real VS Code window or covered by the test that runs inside one. **Implemented** means in code with automated tests. Neither means that people have been shown to benefit.

| Capability | State | Evidence |
|---|---|---|
| Custom editor for `.revim`, saving, undo | Verified | `npm run test:host` |
| Live update when source is saved, added or deleted | Verified | `npm run test:host` |
| Feature groups first, files inside | Verified | Analyzer tests, screenshots |
| TypeScript and JavaScript analysis | Verified | Analyzer tests, host test |
| Python, Go, Java, Kotlin imports and exports | Implemented | Analyzer tests |
| SQL tables, keys, row-level security, and which code uses them | Implemented | `packages/analyzer/test/data.test.js` |
| Requests from the browser matched to server routes | Implemented | same |
| Vision, requirements, acceptance criteria | Verified | Core tests, host test types and confirms one |
| "No code linked", "Not verified" and "Check again" markers | Verified | same |
| Map access for coding agents over MCP | Implemented | Child-process tests; Claude Code reported "Connected" |
| Reader's own AI | Implemented | Tested only with stand-in servers |
| Hardware and tool inventory | Implemented | Test, and one run on this computer |
| Visual history | Implemented | Editor tests |
| HTML export | Implemented | CLI test, viewed in Chrome |
| Cost records with source and date | Implemented | Core, format, CLI and MCP tests, and a test in a real VS Code window |
| Cost scenarios and totals | Implemented | Totals of approved records, and scenarios that apply typed quantities to recorded prices. Tests in `packages/core/test/totals.test.js` and `scenarios.test.js` |
| Workflow engine, policies | Not implemented. Checks and agents can run in a sandbox | Designed in [AGENT-HARNESS.md](AGENT-HARNESS.md) |
| Quality, security and cryptography findings | Not implemented | Designed, tools compared |
| Cells of Python notebooks | Implemented, without running them | Analyzer tests |
| Machine learning, runtime traces | Not implemented | Illustrations only |

## Weaknesses found

| Weakness | Consequence | Plan |
|---|---|---|
| Every update rebuilds the whole graph from cached facts | Most of the update time at 2,000 files | Measure on real projects first, then rebuild by group |
| "Check again" follows code in other files only for TypeScript, JavaScript, Python, Java, Kotlin, Dart, Rust, C# and Go | In other languages, a changed value in another file leaves a requirement confirmed. A change in the linked file itself is noticed in every language | Real parsers for the most used languages |
| Uses are followed by name | A value passed along at run time, or a method called on an object whose class is not named there, is not followed | Use the type checker where a project can be resolved |
| An agent with file access can edit `.revim` directly and bypass the approval rule | A forged confirmation would look real | Show the Git author of a confirmation. A signature is not planned |
| History shows a rename as a removal and an addition | Noisy comparisons | Use the rename detection that the merge already has |
| `editor.ts` is 950 lines | Harder to change | Split when the next view is added |
| Lexical adapters see imports only | Missing links inside packages in languages without a reader for uses | Add parsers as languages need them |

## Baseline

| Check | Result on 2026-12-26 |
|---|---|
| `npm run build` | Clean |
| Unit tests | 106 passed, 0 failed |
| VS Code host test | 15 of 15 checks, two windows side by side, 22 seconds |
| `npm audit --omit=dev` | 0 known vulnerabilities |

Speed is in [DEVELOPMENT.md](DEVELOPMENT.md#benchmark-2026-12-26).

## Blockers

These need a person, money or another computer. Nothing else is blocked.

| Blocker | Needed from | What waits for it |
|---|---|---|
| Nobody has watched people use Revim | The maintainer, with five or more participants who agree | Any claim that people understand more |
| Real models have not been called | Permission to spend, or a free local model large enough to be useful | Judging the quality of answers |
| Nobody has used Revim on Windows or Linux. Automated tests pass there | Someone with each system | Claiming support for them |
| No screen reader test | Someone who uses one | Any accessibility claim beyond labels and keyboard |
| Marketplace publisher account | The maintainer | Installing without building |
