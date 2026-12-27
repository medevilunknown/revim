# Visual explanation protocol 1.0

`@revim/core` exports `RevimExplanation` and `validateExplanation(value, document)`.
It is independent of providers, hosts, credentials and VS Code. The initial protocol
contains a title and 1–100 ordered steps. Each step has a unique ID, concise text,
certainty, evidenceRefs, and up to 100 declarative visual actions.

Allowed actions are highlight-nodes, highlight-relationships, highlight-impact, focus,
reveal, dim-others, number-steps, show-evidence and annotate. `number-steps` numbers the
nodes in the order given. `highlight-impact` marks nodes a change could affect. Each action references existing identities
in the receiving document. Annotations are temporary explanation text, not document
edits. There are no scripts, URLs to fetch, source edits, commands or executable
payloads. Unknown fields, actions and protocol versions are rejected. Confirmed
steps require evidence, but validation does not verify the truth of a statement.

A step may also carry `work`: up to 60 sections, each with a title and 1–100 items. An item
is one fact behind the text, with an optional `source` (path and line). The path has to be a
file the document already names. A receiver may open it, but only inside the workspace.

Example:

```json
{
  "protocolVersion": "1.0",
  "title": "Explore the editor",
  "steps": [{
    "id": "overview",
    "text": "This feature groups the editor presentation modules.",
    "certainty": "inferred",
    "evidenceRefs": [],
    "actions": [{"type": "focus", "nodeIds": ["editor"]}]
  }]
}
```

Receivers must validate against the current document before playback, render all
text literally, preserve user layout, and clear temporary overlays on dismiss.
Validation should repeat if graph identities change. Playback state (pause,
continue, replay, dismiss) belongs to the view, not the provider. Steps do not
represent observed runtime execution.

`explainNode(document, nodeId, question)` builds explanations in this format from the
document alone, with no provider. `agentPrompt(document, nodeId)` returns text for a
coding agent: a bounded excerpt of the graph, marked as data, and this reply format.

A connected agent uses the `revim_show` tool, which writes a checked explanation to
`.revim/explanation.json`. An open editor validates it again and plays it. The folder
ignores itself in Git. The built-in AI returns simpler steps that are converted to this
protocol: unknown identities are dropped and unsupported certainty is lowered.

Core host/domain interfaces describe asynchronous host I/O and analysis input with
optional cancellation and a previous document. They establish a boundary rather
than claiming every current analyzer has migrated to that boundary. Notebook and ML host adapters remain future work.
