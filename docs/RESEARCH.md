# Initial Research

> Historical notes from the first milestone. Revim now has its own layout and grouping; see [DECISIONS.md](DECISIONS.md).

## VS Code Custom Editors

VS Code's Custom Text Editor is the first implementation choice: it uses a
text-backed `TextDocument`, supports save and undo integration, and renders
through an isolated webview. Revim uses this API for `.revim` documents.

## React Flow

`@xyflow/react` provides mature node editing, selection and edges, but adding
it through npm and a bundler is not necessary for the first native document.
The initial editor remains dependency-free and preserves room to evaluate a
full React/React Flow integration against ELK layout needs.

## ELK.js

ELK.js is a capable layout engine, but automatic layout is deferred until
stable semantic analysis exists. A saved node position is presentation data and
must not be invented for an unverified graph.

## Tree-sitter and LSP

Repository analysis will begin with conservative TypeScript/JavaScript adapters.
Tree-sitter is a candidate for syntax indexing; language-specific precision
should be measured against the Language Server Protocol before custom parsing
becomes a dependency.

## Initial analyzer implementation

The first indexing pass uses the TypeScript compiler's parser to extract
statically declared imports, re-exports, dynamic imports, and `require()` calls
from JavaScript and TypeScript. This avoids regular-expression parsing and needs
no network service. It records source-file edges and external package nodes,
with file/line evidence. It resolves `paths` mappings declared directly in
discovered `tsconfig.json` and `jsconfig.json` files. It does not claim
semantic, framework, or runtime relationships; inherited `extends` mappings
and unresolved relative imports are not inferred.
