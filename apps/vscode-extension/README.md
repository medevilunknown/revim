# Revim

Visual understanding for software repositories, directly in VS Code.

Revim opens `.revim` JSON documents as interactive architecture diagrams and can create an initial import graph from TypeScript and JavaScript workspaces.

## Getting started

1. Install Revim in VS Code 1.96 or newer.
2. Open a trusted repository folder in VS Code.
3. Run **Revim: Analyze Workspace** from the Command Palette and choose a folder if the workspace has multiple roots.
4. Revim creates `architecture.revim` in that folder and opens it in the visual editor.
5. Select nodes to inspect their details, source references, and a line-numbered source preview. Drag nodes to adjust the layout, then save normally.

Newly analyzed nodes are grouped by their connections, with import-related files placed near each other.
The canvas has no fixed edges. Scroll or use the zoom controls to zoom from 5% to
400%. Drag the canvas background to pan, drag nodes to arrange them, and choose
**Fit** to center the whole graph. Use the search box to find nodes.
Click a node to show its connected lines. Click a line to highlight and inspect
the connection. Connections are read-only in the editor.

You can also generate the file directly from a terminal, without opening VS Code:

```sh
node "$HOME/Downloads/revim/apps/vscode-extension/out/analyze-cli.cjs" "$PWD"
```

Use `--force` before the folder path to regenerate an existing diagram. Without
`--force`, the CLI refuses to overwrite an existing `architecture.revim`.

## File format

Revim uses a versioned, human-readable JSON format with nodes, relationships, and saved positions. See the [format specification](https://github.com/medevilunknown/revim/blob/main/specifications/revim-format-v1.md).

## Analysis coverage

The initial analyzer indexes `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.mts`,
and `.cts` files, excluding common generated and dependency directories. It
shows source files and external packages connected by statically declared
imports, exports, `require()` calls, and dynamic imports. Unconfigured aliases,
inferred business features, runtime behavior, and non-JavaScript languages are
not yet analyzed. Path aliases declared in discovered `tsconfig.json` and
`jsconfig.json` files are resolved. Analysis is capped at 5,000 files per run.

Regenerating an existing diagram requires confirmation. Revim retains manual
nodes and relationships, annotations, saved views, and prior generated-node
positions when their identities remain stable.

## Privacy

Revim runs locally, requires no account or API key, and sends no repository content to external services. It includes no telemetry.

## Feedback

Report problems or request features on [GitHub](https://github.com/medevilunknown/revim/issues).
