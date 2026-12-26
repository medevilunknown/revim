# Revim Product Charter

Revim is a local-first visual understanding layer for existing software
development workflows. It makes features, implementation structure,
dependencies and change evidence inspectable without replacing source code,
Git or coding agents.

## Success metric

Human understanding: a user should be able to inspect an architecture document,
connect it to source, understand uncertainty and preserve the graph as the
repository evolves.

## MVP

- Open and edit `.revim` documents in VS Code.
- Visualize feature and implementation nodes and typed relationships.
- Navigate to source references.
- Preserve layout across save and reopen.
- Undo and redo canvas edits.
- Operate without accounts, API keys or network services.

## Non-goals

Revim does not generate source code, replace IDE editing, provide autonomous
coding, act as a proprietary visual programming language or silently treat
presentation changes as source modifications.
