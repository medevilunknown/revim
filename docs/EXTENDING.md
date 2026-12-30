# Extending Revim

## Connect an agent

`revim mcp <folder>` is an MCP server over standard input and output. It supports the 2026-07-28 protocol and the older handshake.

| Tool | Use |
|---|---|
| `revim_overview` | One level of the map, and its revision |
| `revim_outline` | Every file in short text, with what it uses and which code is missing |
| `revim_find`, `revim_node` | Find parts; read everything about one |
| `revim_review` | What in a change deserves a second look: access rules, removed checks, protections, ignored errors, silenced warnings, weaker tests, money figures, new packages, documents left behind. `comesOutAt` names the routes and pages where the changed code comes out, and the way there. What goes beyond a request is told when `revim_task` finishes. Findings that a person set aside are listed apart, with the reason. Agents cannot set any aside |
| `revim_explain` | Without an id, the whole project for someone new to it. With one, built-in answers about that part, such as what a change could affect |
| `revim_edit` | Up to 200 edits, applied together or not at all. `dryRun` only checks them |
| `revim_vision` | The goal, each requirement, and what nobody has confirmed |
| `revim_costs` | Recorded costs, each with its source, date and the parts it pays for, and what adds up |
| `revim_memory` | Decisions, rules, facts and failed attempts that still count, and how many need another look |
| `revim_users` | Who uses one function, method or type, directly or through other code |
| `revim_inspect` | Unused code, circular imports and repeated code in TypeScript and JavaScript |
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

Describe it in a JSON file in `revim-languages/` at the top of your project. Revim's own code does not change, and anyone who gets the project gets the language. To share it more widely, send the file.

```json
{
  "id": "shoplang",
  "name": "ShopLang",
  "files": ["*.shop"],
  "comments": { "line": ["#"], "block": ["/*", "*/"] },
  "symbols": ["(pub|async)* rule {name}", "table {name}"],
  "imports": [{ "match": "use {path}", "resolve": { "by": "path", "extensions": [".shop"], "roots": ["lib"] } }],
  "concepts": { "waiting": "wait" },
  "about": { "paradigms": ["rule-based"], "memory": "Garbage collection", "runs": "Interpreted" },
  "limits": "Rules called through a variable are not linked."
}
```

Check it, and see what it finds in a real file:

```sh
node ~/revim/apps/vscode-extension/out/revim.cjs languages --check revim-languages/shop.json example.shop
```

A pattern describes the start of a line. It is not a regular expression, so a wrong one cannot stall Revim.

| Part | Matches |
|---|---|
| `{name}` | One name |
| `{module}` | A name with parts, such as `shop.cart` or `shop::cart` |
| `{path}` | A text in quotes or `< >` |
| `{word}` | A word that is not kept |
| `(a\|b)` | One of these |
| `(a\|b)?` | One of these, or nothing |
| `(a\|b)*` | Any number of these |

`resolve.by` says how an import finds its file:

| Value | Use when an import names |
|---|---|
| `path` | A file. `extensions` are tried at the end and `roots` are folders to look in |
| `module` | A module whose parts are folders. Needs `separator` and `extensions` |
| `declared` | Something that a file declares, with `package` as the pattern for its namespace. Needs `separator` |
| `library` | Code outside the project |

`missing` may be `external` (show it as a library), `report` (say that it was not found) or `ignore`.

Other fields: `type` (`code` or `format`), `quotes`, `tripleQuotes`, `ignoreCase`, `package`, and `implicit`, the reason a file may have no connections. A description cannot replace a language that Revim already reads.

**To add a language to Revim itself,** put the same description in `packages/analyzer/src/library/`, where regular expressions are allowed, and add a sample to `packs.test.js`. The tests fail when a level is claimed that no sample shows. A language that needs a real parser implements `LanguageAdapter` (`packages/analyzer/src/facts.ts`). `go.ts` is the shortest example. Never run the code, and report a syntax problem instead of throwing.

## Draw a program from its compiler

A compiler knows more than the text shows. `readProgram` in `packages/core/src/programs.ts` reads the output of `anvil graph`, the compiler of Mend:

```sh
anvil graph shop.mend > shop.json
node ~/revim/apps/vscode-extension/out/revim.cjs program shop.json   # writes shop.revim
```

A web page can show the same map and keep it in step with an editor. The build writes `program.js` and `editor.css` into `apps/vscode-extension/out/`. Put them in a frame that holds `<div id="revim"></div>`, served from the same address as your page. All messages from the frame have `from: "revim"`.

| Direction | Message | Meaning |
|---|---|---|
| From the frame | `ready` | It can show something |
| To the frame | `program` with `graph`, `source` and maybe `theme` | Show this version, and remember the one before |
| From the frame | `shown` with `functions`, `broken` and `changes` | What is on screen. `changes` is text, or null |
| From the frame | `failed` with `message` | This is not a graph that Revim reads |
| To the frame | `compare` | Mark what changed since the version before |
| From the frame | `source` with `line` and `symbol` | The reader wants to see this place in the source |
| To the frame | `theme` with `light` or `dark` | Change the colours |

## Add an AI service

A service that speaks the OpenAI chat format needs no code. For another protocol, add a branch to `complete()` in `apps/vscode-extension/src/ai.ts`. `assistantPrompt` and `readAssistantReply` in core stay the same, so the answer is checked in the same way.

## Add a host

The editor is one function: `mountEditor(root, host)` from `@revim/editor`. A host implements `EditorHost` in `packages/editor/src/host.ts`:

- `post(message)` and `onMessage(listener)` carry the messages defined in that file.
- `getState()` and `setState(value)` keep view preferences.
- `capabilities` turns features off. A read-only host sets `edit: false`, and the editing controls are disabled.
- `mascot(name)` returns an image address.

Three hosts exist. `hosts/vscode.ts` is the full editor. `hosts/static.ts` is 30 lines and powers the HTML export, so start there. `hosts/program.ts` shows one program inside another web page.

## Add an icon or a node kind

Icons are single paths on a 24-unit grid, drawn with a 1.7-unit round stroke.

```ts
registerIcon("ml:layer", { path: "M4 5h16v14H4z", tone: "cyan", category: "source", label: "Model layer" });
registerKindIcon("ml:layer", "ml:layer");
```

Use a namespaced kind such as `ml:layer`. The format accepts it, and hosts that don't know it show the default icon. Run `npm run assets` to add the icon to the catalog.

## Produce a document from another tool

Write a `.revim` file and check it with `validateRevim` or the `validate` command. Follow the [format](../specifications/revim-format-v1.md), and in particular:

- Give each node an ID that stays the same between runs, or saved layout is lost.
- Add an `evidence` entry for each claim or connection you call confirmed.
- Do not tag your nodes `auto-generated`. The built-in analyzer replaces nodes with that tag.

## Play an explanation

Send a [protocol 1.0](../specifications/explanation-protocol-v1.md) object. `validateExplanation(value, document)` checks it first.

## Domain adapters

`RevimDomainAdapter` in `packages/core/src/index.ts` describes how an analyzer would plug in. Nothing uses it. Languages use the narrower `LanguageAdapter`, so expect this one to change when a non-software domain is added.
