# Extending Revim

## Connect an agent

`revim mcp <folder>` is an MCP server over standard input and output. It supports the 2026-07-28 protocol and the older handshake.

| Tool | Use |
|---|---|
| `revim_overview` | One level of the map, and its revision |
| `revim_outline` | Every file in short text, with what it uses and which code is missing |
| `revim_find`, `revim_node` | Find parts; read everything about one |
| `revim_explain` | Built-in answers, such as what a change could affect |
| `revim_edit` | Up to 200 edits, applied together or not at all. `dryRun` only checks them |
| `revim_vision` | The goal, each requirement, and what nobody has confirmed |
| `revim_resources` | Hardware and tool names of this computer |
| `revim_undo` | Undo the last edit of this session |
| `revim_refresh` | Read the source again |
| `revim_show` | Play a step-by-step explanation in the open editor |

```json
{ "mcpServers": { "revim": { "command": "node", "args": ["path/to/revim.cjs", "mcp"] } } }
```

An agent without MCP can write the same edits to a file and run `revim edit edits.json <folder>`. `GRAPH_EDIT_SCHEMA` in `packages/core/src/edit.ts` is the exact shape:

```json
[{ "op": "add_node", "id": "refunds", "title": "Refunds", "kind": "feature", "planned": true },
 { "op": "connect", "source": "refunds", "target": "file:src/pay.ts" }]
```

An agent may suggest a requirement, link code and tests to it, and record a failure. It cannot approve a requirement or confirm a result:

```json
[{ "op": "add_requirement", "id": "requirement:refund", "title": "Refund an order", "criteria": ["The buyer gets a message"] },
 { "op": "link_requirement", "id": "requirement:refund", "nodeIds": ["file:src/pay.ts"] }]
```

Parts found in source can be renamed, described and grouped, but not removed.

## Add a language

Write a `LanguageAdapter` (`packages/analyzer/src/facts.ts`) that turns one file into facts: exports, imports, routes, requests, tables and a stated purpose. Add it to `LANGUAGES` in `languages.ts`. `go.ts` is the shortest example. Never run the code, and report a syntax problem instead of throwing.

## Add an AI service

A service that speaks the OpenAI chat format needs no code. For another protocol, add a branch to `complete()` in `apps/vscode-extension/src/ai.ts`. `assistantPrompt` and `readAssistantReply` in core stay the same, so the answer is checked in the same way.

## Add a host

The editor is one function: `mountEditor(root, host)` from `@revim/editor`. A host implements `EditorHost` in `packages/editor/src/host.ts`:

- `post(message)` and `onMessage(listener)` carry the messages defined in that file.
- `getState()` and `setState(value)` keep view preferences.
- `capabilities` turns features off. A read-only host sets `edit: false`, and the editing controls are disabled.
- `mascot(name)` returns an image address.

Two hosts exist. `hosts/vscode.ts` is the full editor. `hosts/static.ts` is 30 lines and powers the HTML export, so start there.

## Add an icon or a node kind

Icons are single paths on a 24-unit grid, drawn with a 1.7-unit round stroke.

```ts
registerIcon("notebook:cell", { path: "M4 5h16v14H4z", tone: "cyan", category: "source", label: "Notebook cell" });
registerKindIcon("notebook:cell", "notebook:cell");
```

Use a namespaced kind such as `notebook:cell`. The format accepts it, and hosts that don't know it show the default icon. Run `npm run assets` to add the icon to the catalog.

## Produce a document from another tool

Write a `.revim` file and check it with `validateRevim` or the `validate` command. Follow the [format](../specifications/revim-format-v1.md), and in particular:

- Give each node an ID that stays the same between runs, or saved layout is lost.
- Add an `evidence` entry for each claim or connection you call confirmed.
- Do not tag your nodes `auto-generated`. The built-in analyzer replaces nodes with that tag.

## Play an explanation

Send a [protocol 1.0](../specifications/explanation-protocol-v1.md) object. `validateExplanation(value, document)` checks it first.

## Domain adapters

`RevimDomainAdapter` in `packages/core/src/index.ts` describes how an analyzer would plug in. Nothing uses it. Languages use the narrower `LanguageAdapter`, so expect this one to change when a non-software domain is added.
