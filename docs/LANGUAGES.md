# Languages

This page is written by `npm run docs` from the readers in the code. Do not edit it by hand.

Revim reads 98 programming languages and 33 formats for layout, interfaces, infrastructure, builds and policies. **Reading is not full understanding.** The levels below say how far it goes, and each one is proved by a sample in `packages/analyzer/test/packs.test.js` or by the tests of the seven older readers.

## What the levels mean

| Level | Meaning | Today |
|---|---|---|
| 0 Detected | Revim knows what a file is | Every language on this page |
| 1 Syntax | A real parser reads the file | TypeScript and JavaScript only, also inside Vue, Svelte and Astro. All others are read as text, with comments and strings set aside |
| 2 Definitions | Functions, classes, modules and the like | Partly: mostly those at the top of a file |
| 3 Links between files | An import leads to the file it names | Partly: see each language |
| 4 Control and data flow | What calls what, and where values go | Partly, for TypeScript, JavaScript, Python, Java, Kotlin, Dart, Rust, C# and Go: which function, method or constant uses which other one, across files. Java, Kotlin, Dart, Rust, C# and Go also by the type of a value. The order of steps and the way of a value at run time are not followed |
| 5 Frameworks | Addresses that code serves | Partly, for common web frameworks |
| 6 Particular concepts | Ownership, goroutines, GPU kernels, clocks and so on | Partly: recognised by keywords and marked as inferred. Never checked |
| 7 Links to other languages | A page calls a server in another language, or code uses a table | Partly, and marked as inferred |
| 8 Running programs | What happens when it runs | None. Revim never runs a program |
| 9 Effects of a change | What a change could reach | Partly: through the links of level 3 |

## Programming languages

