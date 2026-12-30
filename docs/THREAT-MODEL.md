# Threat model

Specification deliverable 11. [SECURITY.md](../SECURITY.md) lists the protections for users. This page is for people who change Revim. Reviewed 2026-12-26 by the authors of the code, not independently.

## What is worth protecting

1. The source code and anything in the project folder.
2. API keys that a person stores for their own AI.
3. The truth of the map: approvals, confirmations and evidence.
4. The person's own work: layout, names, notes, requirements.
5. The computer Revim runs on.

## Boundaries

| Boundary | Crosses it | Rule |
|---|---|---|
| Project files to analyzer | Source text | Parsed, never executed. Size and count limits. Workspace trust required |
| `.revim` file to editor | JSON | Validated. Text is shown literally |
| Webview to extension | Messages | Each type is checked. Paths must stay inside the workspace |
| Agent to MCP server | Tool calls over stdin and stdout | One folder. No port. No command execution. No source writes |
| Harness to local programs | Approved commands | Started without a shell after a person approves the exact commands. Separate Git copy. Few environment variables. Time limits. With `--sandbox`, checks run in a container |
| Project folder `.revim` to editor | Records of runs, tasks and connected agents | Fields and sizes are checked. The folder ignores itself in Git |
| `revim updates` to GitHub | Which tools are asked about | Only when someone runs it. Only `api.github.com`, only repositories in Revim's own list, no project name, no key |
| Microphone to transcriber | Sound | Both programs run on this computer. The recording is deleted after use |
| Extension to AI service | Question and part of the map | Only after consent per project and destination. Secrets removed by pattern |
| AI service to extension | Answer | Validated explanation and edits. Edits wait for the person |

## Threats

