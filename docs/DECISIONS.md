# Decisions

Each entry says what was chosen, why, and what would change it. Newest first.

## 31. Languages are descriptions, read by one engine (2026-12-26)

About 100 languages and formats are data: file names, comments, and patterns for definitions and imports. One engine reads them. A project can add its own in `revim-languages/`, without a change to Revim. Those files are untrusted, so they may only use simple patterns that turn into expressions whose cost is bounded, and they cannot replace a language that Revim already reads.

A language counts as read only to the level that a sample proves, and the [language page](LANGUAGES.md) is written from the code. Files that hold only data are not drawn, because they would hide the code.

**Alternative:** Tree-sitter, language servers or SCIP for each language. They are more exact, but each adds a download or a tool that must be installed, and most need the project to build. **Revisit** for languages where reading as text proves wrong often: the reader of one language can be replaced without touching the others.

C#, C/C++, PHP, Ruby and Rust keep the readers of decision 28, which know more about their frameworks and modules. Their descriptions add file names, concepts and the tables named in queries.

## 30. One conclusion per question, and contradictions are shown

An answer in several cards, each with its own certainty, read like several conclusions. Every ready-made question now has one answer that lights all it names and dims the rest. It is as certain as its least certain part. Only tracing the flow has steps, because distance is what it shows. A group without connections of its own answers with those of its parts.

One conclusion is not enough without the work behind it. An answer starts with what is at risk in plain words. Below it are the lines of code it follows from, the way an effect takes to a part that is reached through others, the tests, and what Revim cannot tell. Every place opens in the code. The effect is followed from file to file. "A uses B" and "B uses C" as groups had blamed parts whose files never meet, so a summary between groups counts only where the map has nothing more exact. Evidence names what an import takes. A test that imports a built file (`../out/pay.js`) counts for its source. What a file passes on is not told apart by name, so an index file still makes the reach look wider than it is, and the answer says so. **Revisit** when connections record which exports they use.

An AI can contradict itself, the map or an earlier answer. Revim compares fixed sentence patterns with exact names, without another model. A reply that fails goes back once with both statements. What still contradicts is shown next to the answer and never called confirmed. Only confirmed connections of the map count, and sentences about what might or should be are left alone, so a warning is rarely wrong. It reads English only and misses contradictions in other words. After Claude Code changed files, its reply is compared only with itself, because the map may lag behind. **Revisit** when a model on the reader's computer can do this check.

## 29. Claude Code works in the chat, not in a terminal

Handing work over used to open a terminal, which split one conversation over two places. Revim now runs Claude Code itself and shows its steps, replies, plans and questions above the question box. Everything it would ask in a terminal is asked there, with the full command or change, and nothing goes on until the person answers. Only reading the map is allowed beforehand. "Allow for this task" lasts until the task ends and is never written to settings. An approved plan continues in the mode that asks. The request travels over the program's input, so no shell reads it. Closing the map stops the work, because nobody could answer its questions. This replaces the last part of decision 22. In the side bar, Claude Code leads to the chat. Every mode shows its work in the same conversation: the thoughts the AI shares, each step and how it ended, and the answer. It takes the place of the title and the ready-made questions, which stay in the right-click menu. Codex and Gemini CLI still start in a terminal. **Revisit** when they offer the same permission messages.

## 28. Five more languages, read as text

C#, C/C++, PHP, Ruby and Rust follow the approach of decision 13's Python, Go and Java adapters: no native code, no download, imports and top-level names only. A link that cannot be decided, such as two headers with the same name, is left out and reported. **Revisit** Tree-sitter when names used without an import matter more than installation size.

## 27. Revim updates itself from GitHub releases

Updating from a terminal left most people on an old version. The Marketplace would do this for us but needs a publisher account that the project does not have. Until then, each change to the extension that reaches `main` and passes its tests becomes a release, and installed copies fetch it. The request carries nothing about the person or project. The new version waits for the next start of VS Code, because replacing a running extension leaves open maps blank. Updates follow VS Code's own switch for extension updates as well as Revim's. **Revisit** when Revim is on the Marketplace: remove this and let VS Code do it.

## 26. A suggestion waits in the answer, and the conversation is remembered

A pop-up that asked for approval covered the answer that explained the change. The changes are now listed under the answer with an Apply button. The canvas only names the suggestion; the edits stay in the extension and are checked again against the current map when they are applied. A suggestion made only in words gets a button that asks for a draft, because applying something nobody has seen would skip the approval. Each question used to go out alone, so an AI could not build on its own proposal. The last 12 exchanges of a map, with what became of each suggestion, now go along as data. They are kept in VS Code's storage, never in the project. Answers given after reading source code are left out when only the map may be sent. **Revisit** when a provider offers sessions of its own that Revim can continue.

## 25. A map says what it lacks

