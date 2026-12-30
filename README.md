<p align="center"><img src="assets/brand/readme-banner.png" alt="Revim: see what your AI builds" width="840"></p>

<p align="center">
  <b>Your code as a map you can read, inside VS Code.</b><br>
  See what your AI built, what is missing, and what nobody has checked.
</p>

<p align="center">
  <a href="https://github.com/medevilunknown/revim/actions/workflows/ci.yml"><img src="https://github.com/medevilunknown/revim/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-F97316" alt="Apache 2.0 license"></a>
  <img src="https://img.shields.io/badge/status-early%20version-58B957" alt="Early version">
</p>

<p align="center">
  <a href="#install">Install</a> &nbsp; <a href="#how-it-works">How it works</a> &nbsp; <a href="#connect-your-coding-agent">Connect your agent</a> &nbsp; <a href="#what-is-done-so-far">What is done</a> &nbsp; <a href="#learn-more">Documents</a>
</p>

![A tour in five steps: the map of a small social app, one part selected, the files inside it, what could break if a file changes with the lines of code behind the answer, and a failing requirement](docs/images/tour.gif)

## Why Revim

AI can write a feature in minutes. Reading fifty changed files to find out what it really did takes much longer. Revim draws the project instead, so you can answer three questions:

| Question | Where Revim answers it |
|---|---|
| **What is in here?** | A map of features. Open one to see its files, and select a file to see its code, connections and tests |
| **What happens if I change this?** | One click lights up everything that relies on it |
| **Is it what I asked for?** | You write the goal. Revim shows which parts have code, which have none, and which nobody has checked |

It runs on your computer. There is no account and no telemetry, and nothing about you or your project is sent anywhere unless you connect an AI and agree.

## Benchmarks

