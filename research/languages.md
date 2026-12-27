# Languages

**Status:** what Revim reads is listed on the [language page](../docs/LANGUAGES.md), which is written from the code. This page keeps the reasons and what is still open.

## Question

What does each language mean that a shared map must not lose, and what does Revim read today?

## The first readers

| Language | How | Found | Not found | Meaning to keep |
|---|---|---|---|---|
| TypeScript, JavaScript | TypeScript compiler | Imports, exports, routes, browser requests, table access, embedded SQL | Calls through variables, dynamic paths, types across files | A promise is not a thread. Order depends on `await` |
| Python | Lexical | Imports, public names | Imports made at run time, decorators | Importing a module runs it |
| Go | Lexical | Imports, exported names | Use inside one package, blank imports | Channels block. Goroutines are not threads |
| Java, Kotlin | Lexical | Imports, public types | Use inside one package, injected objects | Checked errors in Java, suspending functions in Kotlin |
| SQL | Own reader | Tables, columns, foreign keys, row-level security, policies | Views, functions, triggers, most dialect features | A transaction is all or nothing. A policy filters rows without an error |

## Meaning that still needs its own representation

Revim now lists definitions and links for all of these. The meaning in the second column is at most recognised by keywords.

| Language | Meaning that needs its own representation | Specification |
|---|---|---|
| Rust | Ownership and borrowing, errors as values | [Reference](https://doc.rust-lang.org/reference/) |
| C# | Partial types, async streams | [Specification](https://learn.microsoft.com/dotnet/csharp/language-reference/) |
| C, C++ | Preprocessor, manual lifetime, undefined behaviour | ISO standards, not free |
| CUDA, HLSL, GLSL, WGSL | The same code runs many times at once, with separate memory | [WGSL](https://www.w3.org/TR/WGSL/) |
| Verilog, VHDL | Everything happens at once. Code describes circuits | IEEE standards, not free |
| Solidity | Storage costs money, a failed call reverts | [Documentation](https://docs.soliditylang.org/) |
| Elixir, Erlang | Processes that share nothing and are restarted | [Documentation](https://www.erlang.org/doc/) |
| Prolog | Search and unification, no fixed direction | Research pending |

The links are starting points and have not been reviewed in full.

## Before a language counts as fully supported

A page with version, type and memory model, concurrency, errors, how dependencies are found, known limits, and at least ten test cases including ones that must **not** produce a link.

## Changes in a language

Revim has no feature that suggests newer language functions. Two examples from the specification show why the runtime has to be checked first:

- `toSorted()` has worked in all major browsers since July 2023 and is [widely available since 4 January 2026](https://web-platform-dx.github.io/web-features-explorer/features/array-by-copy). It returns a new array. `sort()` changes the original, so replacing one with the other can change behaviour.
- `Object.groupBy()` has worked in current browsers [since 5 March 2024](https://web-platform-dx.github.io/web-features-explorer/features/array-group). It returns an object without a prototype.

**Proposed implementation:** one adapter per language behind `LanguageAdapter`. **Alternative:** Tree-sitter (MIT) for syntax, SCIP (Apache-2.0) for precise symbols. **Risk:** many shallow languages make the map look more complete than it is. **Validated when:** the accuracy test in [docs/TESTING.md](../docs/TESTING.md) exists.