A map that looks complete but leaves out a language misleads. Every scan counts the files it cannot read and stores that in `coverage`, which the editor, the command line and connected agents show first. A file without connections says whether that is expected, caused by something missing, or unclear. Revim never calls code unused, because it cannot see everything that loads a file. Generated, minified and vendored files are left out and counted. The map file stays complete for checking; `revim outline` gives the short form. **Revisit** the long identities in the file with format 2.

## 24. Models and modes come from the agent

A list of model names kept in Revim would soon be wrong. Revim starts Claude Code once per window, asks which models it offers and closes it. No question is sent and the account details in the reply are not read. If that fails, the short names that mean the newest model of a kind are offered. The permission modes carry the names Claude Code uses. The mode that skips every check is left out. A mode is remembered per project, so that one that may change code does not carry over to another. **Revisit** when other agents can list their models in the same way.

## 23. Voice uses programs already on the computer

VS Code gives extension panels no microphone. Revim records with ffmpeg and transcribes with whisper.cpp, so sound never leaves the computer. **Revisit** when VS Code offers extensions a speech interface.

## 22. Claude Code can answer questions, without tools

People who have Claude Code already have a sign-in and a plan. Revim starts it with no tools, no project folder and no extensions, so an answer cannot change anything. Work that changes code is separate (decision 29). Codex and Gemini CLI are left out until the same limits can be set for them.

## 21. A running agent leaves a note, and the editor checks the process

An agent starts its own Revim server, which the editor cannot see. The server writes its name and times to `.revim` and removes the note when it ends. The editor also checks that the process runs.

## 20. The master specification is one Markdown file, and the portal is built from it (2026-12-26)

The HTML portal is generated from the documents in this repository, and a check fails when they differ. **Deviation from the specification:** `docs/design/` is one design book instead of 14 files, and `research/` has one file per question instead of 27 folders. Most would have been empty.

## 19. The first release has no cost engine, sandbox or scanner (2026-12-26)

Each would be a claim that Revim cannot support yet. The map, the requirements and the agent tools are useful without them. The designs are written down, so they can be judged before they are built.

## 18. The computer is listed by name only, and only when asked (2026-12-26)

Asking each tool for its version would mean running programs found on the search path. Names are enough to say "you already have Docker". Subscriptions are typed in by the person, because Revim must not read accounts.

## 17. SQL and web links come from literal text (2026-12-26)

A browser call is linked to a route when the method and path match, and a query to a table when the name is written in the code. A name built at run time gives no link. A missing link is better than a wrong one. **Revisit** when the accuracy test exists.

## 16. Only a person approves and confirms (2026-12-26)

Code enforces this in the edit operations, not only in the prompt. An agent may record a failure, because a false alarm costs less than a false success. **Limit:** an agent that edits the file directly could get around it, until decision 54.

## 15. No completion percentage (2026-12-26)

An average hides the one missing feature that matters, and invites work on the number. Revim shows counts per state and names every unmet criterion.

## 14. Requirement states are computed, not stored (2026-12-26)

A stored "done" stays after the code has gone. The state follows from links, results and a fingerprint of the linked code. **Revisit** the fingerprint, which does not see changes inside a function.

## 13. Languages other than TypeScript are read without a parser (2026-12-26)

Python, Go, Java and Kotlin adapters mask strings and comments, then read imports and exported names. That needs no native code or download and covers what the map shows. It cannot follow use without an import. **Revisit** Tree-sitter when a language needs more than imports.

## 12. A reader brings their own model (2026-12-26)

Four routes cover most people: VS Code models, Ollama, Claude through the official SDK, and any OpenAI-compatible address. Revim offers no model or account of its own. Claude Opus 5.6 is the suggested Claude model, with the API's refusal fallback switched on. Consent is per project and destination, and project settings cannot choose the destination.

## 11. Agents edit the map directly; built-in AI asks first (2026-12-26)

Someone who tells their agent to change the map has already asked for it, and the agent has its own permission prompts. So `revim_edit` applies at once, and is attributed and undoable. An answer inside Revim may contain changes the reader did not ask for, so those are listed first. Neither can touch source code.

## 10. Agents connect through a local MCP server (2026-12-26)

Every agent we target speaks MCP, so one server covers them. It uses standard input and output, so there is no port to protect. The official SDK supports both the 2026-07-28 protocol and the older handshake. Revim prepares the setup command and the reader runs it.

## 9. The editor is its own package (2026-12-26)

The canvas moved from the extension's `media/` folder to `@revim/editor` and talks to its host through messages. The HTML export and VS Code run the same code, which shows the boundary holds. No UI framework was added: the bundle is about 70 KB. **Revisit** if canvases regularly show more than a few hundred cards.

## 8. Revim lays out graphs itself (2026-12-26)

A 130-line layered layout and a wire router replace the idea of adding ELK. They give the same result every time and need no dependency. Layout runs only for new documents and when someone asks, so saved positions never move. **Revisit** if real projects show too many crossings.

