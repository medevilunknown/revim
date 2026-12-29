# Revim Format 1.0

A `.revim` file is UTF-8 encoded JSON. It is a visual architecture document,
not source code. Source code remains authoritative.

## Top-level fields

- `schema`: the public JSON Schema URI.
- `formatVersion`: exactly `"1.0"`.
- `project`: project name and optional description.
- `nodes`: stable semantic nodes.
- `relationships`: typed semantic edges.
- `views`: optional saved presentation views.
- `annotations`: optional human annotations.
- `evidence`: optional registry of where statements come from.
- `vision`: optional goal of the product, in a person's words.
- `requirements`: optional list of what the product should do.
- `costs`: optional list of what the project costs, each amount with its source and date.
- `scenarios`: optional list of quantities to try out against the recorded prices. A scenario holds no amounts.
- `setAside`: optional list of review findings that a person set aside, each with the reason. It holds digests and no code, and an entry counts only with a trusted signature.

What these mean is in the [semantic graph specification](semantic-graph-v1.md).

## Stable identities

Node `id` values must be unique within a document. Generated identifiers must
remain stable across source moves and refactors when evidence supports identity.

## Relationships and connector ports

Relationships identify source and target node IDs. Optional `sourcePort` and
`targetPort` values (`top`, `right`, `bottom`, or `left`) preserve a user's
connector attachment points. Omitting either value allows the editor to choose
a side from the current node layout.

## Source references

Source references are relative to the workspace or document location and contain
a path, optional 1-based line and optional symbol name. They are navigational
evidence, not embedded source.

On a whole file (a source without `symbol`), three optional digests help to notice change: `fingerprint` for the
file, `internals` for functions that other files cannot use directly, and `relies` for the code in other files that
this one uses, directly or through others. A digest cannot be turned back into code.

## Presentation and views

Optional node `presentation` holds `title`, `summary`, `tone` and `icon`. It changes how
a node looks, never what it means, and comparisons ignore it. `tone` is one of violet,
blue, green, teal, cyan, amber, orange, pink or neutral. An unknown `icon` falls back to
the icon for the node's kind.

A view may record `scopeId`, the node that was open when it was saved. If that node no
longer exists the document is still valid and the view opens the overview.

## Generated content

The built-in analyzer owns nodes tagged `auto-generated`, relationships whose ID starts
with `import:`, `group-dependency:`, `source-ref:`, `request:`, `data-access:`,
`table-reference:` or `table-definition:`, and evidence whose ID starts with `import-site:`,
`route-site:`, `table-site:`, `query-site:`, `request-site:` or `doc:`. It replaces these on every run. Everything else is
kept, so do not use these tags and prefixes for content you write.

Edits made by an AI or agent use connection IDs of the form `link:source->target:kind` and
add one evidence entry of kind `agent-report` that names the author and reason. That kind
records who said something. On its own it does not support a confirmed claim made through
the edit tools.

## Vision and requirements

`vision` has a `statement`, `approval`, `statedBy`, and optional `budget` and `resources`. Both
optional fields are free text, never measured.

A requirement has `id`, `title`, `approval`, `requestedBy` and `criteria`, and optionally `purpose`,
`priority` (`must`, `should`, `could`), `nodeIds`, `dependsOn`, `budget`, `questions` and `history`.

```json
{
  "id": "requirement:live", "title": "Watch friends live", "priority": "should",
  "approval": "approved", "requestedBy": "someone using the editor",
  "criteria": [{ "id": "criterion-1", "text": "A viewer sees the picture within five seconds" }],
  "nodeIds": ["file:web/live.ts"]
}
```

- `approval` is `approved` or `suggested`. Revim's tools let only a person write `approved`.
- A criterion may have `result` (`passed` or `failed`), `checkedBy`, `checkedAt`, `evidenceRefs`, and
  `basis`: a digest of what the confirmation rests on: the linked parts, their connections, the code inside them, the
  linked tests, and code in other files that they use where `relies` is known. If it no longer matches, the result is
  shown as "Check again". It starts with the number of its version, `2:` or `3:`; a basis without one is version 1 and
  covers names, exports and connections only.
- `nodeIds` may name parts that no longer exist. That is information and must be kept.
- The state of a requirement is never stored. Readers compute it, so it cannot go out of date.

## Costs

A cost has `id`, `title`, `kind`, `approval` and `statedBy`. `kind` is `recorded`, `price`, `allocated`,
`estimated`, `forecast` or `unknown`.

```json
{
  "id": "cost:database", "title": "Database", "kind": "recorded", "amount": "25.00", "currency": "USD",
  "per": "month", "source": "Invoice of December 2026", "checkedAt": "2026-12-01",
  "approval": "approved", "statedBy": "someone using the editor", "nodeIds": ["file:server/db.ts"]
}
```

- Every kind except `unknown` needs `amount`, `currency`, `per`, `source` and `checkedAt`. A document with
  an amount that lacks one of them is invalid. An `unknown` cost has no `amount`; show it as unknown, not as zero.
- `amount` is a decimal in text, with at most eight places, so that it is never rounded.
- `allocated`, `estimated` and `forecast` also need `workedOut`.
- `provider`, `region`, `allowance`, `minimum` and `nodeIds` are optional. `nodeIds` may name lost parts.
- A reader shows the source and date wherever it shows the amount.

## Writing

Object keys are sorted. A value that fits on one line of 140 characters is written on one
line. This keeps files small and Git changes readable; readers must accept any JSON layout.

## Conflicts

Two branches that change different parts merge as text. If Git reports a conflict, resolve it as in any
JSON file and run `revim validate`. Generated content may be taken from either side, because the next
analysis replaces it.

## Compatibility

New optional fields may be added within a minor format iteration. Breaking
changes require a new `formatVersion` and an explicit migration.

## Additive semantic foundation

Optional `parentId` establishes nested containment without turning dependency
edges into hierarchy. Parents must exist and containment must be acyclic.
Built-in kinds now also include application, system, subfeature, logic and source;
adapters may use namespaced identifiers such as `notebook:cell`.
Revim itself writes `notebook:cell` for the cells of a Python notebook, as children of the
notebook's file. Their relationships start with `cell-import:` or `cell-use:` and repeat in
detail what the file's own relationships say, so count one or the other, not both.

Optional document `evidence` entries have stable IDs, a kind, summary, and optional
source, revision and capture timestamp. Node and relationship `evidenceRefs`
reference this registry. Legacy relationship `evidence` strings remain descriptive
text for compatibility. Evidence presence is provenance, not proof of correctness.

Node `claims` independently record a plane (`desired`, `documented`, `detected`,
`built`, `deployed`, `observed`, `verified`), certainty (`confirmed`, `inferred`,
`proposed`, `unknown`), text and evidence references. Confirmed claims require at
least one evidence reference. A detected source file does not establish tested,
deployed or observed behavior. Existing `verified` remains a legacy display field;
new integrations should use scoped claims instead.

`descriptionCollapsed` is presentation only. Presentation must not mutate source.
Relationships additionally support imports, calls, implements and tests, optional
certainty, and namespaced types. Unknown domain types must have a readable fallback.

The JSON Schema describes shape. The SDK also checks identity uniqueness, endpoint
integrity, evidence references, finite positions and containment cycles; JSON Schema
alone cannot establish those cross-reference invariants. Source navigation must be
confined by the host to its authorized workspace. Parsing never follows references
or reads artifacts. New fields are optional; no migration is necessary for these
additions. No older version migration is implemented because only 1.0 is supported.
