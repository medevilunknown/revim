# Agent harness

Specification deliverable 13, for parts 17, 18, 32 and 34. **The first section exists. The rest is a design.**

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
| Check | Command, exit code, environment, revision | Sandbox |
| Reconcile | Map updated from source | Revim |
| Record | Decision and evidence | Revim |

A second model is a second opinion, not independent proof. Where a tool can decide, the tool decides.

## Provider differences (proposed)

An adapter states what it supports: tools, structured output, context size, streaming, local or remote, images, price, and how it is authorised. Unknown is a valid answer. A workflow that needs something missing says so and offers the manual path.

Consumer subscriptions are used only through the vendor's own agent or a documented interface. Revim will not extract tokens or work around limits.

## Sandbox (proposed)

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

**Proposed default:** a separate working copy, then a rootless Podman or Docker container with no network, no host folders except that copy, no environment variables, and limits on time, memory and processes. If no container tool is installed, Revim says it cannot isolate the run and does not run it. Container sockets are never passed in.

Before this ships: a test for each limit that tries to break it, a section in the [threat model](THREAT-MODEL.md), and a log of each command, exit code and revision.

## Memory

Decisions, requirements, confirmations and failures already live in the `.revim` file, belong to the person, and travel with Git. **Proposed:** rejected findings with the reason, so that they are not raised again, and decisions as their own entry in the format. Model reasoning is not stored.

## Autonomy (proposed)

Observe, inform and recommend exist today. "Reconcile" will need approval per project and kind of change. "Enforce" will apply only to rules a tool can decide, such as "the browser code must not import the database module".