## 7. Built-in answers use no AI (2026-12-26)

Seven questions are answered from the graph. They are immediate, private and cannot invent facts. An AI answer is something the user brings, and it goes through the same validated protocol.

## 6. People outrank the analyzer (2026-12-26)

Re-analysis replaces what the analyzer found and keeps what people wrote: names, groups, positions, notes and evidence. New files join the group that already owns most of their folder. A claim loses its confirmation when its evidence disappears.

## 5. A summary wire is as certain as its groups (2026-12-26)

Imports are facts, but a group guessed from folder names is not. A wire between two groups is confirmed only when people maintain both.

## 4. History is separate from Git (2026-12-26)

Snapshots describe the architecture, are limited to 30 and 2 MB, and cannot restore source. They live in VS Code workspace storage so documents stay small. **Revisit** when history needs to be shared.

## 3. Claims have a plane and a certainty

"Documented", "detected" and "verified" are different statements. One status field cannot hold them without overclaiming.

## 2. The TypeScript compiler reads the source

It is exact for the two supported languages and already a dependency. **Revisit** Tree-sitter or SCIP when a third language is added.

## 1. `.revim` is JSON in a text editor

People can read it, Git can merge it, and VS Code supplies save, undo and backup.

## 32. An amount without a source and date is not a valid cost (2026-12-27)

The rule is in one function that the file format and every edit use, so no surface can store or show a bare amount. This replaces the part of decision 19 about costs. **Not done on purpose:** totals. Two invoices for the same service, or a price beside an invoice, look addable and are not, so a wrong total would be easy to make and hard to notice. **Deviation from the design:** a sixth label, Price, because a provider's price for one unit is neither spending nor an estimate.

## 33. One program is drawn from its compiler, not from its text (2026-12-28)

