# Agent harness

Specification deliverable 13, for parts 17, 18, 32 and 34. **The first section and the sandboxes for checks and agents exist. The rest is a design.**

## Today

```text
person ── approves, confirms ──▶ map ◀── reads, suggests, links ── coding agent
                                  ▲
source code ── analyzer ──────────┘
```

- An agent gets ten tools: overview, find, node, vision, resources, show, explain, edit, undo and refresh.
- It can suggest a requirement, link code, link a test, and record a failure. It cannot approve or confirm. Revim checks this in code, so it does not depend on the prompt.
- A person's own model can also answer inside Revim, through VS Code models, Ollama, Claude, or any address that speaks the OpenAI chat format.
- Everything else works with no model at all.

Revim controls only its own tools. What an agent does with its own terminal is outside that boundary, and Revim does not claim otherwise.

## Workflow (proposed)

One state machine, whichever model is used. A step ends when its record exists, not when a model says it is done.

| Step | Record that must exist | Who can complete it |
|---|---|---|
| Understand | Approved requirement with acceptance criteria | Person |
| Map | Linked parts, or "not found" with what was searched | Tool or agent |
| Investigate | Finding with a source location | Agent |
| Challenge | A reproduction, or the reason it was rejected | Tool, or a second reviewer |
| Propose | Planned parts on the map, cost, risk, way back | Agent |
| Authorise | Approval naming the exact change | Person |
| Implement | A Git change in a separate working copy | The person's own agent |
| Check | Command, exit code, environment, revision | Sandbox (built) |
| Reconcile | Map updated from source | Revim |
| Record | Decision and evidence | Revim |

A second model is a second opinion, not independent proof. Where a tool can decide, the tool decides.

### A second agent reviews (built)

`revim harness add second-opinion` makes four steps: an agent writes, the project's checks run, another agent reviews, and a person decides. If only one agent is installed, the review is a new session of the same agent.

- The reviewer ends with `VERDICT: PASS` or `VERDICT: FAIL`. After a failure its text goes back to the first agent, up to the retry limit of the step.
- A reviewer that changes files, or gives no verdict, stops the run.
- The result is a patch. Your files stay as they are until you apply it.
- Every step is paid by your own plan or key. Look at the commands first with `revim run second-opinion --do "…" --show`.

## Provider differences (proposed)

An adapter states what it supports: tools, structured output, context size, streaming, local or remote, images, price, and how it is authorised. Unknown is a valid answer. A workflow that needs something missing says so and offers the manual path.

Consumer subscriptions are used only through the vendor's own agent or a documented interface. Revim will not extract tokens or work around limits.

## Sandbox

**Built:** `revim run <harness> --sandbox` runs the checks of a harness in Docker. In VS Code, select a harness on the Engineering Map and press **Prepare in the sandbox**: it writes that command into a terminal, with `--install` when the project has a `package-lock.json`. **Not built:** Podman, and stronger isolation such as gVisor.

| Limit | How |
|---|---|
| Files | The container sees one folder: a copy of the project's last commit, with the agent's changes, without `.git`. The rest of the container is read-only, except 512 MB in `/tmp` |
| Network | None |
| Settings and sign-ins | No environment variable of the computer is passed on, not even one the step names |
| Rights | An ordinary user instead of root, no Linux capabilities, no way to gain any |
| Resources | 2 GB of memory, 2 processors, 512 processes, and the time limit of the step |
| Result | What a check writes is thrown away, so it cannot change the patch. Checks that follow each other share the copy, so a test can use a build |

- **Image.** `node:<your version>-bookworm-slim` for checks that run `node`, `npm` or `npx`. Otherwise name one with `--image`. Revim never downloads an image: it says which command gets it. The approval covers the exact image. The small Node image has no Git, so tests that call Git need a fuller one, such as `--image node:22-bookworm`.
- **Packages.** `--install` first runs `npm ci --ignore-scripts` in a container that has a network but holds only `package.json` files and `package-lock.json`. Other package managers are not supported.
- **Not inside.** Agents, unless you add `--agent-image`. The scans Revim itself suggests, because most need the network and none runs project code. The approval names both.
- **No isolation, no run.** If Docker is missing, stopped, or on another computer, nothing runs.

Each limit has a test that tries to get past it, in `apps/vscode-extension/test/sandbox.test.js`. Each run records its commands, exit codes, revision and image.

### Agents in the sandbox (built)

```bash
revim run careful --do "Add a refund button" --sandbox --install \
  --agent-image my-agent --pass ANTHROPIC_API_KEY
```

An agent gets a copy of the project, a way out to its own service, and the one key you name. Its work comes back as files, and the checks then run in their own sandbox without a network.

- **Image.** Revim does not download or build one. It has to contain the agent. Two lines are enough for Claude Code: `FROM node:22-bookworm` and `RUN npm install -g @anthropic-ai/claude-code`, then `docker build -t my-agent .` in that folder.
- **Hosts.** Revim knows the service of Claude Code, Codex and Gemini CLI. Name others with `--reach api.example.com,auth.example.com`. What was turned away is printed and kept in the record, so a missing host is easy to find.
- **Sign-in.** A sign-in on this computer is not visible inside. Use `--pass` with the name of the variable that holds a key.
- **Needs** Docker 28 or newer, because older versions leave this computer in reach, and the official Node image for the gate.
- **Not inside:** the project's packages, so the agent cannot run tests that need them. The checks do that.
- **Tested** with a stand-in for an agent that attacks each limit. No real agent has run in it yet: that costs money and needs the maintainer's yes. An agent that ignores the usual proxy settings reaches nothing.

What remains is in the [threat model](THREAT-MODEL.md#the-sandbox-for-agents).

### Why Docker

Threats first: untrusted project code tries to read secrets, reach the network, change the host, use every resource, or lie about its result.

| Option | Isolation | Fits | Cost |
|---|---|---|---|
| Separate Git working copy | None. Protects work, not the computer | Every change | None |
| System sandbox (macOS, Linux namespaces) | Shares the kernel | Trusted project, limited reach | Different on every system |
| Docker or Podman | Shares the kernel | Known project, repeatable builds | An install. A virtual machine on macOS and Windows |
| gVisor | A second kernel in user space handles most system calls | Less trusted code on Linux | Slower system calls |
| Firecracker, or Kata using it | A small virtual machine with its own kernel | Hostile code on a server | Linux with KVM |
| Wasmtime | WebAssembly only | Small plug-ins | Code must be compiled for it |
| E2B and other hosted services | Run by the provider | No local virtualisation | Money, and the code leaves the computer |

Sources for the isolation comparison: [Unit 42 on sandboxed containers](https://unit42.paloaltonetworks.com/making-containers-more-isolated-an-overview-of-sandboxed-container-technologies/) and [Northflank's comparison](https://northflank.com/blog/kata-containers-vs-firecracker-vs-gvisor), a hosting vendor. Neither was measured here.

A container is the strongest option that is easy to install on macOS, Windows and Linux. It is meant for a project you know. The remaining risks are in the [threat model](THREAT-MODEL.md#the-sandbox-for-checks).

## Memory

Decisions, requirements, confirmations and failures already live in the `.revim` file, belong to the person, and travel with Git. **Proposed:** rejected findings with the reason, so that they are not raised again, and decisions as their own entry in the format. Model reasoning is not stored.

## Autonomy (proposed)

Observe, inform and recommend exist today. "Reconcile" will need approval per project and kind of change. "Enforce" will apply only to rules a tool can decide, such as "the browser code must not import the database module".
