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

## Compatibility

New optional fields may be added within a minor format iteration. Breaking
changes require a new `formatVersion` and an explicit migration.