| Language | Files | Definitions | Links between files | Addresses | Particular concepts | Links to other languages |
|---|---|---|---|---|---|---|
| ABAP | `*.abap` | Partly | Partly | - | - | - |
| Ada | `*.adb`, `*.ads`, `*.ada` | Partly | Partly | - | Partly | - |
| Agda | `*.agda` | Partly | Partly | - | - | - |
| Alloy | `*.als` | Partly | Partly | - | - | - |
| Apex | `*.cls`, `*.trigger` | Partly | - | - | - | - |
| Assembly | `*.s`, `*.asm`, `*.nasm` | Partly | Partly | - | Partly | - |
| Astro | `*.astro` | Partly | Partly | Partly | - | Partly |
| Ballerina | `*.bal` | Partly | - | - | Partly | Partly |
| C | `*.c`, `*.h` | Partly | Partly | - | Partly | Partly |
| C# | `*.cs`, `*.csx` | Partly | Partly | Partly | Partly | Partly |
| C++ | `*.cc`, `*.cpp`, `*.cxx`, `*.hpp`, `*.hh` and 7 more | Partly | Partly | - | Partly | Partly |
| Cairo | `*.cairo` | Partly | Partly | - | Partly | - |
| Carbon | `*.carbon` | Partly | - | - | - | - |
| Chapel | `*.chpl` | Partly | Partly | - | Partly | - |
| Clojure | `*.clj`, `*.cljs`, `*.cljc` | Partly | Partly | - | Partly | Partly |
| COBOL | `*.cob`, `*.cbl`, `*.cobol`, `*.cpy` | Partly | Partly | - | Partly | - |
| CoffeeScript | `*.coffee` | Partly | Partly | - | - | Partly |
| Common Lisp | `*.lisp`, `*.lsp`, `*.asd`, `*.cl` | Partly | Partly | - | - | - |
| Crystal | `*.cr` | Partly | Partly | - | Partly | Partly |
| CUDA | `*.cu`, `*.cuh` | Partly | Partly | - | Partly | - |
| D | `*.d` | Partly | Partly | - | - | Partly |
| Dafny | `*.dfy` | Partly | Partly | - | Partly | - |
| Dart | `*.dart` | Partly | Partly | Partly | Partly | Partly |
| Datalog | `*.dl` | Partly | Partly | - | - | - |
| Elixir | `*.ex`, `*.exs` | Partly | Partly | Partly | Partly | Partly |
| Emacs Lisp | `*.el` | Partly | Partly | - | - | - |
| Erlang | `*.erl`, `*.hrl` | Partly | Partly | - | Partly | Partly |
| F# | `*.fs`, `*.fsi`, `*.fsx` | Partly | Partly | - | Partly | Partly |
| Fortran | `*.f90`, `*.f95`, `*.f03`, `*.f08`, `*.f` and 2 more | Partly | Partly | - | Partly | - |
| GDScript | `*.gd` | Partly | Partly | - | Partly | - |
| Gleam | `*.gleam` | Partly | Partly | - | - | Partly |
| GLSL | `*.glsl`, `*.vert`, `*.frag`, `*.geom`, `*.comp` and 4 more | Partly | Partly | - | Partly | - |
| Go | `*.go` | Partly | Partly | Partly | Partly | Partly |
| Grain | `*.gr` | Partly | Partly | - | - | - |
| Groovy | `*.groovy`, `*.gradle`, `Jenkinsfile`, `Jenkinsfile.*`, `*.jenkinsfile` | Partly | Partly | - | - | Partly |
| Haskell | `*.hs`, `*.lhs` | Partly | Partly | - | Partly | Partly |
| Haxe | `*.hx` | Partly | Partly | - | - | Partly |
| HLSL | `*.hlsl`, `*.hlsli`, `*.fx`, `*.fxh`, `*.cginc` and 2 more | Partly | Partly | - | Partly | - |
| Idris | `*.idr` | Partly | Partly | - | - | - |
| Java and Kotlin | `*.java`, `*.kt`, `*.kts` | Partly | Partly | Partly | Partly | Partly |
| Julia | `*.jl` | Partly | Partly | - | Partly | Partly |
| Jupyter notebooks | `*.ipynb` | Partly | Partly | Partly | - | Partly |
| Koka | `*.kk` | Partly | Partly | - | - | - |
| Lean | `*.lean` | Partly | Partly | - | Partly | - |
| Lua | `*.lua`, `*.luau` | Partly | Partly | - | Partly | Partly |
| MATLAB | `*.m` | Partly | - | - | Partly | - |
| Mend | `*.mend` | Partly | - | - | Partly | - |
| Metal | `*.metal` | Partly | Partly | - | Partly | - |
| Mojo | `*.mojo` | Partly | Partly | - | Partly | - |
| MoonBit | `*.mbt` | Partly | - | - | - | - |
| Move | `*.move` | Partly | Partly | - | Partly | - |
| Nim | `*.nim`, `*.nims` | Partly | Partly | - | Partly | Partly |
| Nix | `*.nix` | - | Partly | - | - | - |
| Objective-C | `*.m`, `*.mm`, `*.h` | Partly | Partly | - | Partly | Partly |
| OCaml | `*.ml`, `*.mli` | Partly | Partly | - | Partly | Partly |
| Odin | `*.odin` | Partly | - | - | - | - |
| OpenCL C | `*.cl` | Partly | Partly | - | Partly | - |
| OpenQASM | `*.qasm` | Partly | Partly | - | Partly | - |
| Pascal and Delphi | `*.pas`, `*.dpr`, `*.lpr` | Partly | Partly | - | - | Partly |
| Perl | `*.pl`, `*.pm`, `*.t` | Partly | Partly | - | - | Partly |
| PHP | `*.php`, `*.phtml` | Partly | Partly | Partly | Partly | Partly |
| PL/I | `*.pli`, `*.pl1` | Partly | Partly | - | - | - |
| PowerShell | `*.ps1`, `*.psm1`, `*.psd1` | Partly | Partly | - | - | Partly |
| Prolog | `*.pl`, `*.pro`, `*.prolog` | Partly | Partly | - | - | - |
| Python | `*.py`, `*.pyi` | Partly | Partly | Partly | Partly | Partly |
| Q# | `*.qs` | Partly | Partly | - | Partly | - |
| R | `*.r` | Partly | Partly | - | Partly | Partly |
| Rego | `*.rego` | Partly | Partly | - | - | - |
| Roc | `*.roc` | Partly | Partly | - | - | - |
| Rocq | `*.v` | Partly | Partly | - | Partly | - |
| RPG | `*.rpgle`, `*.sqlrpgle`, `*.rpg` | Partly | Partly | - | - | - |
| Ruby | `*.rb`, `*.rake`, `*.gemspec`, `*.ru`, `Rakefile` and 1 more | Partly | Partly | Partly | Partly | Partly |
| Rust | `*.rs` | Partly | Partly | Partly | Partly | Partly |
| Scala | `*.scala`, `*.sc`, `*.sbt` | Partly | Partly | - | Partly | Partly |
| Scheme and Racket | `*.scm`, `*.ss`, `*.sld`, `*.rkt` | Partly | Partly | - | - | - |
| Shell | `*.sh`, `*.bash`, `*.zsh`, `*.fish`, `*.ksh` and 1 more | Partly | Partly | - | Partly | Partly |
| Solidity | `*.sol` | Partly | Partly | - | Partly | - |
| SQL | `*.sql`, `*.pgsql`, `*.psql` | Partly | - | - | Partly | Partly |
| Svelte | `*.svelte` | Partly | Partly | Partly | - | Partly |
| Swift | `*.swift` | Partly | - | - | Partly | Partly |
| Tcl | `*.tcl`, `*.tk`, `*.xdc`, `*.sdc` | Partly | Partly | - | - | Partly |
| TLA+ | `*.tla` | Partly | Partly | - | - | - |
| TypeScript and JavaScript | `*.ts`, `*.tsx`, `*.js`, `*.jsx`, `*.mjs` and 3 more | Partly | Partly | Partly | Partly | Partly |
| Unity shaders | `*.shader` | Partly | Partly | - | - | - |
| V | `*.v` | Partly | - | - | - | - |
| Vala | `*.vala`, `*.vapi` | Partly | - | - | - | Partly |
| Verilog and SystemVerilog | `*.v`, `*.vh`, `*.sv`, `*.svh` | Partly | Partly | - | Partly | - |
| Verse | `*.verse` | Partly | - | - | Partly | - |
| VHDL | `*.vhd`, `*.vhdl` | Partly | Partly | - | Partly | - |
| Vim script | `*.vim` | Partly | Partly | - | - | - |
| Visual Basic | `*.vb`, `*.bas`, `*.frm` | Partly | Partly | - | - | Partly |
| Vue | `*.vue` | Partly | Partly | Partly | - | Partly |
| Vyper | `*.vy`, `*.vyi` | Partly | Partly | - | Partly | - |
| WebAssembly text | `*.wat`, `*.wast` | Partly | - | - | - | - |
| WGSL | `*.wgsl` | Partly | - | - | Partly | - |
| Windows batch | `*.bat`, `*.cmd` | Partly | Partly | - | - | - |
| Wolfram Language | `*.wl`, `*.wls`, `*.m` | Partly | Partly | - | - | - |
| Zig | `*.zig` | Partly | Partly | - | Partly | - |

