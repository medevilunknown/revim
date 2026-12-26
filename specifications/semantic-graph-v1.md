# Revim semantic graph 1.0

What a Revim map means, independent of how it is stored or drawn. The stored form is [Revim Format 1.0](revim-format-v1.md). Rules marked **proposed** are not in the format.

## Parts

A node is something a person can point at. Its identity never depends on its title or place on the canvas.

| Kind | Use for |
|---|---|
| `product`, `application`, `system`, `feature`, `subfeature` | What people talk about |
| `component`, `service`, `logic`, `source` | What is built |
| `data`, `event`, `external` | Stored things, things that happen, things owned by others |
| `domain:name`, such as `software:api` or `software:table` | Anything else |

`parentId` says "is inside". A part has at most one parent, and there are no cycles. Security, cost and data flow are not levels of this tree. They are other views of the same parts.

A reader that meets an unknown kind shows its name and a default icon. It never drops the part.

## Connections

A connection has a direction, a kind, a certainty and evidence. Read it as "source, kind, target".

| Kind | Reads as | Found automatically |
|---|---|---|
| `imports` | This file names that module | Yes |
| `depends-on` | Something inside one group relies on something inside the other | Yes, summarised |
| `calls` | This code calls that route or function | Only browser requests to a route |
| `reads`, `writes` | This code reads or changes that table | Only for tables named in the code |
| `data:references` | This table has a foreign key to that table | Yes |
| `data:defines` | This SQL file creates or alters that table | Yes |
| `uses`, `sends`, `receives`, `implements`, `tests`, `contains` | As written | No. By people, agents or other tools |

The specification lists more, such as publishes, authorises, owns memory and introduces cost. Write them as `domain:name`. **Do not reuse a kind with a different meaning.** An import is not a call, and a call in source is not a call that happened.

## Certainty

| Value | Meaning | Needs evidence |
|---|---|---|
| `confirmed` | The evidence shows exactly this | Yes |
| `inferred` | Worked out from structure or names | No |
| `proposed` | Wanted, not built | No |
| `unknown` | Nobody has said | No |

A connection between groups is no more certain than the least certain thing it summarises.

## Truth states

One field cannot hold these without overclaiming, so each state has its own place.

| State in the specification | Where it lives | State |
|---|---|---|
| Desired | Requirement, or claim on plane `desired` | Implemented |
| Documented, Detected, Built, Deployed, Observed | Claim on the plane of that name | Implemented |
| Proposed, Inferred, Unknown | Certainty | Implemented |
| Implemented | Computed: a linked part exists in source | Implemented |
| Tested | Evidence of kind `test`. A link, not a result | Implemented |
| Verified within scope | Criterion with result `passed`, who and when | Implemented |
| Failed | Criterion with result `failed` | Implemented |
| Missing | Computed: approved requirement with no linked part | Implemented |
| Stale | Computed: the shape of linked code changed after a check | Implemented |
| Contradicted | Two claims with evidence that cannot both be true | Proposed |
| Blocked | Requirement that waits for something outside the project | Proposed. Today: write it under open questions |

Nothing moves up by itself. Parsing does not make something tested, a passing test does not make it work in production, and an AI's explanation is evidence only of what the AI said.

## Requirements

A requirement has an identity, title, purpose, priority, criteria, dependencies, budget, open questions, linked parts and history. Its state is computed when read and never stored:

1. Suggested by an agent and not approved: **Suggested**.
2. Any criterion failed: **Failing**.
3. A linked part has disappeared: **Link lost**.
4. Nothing linked: **No code linked**.
5. Linked only to planned parts: **Planned**.
6. Confirmed, but the code has changed shape: **Check again**.
7. Any criterion not confirmed, or no criteria: **Not verified**.
8. Otherwise: **Confirmed**, for what the criteria say.

"No code linked" does not say that the feature is absent. It may exist and not be linked.

## Evidence

Evidence has an identity, a kind, a summary, and where known a source line, revision and time. It records where a statement comes from. It does not prove the statement.

## Identity

| Part | Identity |
|---|---|
| File | `file:` and its path in the project |
| Table | `table:` and its name |
| Group, by hand or by an agent | Any other stable text |

When a file moves, its content or exports decide whether it is the same part. Layout, names, group and requirement links then follow.

## Several documents (proposed)

A reference to another document is its address plus a node identity. If it cannot be read, the reference is shown as unavailable. It is never fetched without being asked for.

## Other domains (proposed)

A new domain adds namespaced kinds, says what each means, and says what it cannot see. The illustrations in [examples/illustrations](../examples/illustrations/) use such kinds for media, machine learning and cross-language systems. No adapter produces them.
