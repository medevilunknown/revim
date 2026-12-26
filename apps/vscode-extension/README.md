# Revim

See what your AI builds. Revim draws your codebase as a map you can read: features first, then files, with the evidence behind every connection.

## Getting started

1. Open a project folder you trust. Revim reads TypeScript, JavaScript, Python, Go, Java, Kotlin, C#, C, C++, PHP, Ruby, Rust, Dart, Swift and SQL.
2. Run **Revim: Analyze Workspace** from the Command Palette.
3. Revim creates `architecture.revim` and opens it. Double-click a part to look inside.

The Revim icon in the Activity Bar lists the same parts as text.

## Reading the map

- **Solid** wires are backed by a recorded import. **Dashed** wires are worked out from structure. **Dotted** wires are planned.
- Select a part to see why it exists, what it connects to, what could be affected by a change, and its source.
- The questions under **Ask Revim** are answered from the map itself, with no AI and no network.
- Drag parts to arrange them, or press `A` to arrange the current view. Changes are saved for you, unless you turn off `revim.saveAutomatically`.
- Press `/` to search, `F` to fit, `H` for history and `I` to hide the inspector.

## Compare your goal with the code

Press `V`. Write what the product should do, add requirements, and say how you will know each one works. Select a part of the map and link it. Revim shows what has no code, what nobody has confirmed, and what changed after you confirmed it. **Copy a task for your coding agent** hands over the gap.

Only you can approve a requirement or confirm that it works. An agent can suggest.

## Use your coding agent

Run **Revim: Connect Your Coding Agent**. Claude Code, Codex, Gemini CLI, Copilot, Cursor and other MCP agents can then read the map and change it while you watch. Try "Group the payment files in Revim" or "Plan refunds on the map first". An agent cannot change your code through Revim.

## Use your own AI

Type a question under **Ask Revim** and choose a model: one from VS Code, Ollama on your computer, Claude, or any service that speaks the OpenAI chat format. Revim asks before sending anything and lists suggested map changes with an **Apply** button. It remembers your latest questions, its suggestions and what you applied, until you choose **Start a new conversation** in the **+** menu. Keys are kept in your system's secret storage. Your provider may charge you. **Revim: Disconnect the AI and Delete Its Key** removes it.

## Live updates

Revim updates the map when you save source files. Your layout, groups, names and notes are kept. If a file has a syntax error, its last good version stays on the map until it is fixed. Analysis stops at 5,000 files.

## Limits

Runtime behaviour and other languages are not analysed. Routes are found for Express-style, Next.js and Flutter code only. "Implemented" means found in source, not tested. Groups are guesses until you name them.

## Privacy

Revim works offline, needs no account and collects no telemetry. It sends something about your project only if you choose an AI and agree. It asks GitHub for new versions every few hours and installs them; the `revim.autoUpdate` setting turns that off. It reads files only in folders you have trusted.

[File format](https://github.com/medevilunknown/revim/blob/main/specifications/revim-format-v1.md) · [Report a problem](https://github.com/medevilunknown/revim/issues)