[RevimBench](benchmarks/README.md) measures how fast Revim is and how often it is right about what uses what. The picture shows 26 December 2026; [later speeds](benchmarks/README.md#speed-since-then) are listed there.

**Which files use this piece of code?** On 28 December 2026, three tools were asked this about up to 300 definitions in each of eight public TypeScript projects. TypeScript's own checker gave the right answers. The table shows the lowest and highest project.

| | Of its answers, right | Of the real uses, found |
|---|---:|---:|
| Revim | 98.9–100% | 98.3–100% |
| GitNexus 1.6.12 | 39.5–100% | 12.9–84.7% |
| Serena 2.1.0 | 85.2–100% | 44.1–100% |

This is one question, not a ranking. Revim was improved on six of the eight projects, GitNexus hardly records uses of types, and Serena follows project settings that can leave tests out. [Every project, the limits and how to repeat it](benchmarks/README.md#compared-with-gitnexus-and-serena).

![Recorded Revim indexing performance](benchmarks/indexing.svg)

## Install

You need [VS Code](https://code.visualstudio.com), Git and [Node.js](https://nodejs.org) 20.11 or newer. Get the code once:

```sh
git clone https://github.com/medevilunknown/revim.git
cd revim
```

Then one command builds Revim, installs it into VS Code, maps your project and opens it:

```sh
npm run setup /path/to/your/project
```

**Without a terminal:** download [revim-vscode.vsix](https://github.com/medevilunknown/revim/releases/latest/download/revim-vscode.vsix). In VS Code, run **Extensions: Install from VSIX...** from the Command Palette and pick the file.

**Updates come by themselves.** Revim asks GitHub every few hours while it is in use and installs a new version when there is one. The new version starts the next time you open VS Code. **Revim: Check for Updates** asks right away, and the `revim.autoUpdate` setting turns this off.

To build the newest code yourself on macOS or Linux, paste this. It keeps the code in `~/revim`:

```sh
([ -d ~/revim ] || git clone https://github.com/medevilunknown/revim.git ~/revim) && cd ~/revim && git pull && npm run setup
```

Setup adds one file to your project, `architecture.revim`, and keeps one that is already there. You do not need to reload VS Code. If you update Revim while it is running, the new version starts the next time you open VS Code. To map another project later, open its folder and run **Revim: Analyze Workspace** from the Command Palette.

**Just looking?** Run `npm run setup examples/social-app` to open the app in these pictures.

### Already have a project?

Go to your project's folder in a terminal and paste one line. It gets Revim the first time, updates it after that, and opens your map. Your own code is not changed.

macOS, Linux, WSL or Git Bash:

```sh
project="$PWD"; ([ -d ~/revim ] || git clone https://github.com/medevilunknown/revim.git ~/revim) && cd ~/revim && git pull && npm run setup "$project"
```

Windows PowerShell:

```powershell
$project = $PWD.Path; if (!(Test-Path $HOME/revim)) { git clone https://github.com/medevilunknown/revim.git $HOME/revim }; cd $HOME/revim; git pull; npm run setup "$project"
```

## What you can do

### Get to know a project

Choose **Explain this project**, or run `revim explain`. Revim says what the project is in its own words, where it starts, what its parts are and how they use each other, which files the others use most, what has no test, and which files to read first. It works without an AI, links to the lines behind it, and ends with what it cannot tell.

### Review a change

Compare with a commit, or run `revim review`. Revim puts what deserves a second look first: a rule about access that changed, a check that was taken out, a protection switched off, an error that is now ignored, a silenced warning, a weaker test, a changed price or fee, a new package, a document that still describes the earlier version, work that nothing connects with the request. Each has its place, what it was and is, a possible effect, and a way to find out. It works by fixed rules on the code itself, without an AI, and does not use what an agent said about its work. It does not know whether your request was met, so finding nothing does not mean that the change is right.

**Where it comes out.** For a changed rule or figure, and for a check that was taken out, Revim follows the code that uses it to the routes and pages of your app, and names the way there: `Comes out at POST /checkout, through commission, sellerPayout, checkout`. From a route it goes on to the page that sends the request. "Could come out at" means that a whole object is on the way, and its user may need another part of it. [Measured](benchmarks/README.md#where-a-change-comes-out) on 22 projects in TypeScript, Python, Java and Go. What a framework runs for every request, such as `app.use(check)`, is not followed.

**Was this asked for?** For work that an agent did under a request, Revim reads once, at the start, which parts the request is about: the part you selected, and the files, functions and folders that it names. Files that changed without any connection to those are then listed as a question. Always read what Revim took the request to mean; it stands below the findings. For a change without a recorded request, use `revim review --for "what you asked for"`. Much extra work is still missed, mostly where it is connected with what you asked for or the request is short.

Documents are part of it. When a change gives a rate another value, renames a function or takes away a route, an option, a command or a file, Revim looks for sentences in your README, your guides and your instructions for agents (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`) that still say the old thing. It quotes the sentence and opens it. Changelogs and passages about earlier versions are left alone. It compares names and plain values only and does not understand the text, so a sentence that is wrong in other words is missed.

When a finding is fine, choose **Set aside** in VS Code and say why. The reason is signed as yours and saved in the map. The finding moves to a list below the others, where you can reopen it. Only you can do this: an agent that writes such an entry itself changes nothing, and the finding stays open. `revim review --strict` ends with an error while something under "Look at this first" is open. It accepts only decisions signed with a key that this computer trusts, so on a build server, which has none, everything counts as open.

### See what could break

Select any part and pick a question. Revim answers from the map itself, without an AI. The answer says what is at risk and which tests to run, and lists the lines of code behind it. Click one to open it.

![Asking what could break if posts.ts changes. The parts at risk light up. The answer names three files and the test to run, and lists the lines of code it follows from](docs/images/impact.png)

### Compare the goal with the code

Press `V` and write what the product should do and how you will know it works. Then link the code that does it. Here one requirement fails, because nothing refuses an empty post, and live video has no code at all.

![The Vision panel, with one failing requirement opened to show its two checks and the files that fulfil it](docs/images/overview.png)

Only a person can mark something as working in Revim. If the linked code later gains or loses a connection, Revim asks you to check again.

### And also

- **Stay current.** Save a file and the map updates. Your layout, names and notes stay.
- **Look back.** Visual history compares the architecture now with how it was.
- **Share.** Export a map as one read-only web page that works offline.

## How it works

```mermaid
flowchart LR
  code["Your source files"] -->|read, never run| map["architecture.revim"]
  you["You<br>goal, names, layout"] --> map
  agent["Your coding agent<br>optional"] <-->|reads and edits the map| map
  map --> canvas["The map in VS Code"]
  map --> page["Offline web page"]
```

The map is a text file in your project, so you can commit it and review it like code. The wires tell you how sure Revim is:

Open **What this map covers** to see what was read, what is missing because Revim cannot read the language, and why some files have no connections. For a language model, `revim outline` prints the whole map as short text.

| Wire | Meaning |
|---|---|
| Solid | Backed by a source, such as an import on a certain line |
| Dashed | Worked out from names or structure. Check it before relying on it |
| Dotted | Planned, not found in the code |

**Languages:** more than 100 languages and formats, among them TypeScript, JavaScript, Python, Go, Java, Kotlin, Dart, Swift, SQL, C, C++, C#, Rust, PHP, Ruby, Elixir, Haskell, Solidity, CUDA, shaders, Verilog, Terraform, Docker and Jupyter notebooks. For most of them Revim finds definitions and the links between files. It does not follow calls or run anything. The [language page](docs/LANGUAGES.md) says how far each one goes, and you can [describe your own](docs/EXTENDING.md#add-a-language) in a small file.

Open a Python notebook on the map to see its cells, what each one needs from the others, and which project files and packages it uses. Revim never runs a notebook and never opens its outputs, so it cannot know in which order you ran the cells.

Revim also finds the routes of Express, Next.js, FastAPI, Flask, Spring, Gin, Echo, Chi, Flutter (go_router and `MaterialApp`), ASP.NET, Laravel, Symfony, Rails, Sinatra, Actix, Rocket and Axum, and shows which page calls which route and which code uses which table.

## Connect your coding agent

Run **Revim: Connect Your Coding Agent** and pick yours. For Claude Code, Codex and Gemini CLI, Revim fills in the command and you press Enter. For Cursor and others it copies the settings. Copilot in VS Code 1.101 or later finds Revim by itself.

Then start a new session of your agent in the project folder. The Revim side bar and the question box show when it is connected and when it last used the map. In the side bar, Claude Code opens the chat; other agents start in a terminal. "MCP server revim already exists" means it is already set up.

Then ask in your own words:

- "Show me how checkout works on the map."
- "Group the payment files and describe what they do."
- "Plan refunds on the map before you build it."
- "What is missing from my vision in Revim? Work on the first one."

The agent changes the map, never your code through Revim. Every change is checked, applied completely or not at all, and marked with the agent's name. The agent can undo its last edit. [What agents can do](docs/EXTENDING.md#connect-an-agent)

## Use your own AI

Select a part and type a question under **Ask Revim**. If Claude Code is installed, its models are offered right away. **Another AI…** in the model menu switches to any of these:

Your message starts a conversation in the panel. It shows the thinking when the AI shares it, each step and how it ended, and the answer. If the answer contradicts itself, the map or an earlier answer, Revim asks the AI to check it once and shows what still does not fit.

| Choice | Needs |
|---|---|
| Claude Code | Claude Code installed and signed in on this computer. It answers with your own plan and gets no tools |
| Models in VS Code | GitHub Copilot or another model provider in VS Code |
| Ollama | Ollama running on your computer. Nothing leaves it |
| Claude | `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`, or paste a key |
| Another service | Any address that speaks the OpenAI chat format, such as OpenAI, OpenRouter or LM Studio |

Once an AI is connected, the question box has these controls:

| Control | What it does |
|---|---|
| **+** | Adds project files, recent changes or known problems to the question, or starts a new conversation |
| Ask, Edit map | Answers only, or may suggest map edits that you approve |
| Manual, Accept edits, Plan, Auto | Claude Code works on what you selected, in that permission mode, and you follow it in the chat above the question box. It shows each step, and its questions, plans and permission requests have buttons there. Your next message continues the same session. Revim remembers the mode for each project |
| Model and effort | Lists the models your AI reports, with its own names and descriptions. Effort appears only for models that are known to support it |
| Microphone and talk | Writes down what you say, or holds a spoken conversation. Needs ffmpeg and [whisper.cpp](https://github.com/ggml-org/whisper.cpp) on macOS or Linux; without them the button explains how to dictate with your system |

Revim asks before it sends anything, and can show you exactly what it would send. If the answer suggests changes to the map, they are listed under the answer with an **Apply** button. Nothing changes until you press it, and you can undo it. If the suggestion exists only in words, the button is **Draft map changes**: it asks your AI for the exact changes and then shows them to you. Your provider may charge you for each question and draft.

Your AI remembers the conversation about each map: your latest questions, its answers, what it suggested and whether you applied it. It also sees what coding agents reported as finished. Revim keeps this in VS Code on your computer, not in your project, and sends it with your next question. **Start a new conversation** in the **+** menu forgets it.

## What is done so far

Revim is an early version. This table separates what works from what is only planned.

| Area | State |
|---|---|
| Live map in VS Code, with search, history, notes and layout | Works |
| Reading TypeScript, JavaScript, Python, Go, Java, Kotlin, C#, C, C++, PHP, Ruby, Rust, Dart, Swift and SQL, with routes and database tables | Works |
| Reading about 100 other languages and formats | Works for definitions and links between files. Each has a sample test, and about 20 were also tried on real projects. [How far each goes](docs/LANGUAGES.md) |
| Built-in answers with evidence | Works |
| Goals, requirements and checks | Works |
| Connection for coding agents (MCP) | Works in automated tests. A full session with a real agent has not been tested |
| What changed since a commit, in words and on the map | Works |
| Which value, condition or calculation changed inside a file, old and new | Works for TypeScript and JavaScript by their parser, and for JSON and YAML settings by the path to each value. Other languages are compared line by line. [Measured](benchmarks/README.md#accuracy) on small random changes |
| Who uses the changed code, and which confirmations it puts in doubt | Works across files for TypeScript, JavaScript and Python by name, and for Java, Kotlin, Dart, Rust, C# and Go by name and type. [Checked against the TypeScript checker, Python's own parser, Dart's analysis server, rust-analyzer and the Java, Kotlin, C# and Go compilers](benchmarks/README.md#accuracy). Code that hands on a whole library is listed apart, as "could also be used by". A value passed along at run time is not followed |
| Handing a selection to an agent, with the context shown first | Works |
| Notes about decisions, rules, facts and failed attempts, which stop counting when their code changes | Works in the Vision panel, `revim memory` and for agents. Only a person can approve one. [Measured](benchmarks/README.md#accuracy) on eight projects |
| Unused code, circular imports and repeated code | Works for TypeScript and JavaScript, on request. [Checked against the compiler](benchmarks/README.md#unused-code-and-circles) on five projects |
| What the agent did, and what it changed in the code | Works for Claude Code in the chat. Tried with two small real runs, whose recorded numbers matched what Claude Code reported |
| Tool library, Engineering Map and harness runs you approve | Works. Tested with a stand-in agent, and one small real run in which one Claude Code session wrote and another reviewed |
| Newer versions, security notices and archived projects among your tools | Works with `revim updates`, only when you run it. It asks GitHub |
| Importing scanner, test and crash reports | Works for SARIF, JUnit XML and stack traces |
| A review of a change by fixed rules | Works with `revim review`, beside the canvas and for agents. [Measured](benchmarks/README.md#reviewing-a-change) with faults put into real code and on real commits, also for [documents left behind](benchmarks/README.md#documents-that-a-change-left-behind) and [work beyond the request](benchmarks/README.md#work-beyond-the-request). It cannot see a wrong calculation or a missing feature |
| Which changed lines ran in your tests | Works with `revim import` and a coverage report as LCOV or Cobertura XML. Revim does not run the tests itself |
| Claude Code working in the chat | Tested with a stand-in in a real VS Code window, and with one small real task and a follow-up in Claude Code 2.1.337. Larger tasks have not been tried |
| Your own AI inside Revim | Built, and tested with stand-in models only |
| Voice | Built, and tested with a stand-in recorder and transcriber only |
| Command line and offline export | Works |
| Windows and Linux | Automated tests pass, including a real VS Code window on Linux. Not tried by hand |
| Automatic updates | Built and tested with a stand-in for GitHub, plus a real install into VS Code |
| VS Code Marketplace | Not published. Install the file from GitHub, or from source |
| Costs with source and date | Works in the Vision panel, `revim costs` and for agents. Someone enters each amount; Revim looks up no prices |
| Cost totals | Works. Only approved amounts of the same currency, period and certainty are added, and the rest is named with the reason |
| Cost scenarios and comparisons | Works. You enter quantities, such as people or minutes a month, and Revim applies them to the recorded prices. It shows a range, what matters most and what it could not count. The quantities are your assumptions |
| Checks isolated in a sandbox | Works with Docker, from the terminal or with **Prepare in the sandbox** on a harness: no network, no other files, limited memory and time. [What it does not stop](docs/THREAT-MODEL.md#the-sandbox-for-checks) |
| Agents isolated in a sandbox | Works with `--agent-image`, tested with a stand-in that attacks each limit. No real agent has run in it yet. You build the image; Docker 28 is needed. Without it, agents use a separate Git copy, which is not a sandbox |

Next steps are in the [roadmap](docs/ROADMAP.md). Test results and speed measurements are in the [development record](docs/DEVELOPMENT.md). The [completion ledger](docs/COMPLETION-LEDGER.md) lists every part of the plan, its evidence and what is missing.

<details>
<summary><b>Known limits</b></summary>

- Only TypeScript, JavaScript, Java, Kotlin, Dart, Rust, C#, Go, and the statements and names of Python are read completely. Kotlin scripts (`.kts`) and other languages are read as text, so unusual code can be missed.
- In TypeScript, JavaScript and Python, Revim follows which function uses which by name, and in Java, Kotlin, Dart, Rust, C# and Go also by type. The flow of data and what happens at run time are not read in any language.
- In PHP, Swift and some others, files that use each other within one package or namespace without an import are not connected. Neither are Ruby files that Rails loads by name.
- C and C++ includes are matched by file name and folder, because Revim does not read the build settings. When two files fit equally well, the link is left out.
- Closing the map stops Claude Code when it is working in the chat.
- Routes are read without prefixes added in another file or an enclosing group, and Rails `resources` are not expanded.
- Groups are guessed from folders and package descriptions until you name them.
- Costs are only what someone recorded. Revim cannot check that a source is right, and a total is only as complete as what was recorded. Security and quality problems come only from reports you import.
- Settings in JSON and YAML are compared, but are not on the map. Revim does not know which code reads them.
- A note stops counting when the code it is about changes. Revim cannot tell whether the note was right in the first place.
- "Export not used here" covers only this project. Someone who installs it as a package may use the export.
- A renamed file keeps its place, name and group, but history still shows it as one part removed and one added.
- Approvals and confirmations, also of costs, scenarios and notes, are signed by VS Code when you make them. Those made before this version, or by someone whose key you do not trust, show as "Not verified here" until you approve them again or run **Revim: Choose Whose Approvals Count**. A program with full access to your computer, or an older approval put back into the file, can still get around this.
- When two agents work at the same time, Revim keeps their tasks apart but cannot tell whose edit a change was.
- "Implemented" means found in source. It does not mean tested or working.

</details>

<details>
<summary><b>Use it from a terminal</b></summary>

```sh
CLI=path/to/revim/apps/vscode-extension/out/revim.cjs
node $CLI scan my-project              # write architecture.revim
node $CLI scan --force my-project      # update it, keeping your edits
node $CLI validate architecture.revim
node $CLI export architecture.revim    # one read-only HTML file, works offline
node $CLI gaps my-project              # what is missing or unconfirmed
node $CLI costs my-project             # recorded costs, each with its source and date
node $CLI memory my-project            # what was decided and learned, and what to check again
node $CLI inspect my-project           # unused code, circular imports, repeated code
node $CLI updates my-project           # asks GitHub for newer versions of the tools found
node $CLI harness add checks-only my-project
node $CLI run checks-only --sandbox --install my-project   # run its tests isolated, in Docker
node $CLI resources                    # hardware and tools on this computer
node $CLI edit edits.json my-project   # apply a list of map edits
node $CLI mcp my-project               # serve the map to an agent
```

An export contains file paths, symbol names and descriptions, but no source code. Check it before you share it.

</details>

<details>
<summary><b>Keyboard shortcuts</b></summary>

| Key | Action |
|---|---|
| Arrows, Enter, Escape | Move between parts, open or inspect, go back |
| `/` | Find a part, file or symbol |
| `F` `+` `-` `0` | Fit, zoom in, zoom out, 100% |
| `I` `H` `V` | Inspector, history, vision |
| `Z` `D` | Focus on the selected part, hide the panels |
| `A` | Arrange the current view |

</details>

## Learn more

| To | Read |
|---|---|
| Browse everything in one place | [Master artifact](docs/REVIM-MASTER-ARTIFACT.html). Download it and open it in a browser |
| Understand the design | [Architecture](docs/ARCHITECTURE.md), [decisions](docs/DECISIONS.md) and [file format](specifications/revim-format-v1.md) |
| Add a language, icon or agent | [Extending Revim](docs/EXTENDING.md) |
| Check what is sent and stored | [Security and privacy](SECURITY.md) |
| Help build it | [Contributing](CONTRIBUTING.md) and the [design book](docs/DESIGN-BOOK.md) |

<p align="center"><img src="assets/mascot/working.svg" alt="The Revim cat working on a laptop in its box" width="150"></p>

[Apache-2.0](LICENSE). Revim includes [third-party software](apps/vscode-extension/THIRD-PARTY-NOTICES.txt). The mascot was generated with ChatGPT and redrawn as vector art.
