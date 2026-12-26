# How to show computation

**Status:** framework complete, tested on software architecture only. Specification deliverable 4.

## Question

Which picture answers which question, and how can one map serve people who cannot program without misleading those who can?

## Findings

| Finding | Source | What Revim does with it |
|---|---|---|
| With more than about 20 nodes, a matrix beat a node diagram on most of seven tasks. Finding a path was the exception | [Ghoniem and others, 2004](https://ieeexplore.ieee.org/document/1382886), abstract | Groups first. Aim for fewer than 20 cards per view |
| On a real network of 258 nodes, people were more accurate with node diagrams on 5 of 10 questions about structure, and less on 2 | [Okoe and others, 2017](https://ar5iv.labs.arxiv.org/html/1709.00293) | Node diagrams suit "what is connected to what" |
| A city view of code improved correctness and time in an experiment with 41 people | [CodeCity, ICSE 2011](https://2011.icse-conferences.org/content/software-systems-cities-controlled-experiment.html) | Pictures of code can help. Not proof that ours does |
| Blender 5.0 lets the shape of a socket show its kind of data, and a dashed link show where a field may pass | [Blender developers, 2025](https://code.blender.org/2025/08/new-socket-shapes/) | Meaning needs a second signal besides colour |

We read abstracts and summaries, not every full paper.

## Rules

1. **Start with the question, then choose the picture.** Show one kind of relationship at a time.
2. **Three signals for certainty:** line style, a word, and the evidence behind it. Never colour alone.
3. **Do not merge concepts that behave differently.** An awaited promise, a Go channel and a queue message are three things, even if all are "async".
4. **Never move what the person placed.**
5. **Never animate what was not observed.**

## Which picture for which question

| Question | Picture | State |
|---|---|---|
| What is this product made of? | Nested groups | Verified |
| What depends on this? | Highlighted neighbours, impact answer | Verified |
| What did I ask for, and what is missing? | Requirement list linked to the map | Verified |
| Which code touches this table? | Typed links from code to table | Implemented |
| What changed? | Comparison of two maps | Implemented |
| In what order does this happen? | Sequence diagram | Proposed |
| Which states can this be in? | State machine | Proposed |
| Which of 200 modules use which? | Matrix | Proposed |
| How does a value move and change? | Data flow with typed ports | Proposed |
| How long did each step take? | Trace timeline from recorded data | Proposed |
| Which tensors go where? | Model graph with shapes | Proposed. Import from ONNX or Netron |
| Who owns this memory? | Ownership over time | Research pending |

## Zoom levels

Far: name and state. Middle: name and purpose. Near: kind, connections, certainty, requirements. Text never becomes unreadably small.

## Other fields

Unreal Blueprints, Unreal materials, Houdini, LabVIEW, KiCad, Wireshark, Perfetto and browser developer tools are named in the specification. Only Blueprints and Blender have been studied, from their documentation: **the rest is research pending.**

**Alternatives:** a matrix as the main view, or a city. Both need learning before the first answer.

**Risks:** a tidy picture can look more certain than it is. That is why the certainty signals are not optional.

**Licensing:** only ideas are used, no artwork or code.

**Validated when:** the study in [docs/TESTING.md](../docs/TESTING.md) has been done.
