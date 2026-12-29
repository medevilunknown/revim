# Product requirements

Specification deliverable 5. These are requirements for the first useful release. The full direction is in the [master specification](REVIM-MASTER-SPECIFICATION.md).

## The person and the problem

Someone builds software with an AI agent. The agent writes code faster than they can read it. They cannot say what the product consists of, whether what they asked for exists, or whether anybody checked that it works.

**Outcome:** install Revim, open a repository, write down the goal, see what exists and what does not, and hand the gap to the agent they already use.

## Requirements

States: **Verified** in a real VS Code window, **Implemented** with automated tests, **Open** otherwise.

| ID | Requirement | Accepted when | State |
|---|---|---|---|
| R1 | Show the product before its files | The first view has groups, not every file | Verified |
| R2 | Keep the map current | A saved change appears without a command, and nothing the person arranged moves | Verified |
| R3 | Say how each claim is known | Every wire and claim shows recorded, inferred or planned, with a source line where one exists | Verified |
| R4 | Record the goal in the person's words | It is saved in the document and shown to agents | Verified |
| R5 | Trace requirements to code | A requirement links to parts, and each part shows its requirements | Verified |
| R6 | Show what is missing | Requirements without code, and criteria nobody confirmed, are listed first | Verified |
| R7 | Never invent approval | Only a person can approve a requirement or confirm a result through Revim. One written into the file shows as not verified | Implemented |
| R8 | Ask again after a change | A confirmed result is marked when the shape of its code changes | Verified |
| R9 | Map web requests and SQL | A browser call leads to its route, and a query to its table | Implemented |
| R10 | Use the agent people have | Ten map tools over MCP, and a task to paste for any other agent | Implemented |
| R11 | Work without an account or network | Analysis, map, questions and history need neither | Implemented |
| R12 | List local resources on request | Hardware and tool names only, nothing started, nothing sent | Implemented |
| R13 | Portable format | A documented file that validates outside VS Code | Implemented |
| R14 | Help people understand better than a file list does | Measured in the study in [TESTING.md](TESTING.md) | Open |

## Rules

- No single completion percentage. Counts per state, and the list of unmet criteria, cannot hide a weak spot behind an average.
- Finding source code is never reported as working software.
- No feature may require a subscription.

## Not in this release

Cost totals and scenarios, sandboxed execution, security or quality findings, runtime traces, plug-ins, and maps across repositories.
