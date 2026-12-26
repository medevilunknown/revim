# Newer languages

**Status:** looked up once, on 26 December 2026, mostly in search summaries and not in the full specifications. Check a source before relying on it.

## Question

Which newer languages are far enough along that Revim should read them, and which are not?

## Findings

| Language | State found | Revim |
|---|---|---|
| Mojo | [Version 1.0 in August 2026](https://modular.com/blog/modular-26-5-mojo-1-0-is-here). The compiler [became open source](https://phoronix.com/news/Modular-Mojo-Open-Source) under Apache 2.0 a week later | Definitions, imports, some concepts |
| Zig | [0.16.0](https://ziglang.org/download/0.16.0/release-notes.html), before 1.0, and releases still break code | Definitions, imports, some concepts |
| Gleam | Stable, with [1.19](https://raw.githubusercontent.com/gleam-lang/gleam/v1.19.0/CHANGELOG.md) in October 2026 and a [language server](https://gleam.run/language-server) in the same program | Definitions, imports |
| Roc | [0.1.0 reported on 30 November 2026](https://www.it-connect.fr/roc-0-1-0-langage-fonctionnel-premiere-version/), its first numbered release | Definitions, imports. May change |
| MoonBit | [1.0 reported in November 2026](https://pandaily.com/idea-moonbit-1-0-programming-language-ai-agents), by one source. The compiler has [its own licence](https://www.moonbitlang.com/blog/compiler-opensource), which is not a standard open-source one | Definitions. Revim uses none of its code |
| Carbon | Experimental. The [roadmap](https://docs.carbon-lang.dev/docs/project/roadmap.html) named the end of 2026 as the earliest date for 0.1. Whether that happened was not found | Definitions |
| Jai | [Closed beta](https://en.wikipedia.org/wiki/Jai_(programming_language)), no public compiler found | Counted, not read |
| Wing | The company [closed](https://thenewstack.io/?p=22784696). The [code](https://github.com/winglang/wing) is still public | Not read |

Read, but their state was **not** looked up: Odin, V, Grain, Koka, Ballerina, Verse, Lean, Rocq, Dafny, TLA+, Alloy, Move, Cairo, Pkl, CUE, Q#, OpenQASM and WebAssembly's text and interface forms.

Not looked up and not read: Vale, Bend, Triton, neuromorphic, biological and differentiable languages, and ROS 2 interface files.

## What this means

Reading a language as text is cheap, so an unstable one can be listed early as long as the page says so. A real parser is only worth its upkeep for a language that has stopped changing.

**Validated when:** each row has been checked against the specification and tried on a real project. So far only Zig and Gleam, of those above, were tried on one.
