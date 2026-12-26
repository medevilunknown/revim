# Persistent Development Record

## Current milestone

M3 — Initial repository analysis

## Completed

- Monorepo foundation and Apache-2.0 license
- Revim 1.0 core types
- Format validator, parser and deterministic serializer
- Public JSON Schema and format specification
- VS Code custom text editor registration
- Interactive webview canvas with pan, zoom, drag, search, inspector and minimap
- Local line-numbered source preview for selected nodes
- Visual undo/redo for node movement
- Source-navigation message path
- Social media sample document
- Workspace-bound source navigation
- Initial product charter
- CI and VS Code launch configuration
- GitHub Release VSIX packaging workflow
- Command-driven TypeScript/JavaScript import graph generation
- TypeScript path alias resolution and visual edge routing across the full graph
- Standalone Node CLI for creating architecture documents from a terminal

## Pending

- M2 node and connection editing
- Broader TypeScript/JavaScript symbol and framework analysis
- Support for additional languages and SQL schema relationships
- Live file observation and reconciliation
- Visual snapshots and history
- MCP and agent integrations

## Architecture decisions

- `.revim` is JSON for human and Git friendliness.
- Custom Text Editor is preferable to a binary custom editor in M1.
- Semantic nodes and relationships are separate from saved positions.
- No external runtime service or AI API is required.
- TypeScript compiler parser provides deterministic JavaScript/TypeScript import extraction.
- The initial webview is dependency-free; React Flow and ELK remain evaluated
  options rather than current dependencies.

## Known issues

- Analyzer does not infer business features, runtime behavior, or non-JavaScript languages.
- Path alias configuration inherited only through `tsconfig` `extends` is not resolved.
- No automated VS Code UI test runner exists in this foundation.

## Security concerns

- Webview script is loaded only from extension media with a nonce and CSP.
- Analysis requires workspace trust and caps each run at 5,000 source files.
- Relative source paths are normalized and paths escaping the workspace are rejected.
- Repository content is not transmitted externally.

## Next actions

1. Add richer symbol and framework relationship extraction.
2. Support more languages and SQL schema relationships.
3. Add live file observation and visual change reconciliation.

## Latest verification

- `npm run check`: passed; 6 analyzer/CLI tests and 2 format tests.
- `npm run package:vsix`: produced an installable VSIX with the parser bundled.
- Analyzer smoke test on this repository: 9 source files, 19 nodes, 19 import edges; generated document passed format round-trip validation.
- No performance benchmark has been run.
