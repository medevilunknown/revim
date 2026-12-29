# Revim architecture

Revim is a local visual understanding layer. VS Code is the first host; .revim is
portable JSON and the core types and validators import no VS Code APIs. This is a
single-process extension and CLI, not a microservice system. Future domains remain
interfaces and research opportunities until concrete integrations are validated.

## Current boundaries and evidence

| Boundary | Implementation | Status / limitation |
|---|---|---|
| Semantic types and adapter contracts | `packages/core/src/index.ts` | Nodes, typed edges, hierarchy, scoped claims, evidence, host/domain interfaces; not a graph database |
| Explanation protocol | `packages/core/src/explanation.ts` | Bounded declarative actions and identity validation; no mandatory model/provider |
| Native format | `packages/format/src/index.ts`, `specifications/revim.schema.json` | Parse, validate, deterministic object-key serialization; format 1.0 only |
| Software analysis | `packages/analyzer/` | One `LanguageAdapter` per language. TypeScript/JavaScript (compiler), Python, Go, Java/Kotlin, C#, C/C++, PHP, Ruby, Rust, Dart, Swift (lexical) and SQL have their own; about 100 more are descriptions (`library/`) read by one engine (`packs.ts`). A project can add its own in `revim-languages/`. Browser requests matched to routes, and queries to tables. Kotlin has its own parser and type index, shared with Java through declaration conversion. Inferred navigation groups, routes, rename following, per-file cache |
| Vision and requirements | `packages/core/src/vision.ts` | Computes the state of each requirement from links, results and evidence. Stores no state |
| Project memory | `packages/core/src/memory.ts` | Approved notes with a digest of the code they rest on. Their state is computed, not stored |
| Inspection | `packages/analyzer/src/inspect.ts` | Unused code, circles and repeated code from the same graph of uses. Runs on request |
| Record of agent work | `packages/core/src/trace.ts`, `apps/vscode-extension/src/trace.ts` | Read from the agent's own messages, plus Revim's comparison of the code. Local, never in the map |
| Computer inventory | `packages/cli/src/resources.ts` | Hardware and tool names on request. Starts nothing, sends nothing |
| Map edits | `packages/core/src/edit.ts`, `patch.ts` | The only way an AI or agent changes a map: sixteen operations, validated together, attributed, undoable |
| Agent access | `packages/cli/src/mcp.ts`, `store.ts` | Local MCP server over stdio, confined to one folder; atomic writes with a revision check |
| Reader's own AI | `packages/core/src/assistant.ts`, `apps/vscode-extension/src/ai.ts` | Prompt building and reply checking are host-independent; providers, consent and keys belong to the extension |
| Host integration | `apps/vscode-extension/src/extension.ts` | Custom text editor, workspace trust, source navigation and file observation |
| Visual editor | `packages/editor/` | DOM/SVG canvas behind the `EditorHost` message contract; runs in VS Code and as a static page |
| Graph operations | `packages/core/src/graph.ts`, `layout.ts`, `explain.ts` | Hierarchy, reachability, comparison, layered layout and answers without AI |
| CLI | `packages/cli/src/cli.ts` | Scan, validate, HTML export, edit and MCP; bundled as `out/revim.cjs` |
| Storage | `.revim` files, VS Code document and webview state | User-owned files; no database or telemetry service |
| Native references | `specifications/revim-format-v1.md` | Portable relative paths; artifact/cross-document federation not yet implemented |

The editor imports no VS Code API. Three hosts run it: the extension webview, the
static HTML export and a frame for one program inside another page. No package under `packages/` does either.
The `RevimDomainAdapter` interface has no implementation yet; languages use the
narrower `LanguageAdapter`. [architecture.revim](../architecture.revim) shows this structure;
open it in Revim. Reasons for the main choices are in [DECISIONS.md](DECISIONS.md).

## Semantic and truth model

Nodes represent product, feature, component, service, data, event, external and
additional hierarchy types. Namespaced types allow adapters to add domains without
changing the core union. Parent identity expresses containment; directed typed
relationships express dependencies independently. Parent cycles are invalid.
Compound hierarchy is sufficient for the current milestone. Hyperedges and
specialized semantic ports are deferred until concrete domain examples require them.
Existing connector-side ports remain presentation attachment points.

Claims independently identify desired, documented, detected, built, deployed,
observed or verified planes. Certainty is confirmed, inferred, proposed or unknown.
Evidence entries have stable identities and may reference source or artifacts.
Confirmed claims require references; validation cannot determine whether evidence
is truthful or adequate. Import extraction establishes a source relationship, not
runtime execution. Directory grouping is a navigation hypothesis, not verified
business architecture. Legacy `verified` and relationship prose `evidence` fields
remain supported to avoid breaking saved documents.

Presentation (positions, views, collapse preferences) must not modify source.
Current v1 nodes contain positions alongside semantic fields; logical separation
exists, but physical separation into a dedicated presentation layer remains a format
evolution question. Optional fields preserve existing v1 documents. A breaking
format requires an explicit version and migration; no speculative migrations exist.

## Analysis and synchronization

The analyzer receives source text, parses imports with the TypeScript compiler,
resolves supported local modules/aliases, groups navigational features and emits
stable path-derived identities. When a file disappears and one with the
same content or enough of the same exports appears, layout, names and group follow it.
History still records a removal and an addition. New files join the maintained group that owns
most of their folder and take free space without moving other nodes. Regeneration merges existing presentation and
manual content. Source observation is host-owned; it must not require agent hooks.
A malformed file keeps its last complete version while the rest of the map updates.
Unchanged files are not parsed again; the graph is still rebuilt from their facts.

Canvas changes and live updates are saved when the document was clean before, because
VS Code does not reload a file with unsaved changes and an agent's edit would be missed.
A canvas undo is a patch replayed on the current document, so it keeps newer updates.

## History and restoration

Visual history describes graph snapshots and differences, distinct from source
restoration. Canvas undo affects presentation. Neither a visual snapshot nor undo
can roll back external effects, deployments or notebook kernels. Durable Git-linked
history, conflict-aware source restoration, experiment timelines and incident replay
remain future work. History is bounded to 30 snapshots and stored in VS Code
workspace storage; the HTML export keeps it only while the page is open.

## Security boundaries

Repository content, visual documents and explanation payloads are untrusted.
Format validation checks structural invariants; the host separately confines source
access to authorized workspace paths. The webview uses a CSP, local resources and
validated host messages. Explanation actions have no arbitrary command or script
channel and must render text literally. Evidence references do not trigger network
fetches or artifact execution. Notebook/model files must never be executed merely
for visualization. There is no telemetry or mandatory account. A model is
contacted only after the reader picks one and agrees; see [SECURITY.md](../SECURITY.md).

Plugin loading, billing imports, runtime instrumentation and
research exports need separate explicit permission designs when implemented. A
schema alone is not a sandbox. Local paths, names and source references can be
sensitive even without embedded code; safe-sharing/redaction remains planned.

## Future boundaries, not implemented services

- Domain ontology: namespaced node/relationship types plus adapter-owned semantics.
- Evidence engine: revision-aware provenance and freshness, beyond current references.
- Runtime observation: import existing traces; never infer execution animation.
- History engine: durable snapshots and source-revision alignment.
- Federation: document namespace plus local ID, unavailable references explicitly
  represented; no implicit fetching of inaccessible repositories.
- Storage: measure scale before introducing SQLite or a graph database.

These boundaries preserve room for Python, notebooks, ML, infrastructure and other
domains without promising adapters or implementing unnecessary abstractions now.