## Layout, interfaces, infrastructure, builds and policies

| Language | Files | Definitions | Links between files | Addresses | Particular concepts | Links to other languages |
|---|---|---|---|---|---|---|
| .NET projects | `*.csproj`, `*.fsproj`, `*.vbproj`, `*.vcxproj` | - | Partly | - | - | - |
| Agent instructions | `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `SKILL.md`, `.github/copilot-instructions.md` and 5 more | Partly | Partly | - | - | Partly |
| Bazel and Starlark | `BUILD`, `BUILD.bazel`, `WORKSPACE`, `MODULE.bazel`, `*.bzl` and 1 more | Partly | Partly | - | - | - |
| Bicep | `*.bicep` | Partly | Partly | - | - | - |
| Cap'n Proto and FlatBuffers | `*.capnp`, `*.fbs` | Partly | Partly | - | - | - |
| Cedar | `*.cedar`, `*.cedarschema` | Partly | - | - | Partly | - |
| CMake | `CMakeLists.txt`, `*.cmake` | Partly | Partly | - | - | - |
| CSS | `*.css` | Partly | Partly | - | - | - |
| CUE | `*.cue` | Partly | - | - | - | - |
| Docker Compose | `docker-compose*.yml`, `docker-compose*.yaml`, `compose.yml`, `compose.yaml`, `compose.*.yml` and 1 more | Partly | Partly | - | - | - |
| Dockerfile | `Dockerfile`, `Dockerfile.*`, `*.dockerfile`, `Containerfile` | Partly | Partly | - | - | Partly |
| GitHub Actions | `.github/workflows/*.yml`, `.github/workflows/*.yaml`, `.github/actions/**/action.yml`, `.github/actions/**/action.yaml` | Partly | Partly | - | - | Partly |
| GitLab CI | `.gitlab-ci.yml`, `*.gitlab-ci.yml` | Partly | Partly | - | - | Partly |
| Godot scenes | `*.tscn` | Partly | Partly | - | - | Partly |
| GraphQL | `*.graphql`, `*.gql`, `*.graphqls` | Partly | Partly | - | - | - |
| HTML | `*.html`, `*.htm`, `*.xhtml` | - | Partly | - | Partly | Partly |
| HTML templates | `*.hbs`, `*.ejs`, `*.erb`, `*.twig`, `*.jinja` and 6 more | - | Partly | - | - | - |
| Jsonnet | `*.jsonnet`, `*.libsonnet` | Partly | Partly | - | - | - |
| Kubernetes and Helm | `k8s/**/*.yaml`, `k8s/**/*.yml`, `kubernetes/**/*.yaml`, `kubernetes/**/*.yml`, `manifests/**/*.yaml` and 6 more | Partly | Partly | - | Partly | - |
| LaTeX | `*.tex`, `*.sty`, `*.cls` | Partly | Partly | - | - | - |
| Make | `Makefile`, `GNUmakefile`, `*.mk`, `justfile` | Partly | Partly | - | - | Partly |
| Maven | `pom.xml` | - | Partly | - | - | - |
| Meson | `meson.build` | Partly | Partly | - | - | - |
| OpenAPI and AsyncAPI | `openapi*.yaml`, `openapi*.yml`, `openapi*.json`, `swagger*.yaml`, `swagger*.yml` and 5 more | Partly | Partly | - | - | - |
| Pkl | `*.pkl` | Partly | Partly | - | - | - |
| Prisma | `*.prisma` | Partly | - | - | - | - |
| Protocol Buffers | `*.proto` | Partly | Partly | - | - | - |
| Razor | `*.razor`, `*.cshtml` | - | Partly | Partly | - | Partly |
| Sass and Less | `*.scss`, `*.sass`, `*.less` | Partly | Partly | - | - | - |
| Terraform | `*.tf`, `*.hcl`, `*.tofu` | Partly | Partly | - | - | - |
| Thrift | `*.thrift` | Partly | Partly | - | - | - |
| WebAssembly interfaces | `*.wit` | Partly | - | - | - | - |
| WSDL and XML Schema | `*.wsdl`, `*.xsd` | Partly | Partly | - | - | - |

## What each reader leaves out

- **ABAP:** Database statements are not read.
- **Agda:** Revim does not check proofs.
- **Agent instructions:** Headings and links to files are read. The instructions are never followed.
- **Alloy:** Revim does not check specifications.
- **Assembly:** Instructions are not interpreted, and calls to labels in other files are not linked.
- **Astro:** The part between the dashes is read in full. The template is not.
- **C:** Code produced by macros is not seen. Headers are matched by name and folder, not by the paths a build sets. Two that fit equally well are left out.
- **C#:** Uses are followed through classes, members and types, also inside one namespace. Operators, implicit conversions and code that a generator writes are not followed. Injected services lead to the declared type, not to the class that is chosen when the program starts.
- **C++:** Templates and macros are not expanded. Headers are matched by name and folder, not by the paths a build sets. Two that fit equally well are left out.
- **Carbon:** Carbon is experimental and its syntax still changes. Links between its files are not drawn.
- **Cedar:** Whether the policy is right was not checked.
- **CMake:** The source files of a target are not linked.
- **COBOL:** A program called through a variable is not linked. SQL inside COBOL is not read.
- **CSS:** Custom properties, animations and layers are listed. Which rule applies to which element is not worked out.
- **CUE:** Imports written as a list, and packages of the project, are not linked.
- **Dafny:** Revim does not check proofs.
- **Dart:** In Dart, uses are followed through classes, mixins, extensions, enums, functions, methods, fields and types, by the type of a value. Types that come from other packages are not known, so what an extension adds to them can be missed. Generated files are left out. The tree of widgets is not drawn.
- **Datalog:** Only the Soufflé form is read.
- **Docker Compose:** Networks, volumes and settings are not drawn.
- **Dockerfile:** Commands inside the image are not followed.
- **Fortran:** OpenMP directives are comments in Fortran and are not reported.
- **GitHub Actions:** When a workflow starts and what it may access are not drawn.
- **Go:** Uses are followed through functions, methods, fields and types, also inside one package and for each system a file is built for. A call through an interface leads to the interface, not to the types that meet it.
- **GraphQL:** The code that answers a field is not linked.
- **HTML:** Scripts inside a page are noted but not read.
- **HTML templates:** Partials named by a helper are not linked.
- **Idris:** Revim does not check proofs.
- **Java and Kotlin:** In Java and Kotlin (.kt), uses are followed through classes, functions, methods, fields and types, also inside one package and between the two languages. Kotlin extensions, receiver lambdas, operators and delegated properties are followed. Scripts (.kts) are still read as text. Injected services lead to the declared type, not to the class chosen when the program starts. Generated code and arbitrary external library types are not known.
- **Jupyter notebooks:** Cells written in Python are read. They are never run, and their outputs are never opened. The order in which someone ran them is not known. Cells are linked by the names they share, so a table changed by a method such as `append` is not seen as changed.
- **Kubernetes and Helm:** Only files in folders named k8s, kubernetes, manifests, helm or charts are recognised. Values of secrets are never copied.
- **Lean:** Revim does not check proofs.
- **Lua:** Roblox requires that name an instance, not a file, are not linked.
- **Maven:** Libraries are not listed.
- **Mend:** Calls and effects are not read from the text. The compiler knows them exactly: revim program draws what anvil graph writes.
- **MoonBit:** Packages are folders, and links to them are not drawn.
- **Odin:** Imports of a folder in the project are not linked.
- **OpenAPI and AsyncAPI:** Addresses are listed, but not joined to the code that serves them, because a description is not the server.
- **PHP:** A prefix that a group of routes adds is not included.
- **Prisma:** Models are listed, not drawn as tables.
- **Prolog:** The search that answers a question is not simulated.
- **Protocol Buffers:** Code generated from these files is not linked to them.
- **Python:** Uses are followed by name. Types, and names built while running, are not followed.
- **Rego:** Whether the policy is right was not checked.
- **Roc:** Roc is at version 0.1 and its syntax may change.
- **Rocq:** Revim does not check proofs.
- **RPG:** Only free-form code is read, not the older fixed columns.
- **Rust:** In Rust, uses are followed through modules, structs, enums, traits, functions, methods, fields and constants, by the type of a value. What is given to a macro is read, but what a macro writes is not, so parts made by a macro can be missed. Types from other crates are known by name only. Every feature counts as switched on. Ownership and lifetimes are not checked.
- **Scala:** Hardware written with Chisel is recognised, but its circuit is not built.
- **Shell:** Commands and paths built from variables are not followed.
- **Solidity:** Gas and storage layout are not calculated. This is not a security review.
- **SQL:** Written for PostgreSQL. Other dialects are read as far as their statements agree. Functions and triggers are named but not linked.
- **Svelte:** The script is read in full. The template is not.
- **Swift:** Files of one app use each other without importing, and that is not followed.
- **Terraform:** What is really deployed is not known.
- **TLA+:** Revim does not check specifications.
- **TypeScript and JavaScript:** Calls between functions and the types of values are not followed.
- **V:** Modules are folders, and links to them are not drawn.
- **Verilog and SystemVerilog:** Signals, timing and clock domains are not traced.
- **Verse:** Only types and imported modules are read.
- **VHDL:** Signals, timing and clock domains are not traced.
- **Vue:** The script is read in full. The template is not.
- **WebAssembly interfaces:** Uses between packages are not linked.
- **WGSL:** WGSL has no imports of its own.

## How the languages differ

A shared map must not make every language look like JavaScript. These are the differences a reader records about each one.

| Language | Style | Memory | Several things at once | How it runs |
|---|---|---|---|---|
| ABAP | business, object-oriented |  |  | Run by an SAP system |
| Ada | procedural, concurrent, embedded |  | Tasks and protected objects | Compiled to machine code |
| Agda | proof, functional |  |  | Checked by Agda |
| Alloy | specification |  |  | Explored by a solver |
| Apex | object-oriented |  |  | Run by Salesforce |
| Assembly | machine | Registers and raw addresses |  | Assembled to machine code |
| Ballerina | network, concurrent |  | Workers that send messages | Compiled for the Java virtual machine |
| C | procedural, systems | Managed by hand | Threads from the platform or a library | Compiled to machine code |
| C# | object-oriented, functional, generic | Garbage collection | Tasks and threads | Compiled for .NET |
| C++ | object-oriented, generic, procedural, systems | Managed by hand or by owning objects | Threads from the platform or a library | Compiled to machine code |
| Cairo | contract | Ownership, with memory written once |  | Run by a prover |
| Carbon | object-oriented, systems |  |  | Compiled to machine code |
| Chapel | parallel, distributed |  | Tasks on several locales | Compiled to machine code |
| Clojure | functional | Garbage collection, values that do not change |  | Compiled for the Java virtual machine or JavaScript |
| COBOL | procedural, business | Fixed records |  | Compiled, often for a mainframe |
| CoffeeScript | object-oriented |  |  | Compiled into JavaScript |
| Common Lisp | functional, object-oriented | Garbage collection |  | Compiled or interpreted |
| Crystal | object-oriented | Garbage collection | Fibers and channels | Compiled to machine code |
| CUDA | parallel, systems | Separate host and device memory | Kernels run by many GPU threads | Compiled for a processor and a GPU |
| D | object-oriented, systems | Garbage collection by default |  | Compiled to machine code |
| Dafny | proof, object-oriented |  |  | Checked by a verifier, then compiled |
| Dart | object-oriented, reactive | Garbage collection | One event loop for each isolate | Compiled to machine code or JavaScript |
| Datalog | logic |  |  | Derives every fact that its rules allow |
| Elixir | functional, concurrent, distributed | Garbage collection for each process | Many small processes that send messages | Run by the Erlang virtual machine |
| Emacs Lisp | functional |  |  | Run by Emacs |
| Erlang | functional, concurrent, distributed | Garbage collection for each process | Many small processes that send messages | Run by the Erlang virtual machine |
| F# | functional | Garbage collection |  | Compiled for .NET |
| Fortran | procedural, scientific, parallel | Static and allocatable arrays |  | Compiled to machine code |
| GDScript | object-oriented, event-driven | Reference counting and the scene tree |  | Run by the Godot engine |
| Gleam | functional | Garbage collection | Many small processes that send messages | Compiled for Erlang or JavaScript |
| GLSL | shader, parallel |  |  | Run by a GPU for each vertex, pixel or group |
| Go | procedural, concurrent | Garbage collection | Goroutines and channels | Compiled to machine code |
| Grain | functional | Reference counting |  | Compiled for WebAssembly |
| Groovy | object-oriented, scripting | Garbage collection |  | Run by the Java virtual machine |
| Haskell | functional | Garbage collection, evaluated when needed | Light threads and transactions | Compiled to machine code |
| Haxe | object-oriented |  |  | Compiled into other languages |
| HLSL | shader, parallel |  |  | Run by a GPU for each vertex, pixel or group |
| Idris | functional, proof |  |  | Compiled |
| Java and Kotlin | object-oriented, functional | Garbage collection | Threads, and coroutines in Kotlin | Compiled for the Java virtual machine or Android |
| Julia | multiple dispatch, scientific | Garbage collection | Tasks, threads and processes | Compiled while it runs |
| Jupyter notebooks | exploratory |  |  | Cell by cell, in any order |
| Koka | functional, effects | Reference counting |  | Compiled through C |
| Lean | functional, proof |  |  | Checked by the Lean kernel, or compiled |
| Lua | procedural, scripting | Garbage collection | Coroutines | Interpreted, often inside another program |
| MATLAB | procedural, scientific |  |  | Interpreted |
| Mend | procedural, systems | Fixed-size values on the stack, no heap yet |  | Compiled through C by Anvil |
| Metal | shader, parallel |  |  | Run by an Apple GPU |
| Mojo | systems, parallel | Ownership |  | Compiled for processors and GPUs |
| MoonBit | functional | Garbage collection or reference counting |  | Compiled for WebAssembly, JavaScript or machine code |
| Move | contract | Resources that cannot be copied or lost |  | Run by a blockchain |
| Nim | procedural, metaprogramming | Reference counting by default |  | Compiled through C |
| Nix | functional, declarative |  |  | Evaluated into build steps |
| Objective-C | object-oriented, procedural | Reference counting | Dispatch queues | Compiled to machine code |
| OCaml | functional | Garbage collection |  | Compiled to machine code |
| Odin | procedural, systems, data-oriented | Managed by hand |  | Compiled to machine code |
| OpenCL C | parallel |  |  | Run by a GPU or another accelerator |
| OpenQASM | quantum |  |  | Simulated or run on a quantum computer |
| Pascal and Delphi | object-oriented, procedural | Managed by hand |  | Compiled to machine code |
| Perl | scripting | Reference counting |  | Interpreted |
| PHP | object-oriented, procedural, scripting | Reference counting for one request | One process for each request | Interpreted by a web server |
| PL/I | procedural, business |  |  | Compiled, often for a mainframe |
| PowerShell | scripting |  | Jobs and pipelines of objects | Interpreted |
| Prolog | logic |  |  | Answers questions by searching facts and rules |
| Python | object-oriented, functional, scripting | Reference counting and garbage collection | Coroutines, threads and processes | Interpreted |
| Q# | quantum |  |  | Simulated or run on a quantum computer |
| R | functional, statistical | Garbage collection |  | Interpreted |
| Rego | logic, policy |  |  | Asked by other programs for a decision |
| Roc | functional | Reference counting |  | Compiled to machine code or WebAssembly |
| Rocq | proof, functional |  |  | Checked by the Rocq prover, formerly Coq |
| RPG | procedural, business |  |  | Compiled for IBM i |
| Ruby | object-oriented, scripting | Garbage collection |  | Interpreted |
| Rust | systems, functional, generic | Ownership and borrowing, checked by the compiler | Threads, channels and async | Compiled to machine code |
| Scala | functional, object-oriented | Garbage collection |  | Compiled for the Java virtual machine |
| Scheme and Racket | functional | Garbage collection |  | Interpreted or compiled |
| Shell | scripting |  | Processes and pipes | Interpreted by a shell |
| Solidity | contract, object-oriented | Storage on the chain, and memory for one call | One transaction at a time | Run by a blockchain |
| SQL | declarative, relational |  | Transactions | Planned and run by a database |
| Swift | object-oriented, functional, reactive | Reference counting | Tasks and actors | Compiled to machine code |
| Tcl | scripting |  |  | Interpreted, often by hardware design tools |
| TLA+ | specification, concurrent |  |  | Explored by a model checker |
| TypeScript and JavaScript | functional, object-oriented, event-driven | Garbage collection | One event loop, with promises and workers | Run by a browser or a server runtime |
| Unity shaders | shader |  |  | Run by a GPU |
| V | procedural |  |  | Compiled through C |
| Vala | object-oriented | Reference counting |  | Compiled through C |
| Verilog and SystemVerilog | hardware, concurrent |  | Everything runs at once, in step with clocks | Simulated or turned into a circuit |
| Verse | functional, logic, object-oriented |  | Structured concurrency | Run by Unreal Editor for Fortnite |
| VHDL | hardware, concurrent |  | Processes run at once, in step with clocks | Simulated or turned into a circuit |
| Vim script | scripting |  |  | Run by Vim |
| Visual Basic | object-oriented, event-driven | Garbage collection or reference counting |  | Compiled for .NET, or run by Office |
| Vyper | contract |  |  | Run by a blockchain |
| WebAssembly text | machine | One block of linear memory |  | Run by a WebAssembly engine |
| WGSL | shader, parallel |  |  | Run by a GPU through WebGPU |
| Windows batch | scripting |  |  | Interpreted |
| Wolfram Language | functional, rule-based |  |  | Interpreted |
| Zig | procedural, systems | Managed by hand through allocators |  | Compiled to machine code |

## Not read

- **Known, with no reader yet:** APL, Bend, ColdFusion, Cypher, Elm, Forth, FreeMarker, JSP, Jai, MDX, MLIR, Pony, PromQL, PureScript, ReScript, SAS, SPARQL, SPIR-V, Stan, Vale. A map says how many such files it is missing.
- **Data, on purpose:** JSON, YAML, TOML, XML, INI, CSV, Markdown, SVG, images, model weights and other data. They hold no definitions to draw.
- **Visual tools whose files are binary or data:** Unreal Blueprints, Unity Visual Scripting, material graphs, Node-RED and ONNX.
- **Any other file ending** is not noticed at all. Add the language yourself, as below.

## Add your own language

Put a description in `revim-languages/` at the top of your project. It needs no change to Revim. See [Extending Revim](EXTENDING.md#add-a-language).
