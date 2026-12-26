# Revim

**Code Visualisation Reimagined — see what your AI builds.**

Revim is an open-source, local-first visual understanding layer for VS Code. It
separates software semantics from visual presentation and keeps source code
authoritative.

## Current milestone

**M3 — Initial repository analysis**

The initial implementation includes:

- a versioned, human-readable `.revim` JSON format;
- format validation and deterministic serialization;
- a VS Code custom text editor;
- a local TypeScript/JavaScript analyzer that creates `architecture.revim`;
- pan, zoom, node selection, dragging, search, inspector, line-numbered source preview and source navigation;
- layout-preserving save and reopen behavior.

In a trusted VS Code workspace, run **Revim: Analyze Workspace** from the Command
Palette. Revim scans TypeScript and JavaScript files, maps static imports, then
creates or updates `architecture.revim` in the selected workspace folder.
Analysis is local-only. Regeneration asks before replacing the diagram and
preserves manual nodes, connections, annotations, saved views, and existing
generated-node positions when possible.

## Install from Terminal

Build and install the VS Code extension from this repository:

```sh
git clone https://github.com/medevilunknown/revim.git "$HOME/Downloads/revim"
cd "$HOME/Downloads/revim"
npm ci
npm run package:vsix
code --install-extension "$PWD/revim-vscode.vsix" --force
```

On macOS, if `code` is not on your `PATH`, use VS Code's bundled CLI instead:

```sh
"/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code" \
  --install-extension "$HOME/Downloads/revim/revim-vscode.vsix" --force
```

## Create a diagram from Terminal

From the root of any TypeScript or JavaScript repository, run:

```sh
REVIM_DIR="$HOME/Downloads/revim"
node "$REVIM_DIR/apps/vscode-extension/out/analyze-cli.cjs" "$PWD"
```

If `architecture.revim` already exists, regenerate it with:

```sh
REVIM_DIR="$HOME/Downloads/revim"
node "$REVIM_DIR/apps/vscode-extension/out/analyze-cli.cjs" --force "$PWD"
```

Regeneration preserves compatible manual content and saved node positions.
Alternatively, open the workspace in VS Code and run **Revim: Analyze Workspace**
from the Command Palette.

The first analyzer supports TypeScript and JavaScript import relationships. It
resolves configured `paths` mappings from discovered `tsconfig.json` and
`jsconfig.json` files. It does not yet infer business features, runtime behavior,
framework routes, or relationships in other languages.

## Development

Requirements: Node.js 20+ and npm.

```sh
npm install
npm run build
npm test
```

Open this repository in VS Code and press `F5` to launch the Extension Development Host.

You can also install a downloaded VSIX by choosing **Extensions: Install from VSIX...**
from the VS Code Command Palette.

## Repository layout

- `apps/vscode-extension/` — VS Code custom editor
- `packages/core/` — shared graph and validation types
- `packages/format/` — Revim format implementation
- `examples/` — sample visual documents
- `specifications/` — format and architecture specifications
- `docs/` — development record and research

## Privacy

Revim does not require an account or API key. The extension performs no telemetry
and sends no repository content to external services.
