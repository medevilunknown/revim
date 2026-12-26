# Tool registry

Each file in `tools/` describes one tool: what it does, how to recognise it, what it may access, what it costs and where those facts came from. Revim shows them and uses them to say what a project already has. **Revim never installs, downloads or starts a tool because of a manifest.**

A manifest is a description, not a recommendation and not a security review.

## Add or correct a tool

1. Copy a file in `tools/` and name it after the tool's `id`.
2. Look every fact up at its source. Put the page and the date in `checked`. If you cannot confirm something, leave it out or say so in `limits`.
3. Run `npm run registry`. It checks every manifest and writes `index.json`.
4. Open a pull request with both files.

To describe a tool for one project only, put the same kind of file in a `revim-tools` folder in that project. It gets the same checks.

## What gets refused

- Unknown fields. There is no field for an install command, a script or a prompt, on purpose.
- Links that are not https, paths that leave the project, and hidden control characters.
- Text that instructs an agent. Reviewers read `summary` and `limits` as untrusted text.

## Reviewing a change

Check the licence and links yourself, compare `permissions` with what the tool really does, and be suspicious of a new repository that carries a familiar name. Claims about speed or savings need an independent, reproducible measurement; otherwise say who made the claim.

The full list of fields is `ToolManifest` in [`packages/core/src/tools.ts`](../packages/core/src/tools.ts).