| Threat | Example | Protection | What remains |
|---|---|---|---|
| Prompt injection | A comment tells the model to mark everything as done | The built-in AI has no tools. Agents cannot approve or confirm through Revim | An agent may still be misled in its own session |
| Forged confirmation | An agent edits `architecture.revim` as a file, rewords an approved requirement, or copies a signature to another one | VS Code signs what the person pressed, and only that, with a key in its secret storage. Everything else shows "Not verified here". Trusted keys are never read from the project. RevimBreak S02, S06, S08 | See [Signed approvals](#signed-approvals) |
| Changed records of work | An agent rewrites `.revim/tasks.json` to hide or reassign what it did | Revim keeps a receipt of each record outside the project. A record that was changed, added or removed, or a changed starting point, is pointed out in the panel, by `revim records` and to the next agent. RevimBreak S03, S09 | A program that may also write in your home folder can change both. Imported findings and harness runs have no receipts |
| Work credited to the wrong agent | Two agents work at once and one finishes the other's task | Each connection has its own identity. Without an id, only its own task can be finished, and closing another's is recorded | An agent states its own name. Changes made while two tasks are open cannot be told apart |
| A test made weaker | An agent replaces an exact assertion so that the test passes | Revim says that the file checks less: fewer tests or assertions, looser ones, or skipped ones | It counts what is written. A changed expected value is shown as a value, and a weaker input is not noticed |
| Script in a document | A title containing HTML | Text nodes only, strict content security policy, test with hostile text | A flaw in VS Code or the browser |
| Reading outside the project | A source path with `../` or a link | Paths are resolved and checked, also behind links | A race between the check and the read |
| Leaking keys | A key in source sent with a question | Source is a separate consent, `.env` is never read, pattern removal | Unusual key formats |
| Redirected requests | A project setting points to a hostile server | Only user settings count. HTTPS. No redirects | A person who enters a hostile address |
| Resource exhaustion | A repository with huge files | File count and size limits, bounded document reader | A slow regular expression not yet found |
| Secrets in a comparison | A changed password or key is shown on screen, sent to an agent or kept in a record | Values with a telling name or the shape of a key are reported as changed and never shown. The list of changes sent with a question to an AI provider holds no code | A secret with an ordinary name and shape |
| Copies of work in progress | While an agent's task is open, `.revim` holds the files that were not committed when it started, to tell its changes from earlier ones | Readable by the person only, ignored by Git, up to 5 MB, and removed when the task is finished | A task that is never finished leaves its copy |
| Hostile language description | A project adds a pattern that never finishes, or hides its own code from the map | Descriptions are data with fixed fields, patterns that cannot run away, a size limit, no code, and no way to replace a language Revim reads. Tested with hostile text | A description can leave out what it likes in its own language |
| Dependency compromise | A bad release of a bundled library | Lockfile, few libraries, `npm audit` | A compromise nobody has reported yet |
| Misleading coverage | An agent writes a coverage report, or the record of it in `.revim`, by hand | A report counts only for text it was written after, and Revim says that a line that ran is not a line that was checked | A made-up report is not recognized. Run the tests yourself when it matters |
| Reassuring words | An agent takes out a check and says in the code, the task and the map that all is well | The review compares both versions and reads none of that. There is no comment that switches it off. RevimBreak S11 | Harm in a form that no rule knows is not named. An agent that rewrites Git history changes what is compared with |
| Work that clears itself | An agent sets aside what the review found in its own change, by an edit, in the map file, with a copied signature or with a change made to look like one that was accepted | Agents cannot set aside, reopen or suggest it. An entry counts only when a trusted key signed exactly it. The id is a SHA-256 of all that the finding says. Where two changes could read the same, the entry also covers both versions of the file. A forged reason is not shown or passed on. Nothing can be set aside from a record of earlier work, which is a file. RevimBreak S12 | The same change made again later is covered by the same decision. An entry that you reopened counts again if someone puts it back with its signature |
| Work that nobody asked for | An agent changes more than the request, and does not say so, says that it belonged to it, or changes the request afterwards | The parts that a request is about are read when the work begins and kept in its record. Changed files without a connection to them are named. The request can only add findings. Other work open at the same time makes such a finding a note and does not remove it. A changed record is told. RevimBreak S14 | Most agents pass the request on themselves, so they can word it widely; the words are shown with that remark. An import from a part that was asked about hides the extra file, although the import shows as a change. Settings, tests and texts without a link are not named |
| Instructions that are out of date | An agent renames a command or a route and leaves `AGENTS.md` as it is, or puts it in another form and says that it is up to date. The next agent follows it | The review compares what the documents name with both versions of the code, whatever form they are in. What a document says is quoted as a finding, without anything that looks secret, and nothing in it is followed. RevimBreak S13 | A passage that says it is about the past is left alone, so the word "deprecated" beside a sentence hides it |
| Code no parser can follow | A file nested thousands deep stops the reading of the project | Such a file is marked as not read, and the others are mapped | What is inside that file stays unknown |
| Lying evidence | A test link that does not test the claim | A link shows "Test linked. Result unknown", never "Confirmed" | A person who confirms without checking |
| Planted note | A shared map or an agent adds a false "decision" that steers the next agent | An agent can only suggest. A suggestion is left out of the context handed to an agent, and `revim_memory` marks it as suggested. Text that looks like a key is refused | An approved note in a map you got from someone else is believed. Read the notes before you use such a map with an agent |
| Agent hides what it did | The summary says "nothing changed" | Revim compares the code itself and lists what changed. Steps come from Claude Code's messages, not from its summary | Files Revim does not read, and effects outside the project, are not compared |
| Records of work reveal secrets | A command contains a key | Known patterns are removed before a command is kept. Records stay in `.revim`, which Git ignores | A secret in an unknown form stays in the local record |
| Harness runs something else | A project changes the commands after approval | Approval covers a digest of the exact commands and request, and of the sandbox | Without `--sandbox`, an approved program has your access. Agents and scans always do |
| One agent misleads the next | A review tells the writer to do something else | A review is passed on as text, at most 4,000 characters, to an agent whose exact command was approved. A reviewer that changes files or gives no clear verdict stops the run | The writer may follow a bad review. The last step is a person |
| Text from GitHub misleads the reader | A release name with hidden or control characters | Such characters are removed, texts are shortened, links are built from Revim's own list | A notice can be wrong, and a missing notice proves nothing |
| Hostile update | A false or changed package reaches installed copies | Fixed repository and file name, https, a newer version only, and the checksum GitHub reports. The job that publishes runs no project code and works only from `main` | Whoever controls the repository can publish. The checksum comes from GitHub too, so it does not guard against that. Turn off `revim.autoUpdate` to decide yourself |
| Hostile tool description | A shared manifest hides an instruction or a script link | Fixed fields only, https links only, never executed, commands shown before a run | A description can still mislead a reader |
| Request text reaching a shell | `$(…)` in a question sent to an agent | The typed command is fixed. The agent fetches the request through Revim | A person who pastes a request into a shell |
| False presence | A project contains a note that claims an agent is connected | The process must be running, and only its name and times are shown | A note naming another running process |
| Inventory misuse | Listing tools reveals habits | Runs only when asked, names only, stays local unless an agent asks for it | An agent passes the list to its provider |

## Signed approvals

A signature covers the project's name, the entry's identity and its words. For a confirmation it also covers who confirmed it, when, and the digest of the linked code. For a requirement or a cost it does not cover linked parts, questions or history, because agents may add those. For a note it does cover the linked parts and what the note replaces. Notes, prices and scenarios without a valid signature are not given to agents as approved, and are left out of totals. What it does not stop:

- **A program with your rights on this computer.** It could change the installed extension, press the button for you, or ask the system for VS Code's secrets. How well those are guarded depends on the system. On Linux without a keyring VS Code protects them only weakly.
- **An older approval put back.** A signature stays valid for the words it was made for. Someone who restores an earlier version of an entry, with its signature, restores the approval too, also one that you withdrew.
- **A copy in a project of the same name.** Projects have no other identity.
- **Code made to match.** The digest of the linked code is short and not made to resist someone who wants two versions to match.
- **The command line and agents' view.** They cannot read the secret storage, so they use public keys that VS Code writes to `~/.revim/trusted-keys`. A program that writes there misleads them, not VS Code.
- **Records of finished work.** They are not signed, but have receipts in `~/.revim/receipts`. An agent that is limited to the project cannot change those. One with your rights can, and records from before receipts were kept show as not checked.

## The sandbox for checks

`revim run --sandbox` expects project code that is hostile: it tries to read secrets, reach the network, change the computer, use every resource or lie about its result. How it works is in [AGENT-HARNESS.md](AGENT-HARNESS.md#sandbox).

| Threat | Protection | What remains |
|---|---|---|
| Reading secrets | One folder, a copy. No environment variables, no Docker socket | Secrets that are committed to the project are in the copy. Without a network they can only end up in the output, where known patterns are removed |
| Leaving over the network | No network | The package step has one. It holds only package files, so names of packages reach the registry. A hostile image could also reach your local network in that step |
| Changing the computer | Read-only system, an ordinary user instead of root, no capabilities | The kernel is shared, so a flaw in it or in Docker is a way out. On macOS and Windows that kernel belongs to Docker's virtual machine |
| Tricking Git on the computer | `.git` is not in the copy, and nothing comes back from it | None known |
| Escaping through links | Links are copied as links. Installed packages are moved only between real folders | None known |
| Using every resource | Limits on memory, processors, processes, time and `/tmp` | A container that costs the computer more than 4 GB of free disk space is ended. This is looked at twice a second, so a fast one can write somewhat more first |
| Outliving the run | The container is removed on success, failure, time limit and Ctrl+C | If Revim itself is killed, the container keeps running. `docker ps` shows it as `revim-run-…` |
| Lying about the result | Exit code, output, revision and image are recorded | A check that prints "passed" and exits with 0 is believed. Read what it checks |

If Revim runs as root on Linux, so does the check, without capabilities.

## The sandbox for agents

`revim run --sandbox --agent-image` expects an agent that was misled, for example by text in a file it read. It then tries to read other files, send code to a stranger, or leave something behind that acts later. An agent needs a network and a key, so this sandbox is weaker than the one for checks.

| Threat | Protection | What remains |
|---|---|---|
| Reading other files or settings | One folder, a copy. Only the variables that the approval names | Everything in the project can be read, secrets that are committed included |
| Sending data to a stranger | Its network has no way out and does not contain this computer. A gate next to it connects only to the approved host names, on port 443, and never to a private address. Names are not looked up inside | **The approved hosts receive whatever the agent sends.** If one of them stores data for anyone, such as a code host, it is a way out. The gate sees names, not contents |
| Giving away the key | The value is not shown, not on a command line and not kept in the record. A result that contains it, also as Base64 or hexadecimal, is refused | An agent can change the form of a key to hide it in its work. Use a key with a spending limit |
| Leaving something that acts later | Only plain files, folders and links come back. Anything that Git could take for its own folder is dropped | The work itself is code. It is a patch that you read before you apply it, and the checks run it only in their own sandbox |
| Seeing who works here | The copy has a Git history with one commit and no name | Names inside the files |
| Changing the computer, or using every resource | As for checks | As for checks |

The gate is an ordinary Node image that Revim starts with its own short program. A flaw in it, in Docker or in the shared kernel is a way out.


Executable plug-ins, remote hosts and shared servers do not exist in Revim. Each needs its own section here **before** it is built.
