# Revim

See what your AI builds. Revim draws your codebase as a map you can read: features first, then files, with the evidence behind every connection.

## Getting started

1. Open a project folder you trust. Revim reads more than 100 languages and formats, each to a [stated level](https://github.com/medevilunknown/revim/blob/main/docs/LANGUAGES.md).
2. Run **Revim: Analyze Workspace** from the Command Palette.
3. Revim creates `architecture.revim` and opens it. Double-click a part to look inside.

The Revim icon in the Activity Bar lists the same parts as text.

## Reading the map

- **Solid** wires are backed by a recorded import. **Dashed** wires are worked out from structure. **Dotted** wires are planned.
- Select a part to see why it exists, what it connects to, what could be affected by a change, and its source.
- Checking a change? Compare with a commit. **Worth a second look** lists checks that were taken out, access rules that changed, ignored errors, weaker tests documents that still describe the earlier version, and work that nothing connects with your request, with no AI. For a changed rule or price it names the routes and pages where it comes out.
- New to the project? Choose **Explain this project**. It says where the code starts, how its parts fit together and what to read first, with no AI.
- The questions under **Ask Revim** are answered from the map itself, with no AI and no network. Each answer starts with a conclusion, such as what could break and which tests to run, and lists the lines of code behind it. Click one to open it.
- Drag parts to arrange them, or press `A` to arrange the current view. Changes are saved for you, unless you turn off `revim.saveAutomatically`.
- Press `/` to search, `F` to fit, `H` for history and `I` to hide the inspector.

## See what changed and who uses it

Open **More actions** and choose **What changed since the last commit**. For TypeScript and JavaScript, Revim shows which value, condition or calculation is different, old and new. Values in JSON and YAML settings are compared too. **Used by** lists code that names the changed part. **Could also be used by** lists code that hands on a whole library, so it may use it. Uses are followed in TypeScript, JavaScript, Python, Java, Kotlin, Dart, Rust, C# and Go. [How often this is right](https://github.com/medevilunknown/revim/blob/main/benchmarks/README.md#accuracy)

## Compare your goal with the code

Press `V`. Write what the product should do, add requirements, and say how you will know each one works. Select a part of the map and link it. Revim shows what has no code, what nobody has confirmed, and what changed after you confirmed it. **Copy a task for your coding agent** hands over the gap.

Only you can approve a requirement or confirm that it works. An agent can suggest.

## Use your coding agent

Run **Revim: Connect Your Coding Agent**. Claude Code, Codex, Gemini CLI, Copilot, Cursor and other MCP agents can then read the map and change it while you watch. Try "Group the payment files in Revim" or "Plan refunds on the map first". These connections change the map, never your code.

## Use your own AI

Type a question under **Ask Revim** and choose a model: Claude Code with your own plan, one from VS Code, Ollama on your computer, Claude, or any service that speaks the OpenAI chat format. Revim asks before sending anything.

- **Follow it as it works.** The panel shows the thinking when the AI shares it, each step and the answer.
- **Contradictions are flagged.** If an answer contradicts itself, the map or an earlier answer, Revim asks the AI to check it once and shows what still does not fit. It compares fixed sentence patterns, so it can miss some.
- **You approve map changes.** Suggestions are listed with an **Apply** button, and you can undo them.
- **It remembers.** Your latest questions, its suggestions and what you applied are kept until you choose **Start a new conversation** in the **+** menu.

Keys are kept in your system's secret storage. Your provider may charge you. **Revim: Disconnect the AI and Delete Its Key** removes it.

## Let Claude Code do the work

With Claude Code installed, choose **Manual**, **Accept edits**, **Plan** or **Auto** beside the question box and describe the task. Claude Code then works on your code in the chat, not in a terminal. You see each step, and its questions, plans and permission requests have buttons there. Your next message continues the same session. Closing the map stops it.

When it finishes, Revim compares the code itself and shows what changed, so you do not have to rely on the summary. **History** keeps which tools, files and commands were used, and the tokens and cost that Claude Code reported.

## Remember what you decided

Press `V` and choose **Remember something** to note a decision, a rule, a fact or an attempt that failed. Agents see the notes you approved. A fact stops counting when its code changes, until you say that it still holds.

## Keep track of costs

Press `V` and choose **Add a cost** to record an amount with its source and date. Revim adds up approved amounts of the same currency, period and certainty, and names what it left out. It looks up no prices.

**Try quantities** shows what it would cost with, for example, 500 people who each watch 30 minutes. You can put several of these side by side.

## Find unused and repeated code

Open **More actions** and choose **Look for unused and repeated code**. Revim marks the parts with code nothing uses, circular imports and code that appears twice. This works for TypeScript and JavaScript, and nothing is removed.

## Run your checks in a sandbox

With Docker running, Revim can test your last commit without giving the project's code your network, other files or settings. Open **More actions**, then **Parts library**, and add **Checks only** to the Engineering Map. Select it there and press **Prepare in the sandbox**. Press Enter in the terminal, read what would run, and agree. Scans run outside the sandbox. Agents do too, unless you use `revim run --sandbox --agent-image` in a terminal. [What it does not stop](https://github.com/medevilunknown/revim/blob/main/docs/THREAT-MODEL.md#the-sandbox-for-checks)

## Live updates

Revim updates the map when you save source files. Your layout, groups, names and notes are kept. If a file has a syntax error, its last good version stays on the map until it is fixed. Analysis stops at 5,000 files.

## Limits

Runtime behaviour is not analysed. Routes are found for common web frameworks only. "Implemented" means found in source, not tested. Groups are guesses until you name them.

## Privacy

Revim works offline, needs no account and collects no telemetry. It sends something about your project only if you choose an AI and agree. It asks GitHub for new versions every few hours and installs them; the `revim.autoUpdate` setting turns that off. It reads files only in folders you have trusted.

[File format](https://github.com/medevilunknown/revim/blob/main/specifications/revim-format-v1.md) · [Report a problem](https://github.com/medevilunknown/revim/issues)