For most languages Revim reads text, so it can say where something is defined but not what a function can do. [Mend](https://github.com/medevilunknown/Mend) has a compiler, [Anvil](https://github.com/medevilunknown/ANVIL), that already knows every call and effect and which promises are broken. `anvil graph` writes that down, and `readProgram` turns it into an ordinary map, so the canvas, the inspector and the comparison work on it without a second editor. **Revim does not start the compiler.** It reads a file or a message, checks it as untrusted input, and refuses a version it does not know. **A broken promise may be loud:** red for the function that made it, and a dashed frame for those on the way. Imported reports stay quiet, because a scan suspects and a compiler has checked every call. **Not done:** drawing these functions inside the map of a whole project. **Revisit** when Mend has modules.

## 35. Uses are checked against the TypeScript checker on projects Revim was not written for (2026-12-28)

Revim agreed with the checker on every use in its own code, and that said little. On four public projects it did not find `./user.service` or `./`, kept one signature of an overloaded function, and took `import * as z` for everything in the library. In zod it named 1.47 million uses where there are about 13,000. `npm run benchmark:accuracy` now repeats that comparison, and the mistakes it found are fixed.

**A module as a whole.** `z.core.util.x` is followed to `x`. Code that passes `z` itself on could use any part of it, so all of it counts. That costs precision and never hides a use. **A definition written in several pieces**, such as an overloaded function or a merged interface, is one definition. **Rewrites that change nothing** are not reported: braces around one step, an arrow with a block that only returns, and the order of functions and types. **Revisit** when a renamed local variable should be recognised too, which needs its scope.

## 34. Differences inside code are compared when asked for, and hold only for what was compared (2026-12-28)

"Code changed inside login" hides whether a session now lasts a day. Revim compares the syntax trees of both versions and names the value, condition or calculation, with the old and new text. The pieces are worked out for a comparison and are not stored in the map, so a shared `.revim` file still holds no code. Each set names the version of the file it leads to, and is left out once the file changes again. Something that looks like a password or key is reported as changed and never shown.

**A confirmation now rests on what the code uses.** Before, a requirement linked to `login.ts` stayed confirmed when the constant it uses in `config.ts` changed. Uses are followed from definition to definition, not from file to file, because one changed line in a shared file would otherwise put nearly everything in doubt. Moving a definition changes nothing. Confirmations recorded earlier keep their old rule until they are checked again.

**Facts and guesses.** "24 times as much" follows from two numbers. "1 hour, now 24 hours" follows only from a name that ends in a unit, so it says so. Revim does not say what a change will cause. **Alternative:** the TypeScript type checker, which also knows the class of an object. It needs the whole project resolved and is slower. For names it agreed with this approach on all 2,516 uses in Revim's own code. Decision 35 has the results on other projects. **Revisit** when methods called on passed objects matter.

## 36. A note counts only while a person has approved it and its code is unchanged (2026-12-28)

Agents forget between sessions, and a wrong memory is worse than none. Revim keeps four kinds of note: decisions, rules, facts and failed attempts. Facts and failed attempts must name a part of the map. They stop counting when that part or code it uses changes, until a person says that they still hold. Decisions and rules keep counting, marked "code changed since", because a changed file does not undo a decision. A note that contradicts an older one replaces it only after a person approves it.

The context handed to an agent holds the notes that count, and only the number of the others. `revim_memory` lists all of them, each with its state. **Alternative:** a store that finds notes by similar wording. It cannot tell that a note is out of date, and it needs a model. **Not measured:** whether notes make an agent better.

## 37. The code is compared after the agent's work, whatever the agent says (2026-12-28)

Revim notes how the code is before Claude Code starts and compares it afterwards. The chat shows the result as a separate step. What the agent used, ran and was allowed to do comes from Claude Code's own messages. A number it does not report is left out and never estimated. The record stays in `.revim` on this computer. Someone else's change during the work is included, because Revim cannot tell who saved a file.

## 38. Unused code is reported only where the graph of uses can know it (2026-12-28)

"Not used" and "Export not used here" are different statements, because a package may be used by projects Revim cannot see. Files whose uses cannot be followed are named as not judged. Nothing is removed automatically. **Limit:** TypeScript and JavaScript only.

## 39. Python is read by Revim's own reader (2026-12-28)

Asking an installed `python3` would be exact, but many people have none, and versions differ. A bundled Tree-sitter would add native or WebAssembly code. So Revim has a small reader for statements, scopes and names, in the same language as the rest. It never runs the project. Python's own parser is the judge in a benchmark, not a part of Revim. A confirmation made before this keeps its earlier form and stays valid until its own code changes. **Limit:** types, decorators that replace a function, and names built while running are not followed.

## 40. A reviewer must give a verdict and may not touch the files (2026-12-28)

The review step ends with `VERDICT: PASS` or `VERDICT: FAIL`. A failed review sends its text to the first agent, up to the retry limit. No verdict, or changed files, stops the run, because a guess in either direction would look like a review. Two sessions of the same agent are allowed and are only a second look, so a person still decides at the end.

## 41. Totals add only what really adds up (2026-12-28)

This replaces "no totals" in decision 32. The danger named there was adding a price to an invoice, or one bill twice. Now only approved amounts of the same currency, period and certainty are added, exactly, and every record left out is named with its reason. Two records that look like the same bill are pointed out, not merged. A year is twelve months; no other unit is converted.

## 42. Tools are looked up only when someone asks (2026-12-28)

`revim updates` asks GitHub about the tools found here that are in Revim's own list. A project's own tool descriptions are left out, because they could name any repository. There is no schedule and no agent tool for it, so opening a project never sends anything. Revim does not claim that an update is needed, because it does not know which version is installed.

## 43. "Uses" and "could use" are two statements (2026-12-28)

This changes a part of decision 35. When code hands on a whole library as one value, any part of it could be used there. Revim counted all of it as used, which made two of three stated uses in zod wrong. Now a use is stated only where the code names the definition. The rest is listed after it as "could also be used by".

**"Check again" still follows both.** A confirmation that is doubted for nothing costs a look, and one that is wrongly kept hides a mistake. So earlier confirmations also keep their value. Unused code follows both as well, because something that could be used must not be called unused. **Limit:** in a library that is handed on as a whole, the second list can be long and mostly wrong.

## 44. Settings files are compared, but not drawn (2026-12-28)

A changed number in a JSON or YAML file can matter more than one in code, and Revim said nothing about it. Now "What changed" names the value by its path, such as `limits.retries`. Spacing and the order of keys do not count as a change. These files stay off the map, because a project can have hundreds and Revim does not know which code reads them.

JSON is read by TypeScript's parser. YAML has a small reader of its own for what settings files usually contain. Templates and other rare forms are compared line by line instead. Lock files are left out. New files that Git ignores are left out too, because they are often private. Anything that looks like a password is reported as changed and never shown. **Alternative:** a YAML library, which would be one more dependency for a format that Revim only compares.

**Random changes instead of chosen ones.** Written examples say little, because the same people wrote the analyzer. `npm run benchmark:changes` makes small random changes in real projects and knows the right answer. It showed that 76% were named where the examples said 91%.

## 45. A scenario holds quantities, never amounts (2026-12-28)

**Decision:** A scenario refers to recorded prices and says how much of each is used. Every amount in the result comes from a cost record with its source and date. A price, allowance or minimum that cannot be read for certain is left out or not applied, and the result says so.

**Why:** A second place for prices would grow old unseen. A guessed unit can be wrong by a factor of a thousand, and nobody would notice it in a total.

**Cost:** Prices in steps, and charges for full packages, are not supported. People have to write units in a form that Revim can read.

## 46. An agent may leave its sandbox only through a gate (2026-12-28)

**Decision:** An agent runs in a container on a network without a way out. A second container, the gate, connects to the host names a person approved. The result comes back as plain files, never as a Git folder.

**Why:** A container with an ordinary network can send the whole project anywhere. A list of names is something a person can read and approve. Git runs programs that a Git folder names, so a folder from an agent must not reach the Git of this computer.

**Cost:** Docker 28, an image the person builds, and a key in a variable. The approved service still sees everything the agent sends it.

## 47. Java is read by its own small reader, with types (2026-12-28)

**Decision:** Revim reads the declarations, scopes and types of Java itself. It follows `cart.item().price()` from type to type, and draws a link between two files of one package although no import says so. When a type is unknown, it says nothing instead of guessing by the name of the method.

**Why:** In Java a name alone says little, because many classes have a `get` or a `close`. The Java compiler knows the answer, but needs a JDK and all libraries of the project. Many people who look at a map have neither. The compiler is used to check the reader instead: see [Accuracy](../benchmarks/README.md#accuracy).

**Cost:** About 550 lines to maintain, and new Java syntax has to be added by hand. What a library gives back is only known for common collections. The found uses are kept as long as no declaration in the project changes. Even so, an edit takes about half a second in 600,000 lines, which is more than the target of 100 ms.

## 48. C# is read by its own small reader too (2026-12-28)

**Decision:** The same as decision 47, for C#. The reader also knows partial classes, extension methods, `using` aliases, code switched off by `#if`, and what common collection queries give back. When several projects in one repository have a class with the same full name, the one in the nearest folder counts.

**Why:** Files of one C# namespace use each other without saying so, and Revim used to show them as unconnected. Microsoft's compiler needs .NET and all packages of the project. It is used to check the reader instead: see [Accuracy](../benchmarks/README.md#accuracy).

**Cost:** About 860 lines to maintain. Operators, implicit conversions and generated code are not followed. An edit takes 170 to 320 ms with 2,000 full-size files, which misses the target of 100 ms.

## 49. Go is parsed completely, with types (2026-12-28)

**Decision:** Go gets a full parser and its own type rules, unlike the looser readers for Java and C# (decisions 47 and 48). It knows embedded types, type parameters and what a call gives back. A file that cannot be parsed is not followed at all. A definition that exists once for each system, as in `open_linux.go` and `open_windows.go`, is linked only from files that are built together with it.

**Why:** The grammar of Go is small and changes rarely, so a full parser is no larger than a loose one and misses less. Go's own type checker needs Go installed. It is used to check the reader instead: see [Accuracy](../benchmarks/README.md#accuracy).

**Cost:** About 880 lines to maintain, and new Go syntax has to be added by hand. What a library gives back is only known for a few common functions. An edit takes 280 to 400 ms with 2,000 full-size files, which misses the target of 100 ms.

## 50. Kotlin has its own parser and type index (2026-12-28)

**Decision:** Read Kotlin `.kt` declarations, statements and expressions without requiring a compiler on the user’s machine. Resolve uses across packages and between Kotlin and Java, including extension functions, receiver lambdas, smart casts, operators and delegated properties. A file that cannot be parsed within depth and work limits is not followed. Kotlin scripts remain lexical.

**Why:** Imports alone miss uses within a package and cannot distinguish members by the type of a value. JetBrains’ compiler supplies reference answers for six public projects; it is used only by the benchmark. See [Accuracy](../benchmarks/README.md#accuracy).

**Cost:** The parser, index and small library model need maintenance as Kotlin changes. Generated code and arbitrary external library types are not known. All six projects were used to find mistakes. The first results of three of them, before any fix, are published too. An edit takes 331–386 ms with 2,000 full-size files, above the 100 ms target.

## 51. Dart has its own parser and type index (2026-12-29)

**Decision:** Read Dart completely, up to the short constructors of Dart 3.13, without needing a Dart or Flutter installation. Follow uses by the type of a value: classes, mixins, extensions, extension types, enums, records and patterns. A file that cannot be read within depth and work limits is not followed.

**Why:** Read as text, Dart showed imports between files but not which method of which class is used, and a changed value left confirmations in other files standing. Dart's own analysis server supplies the reference answers for eleven public packages; only the benchmark uses it. See [Accuracy](../benchmarks/README.md#accuracy).

**Cost:** About 1,300 lines to maintain, and new Dart syntax has to be added by hand. Only Dart's core libraries and Flutter's basic types are known; an extension on a type from another package can be missed. An edit takes 345 to 472 ms with 2,000 full-size files, which misses the target of 100 ms.

## 52. Rust has its own parser and type index (2026-12-29)

**Decision:** Read Rust completely without needing a Rust installation. Follow uses by the type of a value, as Rust does: own methods first, then those of traits in scope, then what stands behind a pointer. Every feature counts as switched on. A file that cannot be read within depth and work limits is not followed.

**Why:** Read as text, Rust showed links between modules but not which method of which type is used, and a changed value left confirmations in other files standing. rust-analyzer supplies the reference answers for 19 public crates; only the benchmark uses it. See [Accuracy](../benchmarks/README.md#accuracy).

**Cost:** About 1,500 lines to maintain, and new Rust syntax has to be added by hand. Macros are not expanded, because procedural macros are programs and Revim never runs project code. An edit takes about a second with 2,000 full-size files, which misses the target of 100 ms.

## 53. Failures come first, and records are written by one process at a time (2026-12-29)

Revim was tried with several agents at once, damaged files and processes stopped by force before anything was added. Ten of 24 attempts broke it. Acknowledged tasks and map edits were lost, because every agent has its own Revim process and each wrote what it had read earlier. One agent could finish another's task. A record that could not be read was replaced by an empty one. `npm run break` now repeats all of this, and a new failure becomes a scenario before it is repaired.

**A lock file, not a database.** Reading, changing and writing takes milliseconds, and nothing is analyzed while the lock is held. A lock whose process is gone is taken over. Only one process at a time may do that. In the first version two could. RevimBreak showed it only now and then, so `lock.test.js` now lets eight processes fight for a lock whose owner keeps dying. **Alternative:** SQLite, which also survives a loss of power in the middle of a write. It would add a native library, and nobody could read the record without a tool. **Revisit** when records grow beyond a few megabytes or have to be searched.

**No guessing about whose work it is.** Finishing without an id means the task of the same connection. Otherwise Revim lists the open tasks and asks for one. An agent that was restarted has to name its task.

## 54. VS Code signs approvals (2026-12-29)

An approval was a word in a file that every agent can write. Now it counts only with a signature. The private key is made at the first approval and stays in VS Code's secret storage.

**Key pairs, not a shared secret.** With a shared secret, whoever can check an approval can also make one, so neither the command line nor a teammate could check. A public key can be passed on. Trust in it is never taken from the project, because that is where a forger writes.

**The panel names what was approved.** VS Code receives the whole map after each edit. Signing every approval in it would turn a forgery that was already there into a real one with the next click. Rewording an approval that holds keeps it approved. Rewording one that is not verified does not approve it.

**Notes, costs and scenarios too.** Agents are told to rely on an approved note, so a forged one would mislead all of them. Its signature also covers the linked parts and the notes it replaces, because they decide where it counts and what it overrules. **Limit:** when a linked file is renamed, or an agent removes a linked planned part, the note shows "Not verified here" until a person approves it again.

**Nothing old is signed on its own.** Approvals from before show "Not verified here". Signing them in bulk would be quicker, but Revim cannot know which of them a person made. **Alternative:** a list of approvals outside the project. It would also catch an old approval that is put back, but it could not travel with the map to other people. **Revisit** when that attack matters, or together with signed records of work.

## 55. Work records have receipts outside the project (2026-12-29)

An agent could rewrite `.revim/tasks.json` to hide or reassign what it did, and nothing noticed. Revim now keeps a digest of every record it writes in `~/.revim/receipts`, together with one of the state in which the work started. A record that does not fit is still shown, with a warning, because it may hold the only trace of what happened.

**Digests, not signatures.** The command line writes these records, and it has no secret: a key that it can read, an agent with the same rights can read too. A signature would promise more than it holds. Many agents are limited to the project folder, and for those a second place is enough. Starting and finishing a task takes about 6 ms longer, 22 instead of 16 ms in a project of three files on an Apple M2. **Limit:** a program that may write in the home folder can change both. This makes tampering evident to a careful reader, not impossible.

**No automatic repair.** Later work through Revim never makes a changed record look right. A person can accept the records as they are with `revim records --accept`, which asks in a terminal. **Revisit** when an observer runs under another user, or on another computer.

## 56. A comparison names changed code that has no test (2026-12-29)

A comparison listed the tests that reach a change. It said nothing when one changed file had a test and the next had none, and that is what a reviewer needs most. It also counted a test as reaching the change only because the test itself had changed. Both are repaired: "No test found" lists changed files with code that no test reaches through imports.

**"Found", not "tested".** An import does not prove that a test checks anything, and a test that starts the program is not seen. The text says so. In this repository, 77 files are listed when every file counts as changed. esbuild, which follows the same imports on its own, contradicts none of them. **Alternative:** measuring coverage. It is more exact, but it runs the project's code, and Revim does not do that on its own. A report that someone else made can be imported, see decision 57.

## 57. Coverage is imported, and only for the text it was measured on (2026-12-29)

`revim import` reads coverage as LCOV or Cobertura XML, which most tools can write. A comparison then says how many of the changed lines ran and names those that did not. Where a report shows that a file ran, "No test found" is not said of it.

**The exact text, not a similar one.** Revim keeps a digest of each file at the import, and compares when the file and the report were written. After any later edit, also a comment, the report is called out of date for that file. Line numbers would otherwise point to the wrong code. **Limit:** checking out files gives them a new time, so a correct report can be called out of date. Running the tests again settles it.

**Ran, not tested.** A line can run without any check of its result, so Revim never calls it tested. **The newest report of a file counts.** Reports of several packages can be imported one after another. When they measure the same file, join them first. Adding old numbers to new ones would hide that a test is gone.

**Lines as Git counts them.** Leaving out lines that only moved sideways seemed kinder, but the comparison with diff-cover showed that it is wrong: in Python the indentation decides when a line runs. With Git's way, both agree on all of 376 edited files. **Alternative:** running the tests from Revim. It would execute the project's code, which Revim does only for a harness that a person approved. **Revisit** for JaCoCo and Go profiles when someone needs them.

## 58. The editor saves changes, not its whole map (2026-12-29)

With a map open in VS Code, two agents, live updates and a person worked at the same time. Of 50 agent edits, 19 were refused although none conflicted. None of the 31 accepted ones appeared on screen, and the person's moves were not saved. VS Code then offered "Overwrite", which would have erased the agents' work.

**Changes are applied to the newest map.** The canvas used to send its whole map after each edit. If an agent had saved in between, the older map removed that work without a word. Now the canvas also sends what changed, and only that is applied. **Where two change the same field, the later save counts.** Edits to different parts, or to different fields of one part, are both kept.

**The editor takes the same lock as agents, also while VS Code saves.** VS Code compares the file and writes it in two steps. A first repair gave the lock back before that and still lost an edit once in a full test. **An edit through the command line or MCP is tried again on the newer map.** Edits name parts by their id, so they are checked again there. An agent that names a revision is still told that the map changed.

**Unsaved typing is never saved for a person.** While they edit the map as text, or with `revim.saveAutomatically` off, VS Code asks as usual. **Limit:** other programs, such as Git, do not take the lock. **Alternative:** writing the map only through one background program. It would remove the race, but every agent would depend on that program running.

## 59. After a crash, the records decide what a receipt means (2026-12-29)

A check on GitHub failed once: Revim reported ordinary work as changed outside Revim. Before a record is written, its receipt is noted, so that a stopped process leaves no false alarm. The next agent then took that note as written, although the record never was. Starting, finishing and removing a record could all end this way.

Now the next process compares such a note with the records, while it holds their lock. A note that fits becomes the receipt. One that does not is dropped, and the last confirmed receipt counts. `revim records` also looks a second time under the lock before it reports anything. **Limit:** when Revim is stopped while it creates or removes a record, and somebody deletes that same record before the next write, this is not noticed.

## 60. A project is explained from its map, and starts are quoted, not guessed (2026-12-29)

**Explain this project** answers what a newcomer needs before they know which part to ask about. It is made from the map alone, so the canvas, `revim explain` and `revim_explain` say the same, without an AI and without the code itself.

**Quoted.** What the project is comes from its own manifest or README. Where it starts comes from `package.json`, `pyproject.toml`, `Cargo.toml`, a main function or a web application that is made. Each has its line. When nothing says it, Revim says so. It may then name files that no other code uses, marked as inferred.

**What counts as its code.** Tests, settings, styles, examples and documentation are left out and counted apart. This goes by names of files and folders, so an unusual layout can be misjudged. Folders below a Java source folder are package names and do not count for this.

**Order of reading** is a suggestion: the start, the files it uses that use most others, then the files that most others use. No study with people has tested whether it helps. **Alternative:** a text written by a language model. It would read better and could say why, but it costs money, needs a network, and its statements would each need checking. A connected agent can still add one with `revim_show`.

**Found on the way.** Reading the explanations of real projects showed four faults in the map itself. A Go fixture with the project's own module name took all its links, a Rust crate was not recognised when a list stood before its name, `require("..")` did not reach the top `index.js`, and Rust files with their own tests were listed under "No test found". All are fixed.

The list "Where to start" beside the canvas uses the same starts. It used to name whatever nothing else depends on, and for `fd` that was the documentation and the build settings, while the explanation named `src/main.rs`. That guess remains only where the project states no start, and its words now say that it is one.

## 61. A change is reviewed by fixed rules that never hear its author (2026-12-29)

**Worth a second look** is part of every comparison, so the canvas, `revim review`, `revim_review` and the record of a finished task say the same. It reads both versions of the code. A task's title, a commit message, a comment and the map are not used, and no comment switches a rule off. One thing softens: a comment inside an empty `catch` makes that finding a note, because many are harmless and say why. It stays in the list.

**Fact and effect apart.** What changed is stated with both versions, and marked as inferred where Revim read text and not structure. What may follow from it is always called possible. The order says how much would depend on a mistake, not how likely one is.

**Quiet on purpose.** A list that is mostly noise is not read. A check that moved, was reformatted or went with its function is left out. So is a test that now stands in another file, if it asks for as much there. Tests and examples may do what a program should not.

**Beside other tools.** Linters and scanners judge the code as it is. This looks only at what a change took away or loosened, which they mostly do not say. Their results can be imported next to it. **Alternative:** a review by a language model. It could see wrong logic, but it costs money, needs a network, and can be talked round by the text it reads. It may be added beside the rules, not instead of them.

**Found on the way.** One file nested thousands deep, such as a long generated sum, stopped the mapping of the whole project. It is now marked as not read. Tests that were moved to other files were called weaker. Both are fixed.

## 62. A person can set a finding aside, an agent cannot even suggest it (2026-12-30)

A finding that is fine has to go away, or the list is no longer read. **Set aside** asks for a reason, signs it like any other approval, and keeps it in the map. The finding moves to a list of its own, with who, when and why, and can be reopened. `--strict` lets it pass.

**No suggestions.** Elsewhere agents may suggest and a person decides. Here the suggestion would be the author's excuse beside the finding, and this review exists because it does not hear the author. For the same reason the words of an entry without a valid signature are not shown.

**What a decision covers** is exactly one change. The id of a finding is a SHA-256 of all that it says. The 32-bit number used before could have been matched on purpose by another change. Some findings do not say enough: an empty `catch` does not say what it hides, a weaker test gives only a count, and long lines are cut. For those the decision also covers both versions of the file, so any later edit there asks again and offers the earlier reason. One version is not enough: when a check is taken out, the later file reads the same whichever check it was.

**Not in the map:** the lines of code. An export promises to hold none, so an entry has digests, the rule, the path and the reason.

**Limits.** It needs VS Code. A build server trusts no key and counts everything as open. Moving a file, or a new wording of a rule in a later version, asks again. A requirement that was confirmed before is settled by confirming it again and not by a reason.

## 63. Documents are checked against what a change took away (2026-12-30)

A change to a rate, a route or a name used to leave the README, the guides and `AGENTS.md` wrong without a word. People and agents then act on them. The review now lists such sentences.

**The question is small on purpose.** Is something that the sentence names gone from the whole code, and does it still state the value from before? That needs no understanding of the language, works for every language that Revim reads, and has an answer. Whether a document was right to begin with is not asked: it would list old faults with every change.

**Quiet on purpose.** A name counts only if the earlier code defined it and no later code has it, tests and comments aside. An ordinary word counts only where it stands alone as code. When a document uses just the words of a name, as in "a commission of 5%" for `COMMISSION_RATE`, the finding is a note that says "may be about". Changelogs, decisions, upgrade guides, and passages that say they are about an earlier version stay out.

**Asked of the statement, not of the line.** The first version skipped every line that was edited together with the change. An agent that reformats a file would have hidden everything. What counts now is whether the document already said it.

**Found on the way.** `AGENTS.md` has a place of its own on the map, and its findings were lost for that reason. RevimBreak S13 found it. **Alternative:** a language model that reads all documents. It would find more, for money, with a network, and with text in the documents that can talk to it.

## 64. A request can add findings, and never take one away (2026-12-30)

Decision 61 keeps the author's words out of the review. Work beyond the request cannot be seen without the request, and most requests reach Revim through the agent that does the work. So the request got one power only: files that changed without a connection to it are listed under **Was this asked for?** Every other finding is the same with any request, or none.

**Read once, at the start.** The part that a person selected, and the paths, names in the code and rare words of the request, become a list of parts in the record of the work. What is said later does not widen it. An agent can still word the request widely, so Revim always says what it understood, and whether an agent passed it on.

**A connection** is an import, a call or another link on the map, before or after the change, directly or through other changed files. New files side by side, and the same name in the changed code of both, count too. That is generous, because a list of false accusations is not read. It is a question and not a verdict: a new formatter touches everything, rightly.

**No guess.** When the request names nothing on the map, or nothing that it names has changed, Revim says so and lists nothing.

**Limit.** Most extra work is missed, above all in small projects, where everything is connected. **Alternative:** a language model that compares request and change. It would understand more, for money, with a network, and could be talked round by either text.

## 65. A consequence is a way through the code, and says when it is only possible (2026-12-30)

"Used by twelve functions" does not tell a person what to try. A route or a page does. So a changed rule, figure or removed check is followed to the code that answers a route, and from there through requests to pages.

**Two groups.** "Comes out at" is used when every step names the one before it. "Could come out at" is used when the way leads through a whole object, class or file, or through code that runs on load. The first version had one group. It said that a function of a service comes out at every route of the controller that holds it, which was false for most of them.

**What routes hang on is no way.** Every handler uses `app`. Following that would lead from anything that builds the app to every route. Only a router that states what it depends on, as in FastAPI, passes that on.

**The way is shown**, so that a person can disagree with a step. Five addresses at most are listed, nearest first, with the number of the others.

**Limit.** This says where code is used, not what a visitor will notice. No address does not mean that nothing changes. **Alternative:** traces of the running program. They would be exact for what ran and silent about the rest, and Revim never runs a project by itself.
