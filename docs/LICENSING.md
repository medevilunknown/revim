# Licensing assessment

Specification deliverable 16. Checked 2026-12-26 from `package-lock.json` and the GitHub API. This is an engineering review, not legal advice.

## Revim

Apache-2.0. It allows commercial use, includes a patent grant, and fits the code that ships with it.

## What ships in the extension

| Library | Licence |
|---|---|
| TypeScript compiler 5.9.3 | Apache-2.0 |
| `@modelcontextprotocol/server` and `core` 2.6.0 | Apache-2.0 |
| `@anthropic-ai/sdk` 1.25.0 | Apache-2.0 |
| `@opentelemetry/api` | Apache-2.0 |
| `zod`, `ajv`, `ajv-formats`, `content-type`, `fast-deep-equal`, `json-schema-traverse`, `partial-json-parser`, `standardwebhooks`, `@stablelib/base64` | MIT |
| `fast-uri`, `neoqs` | BSD-3-Clause |
| `fast-sha256` | Unlicense |

The full texts are in [THIRD-PARTY-NOTICES.txt](../apps/vscode-extension/THIRD-PARTY-NOTICES.txt), which ships in the package. Every build writes it from the finished bundles, including libraries that were compiled into another library. The build stops if a package or a marked compiled-in library has no licence text. Source that a library copied in without a marker has to be listed by hand in `notices.mjs`; two such copies are known, both in the Anthropic SDK.

## Tools used only to build

All are permissive, except `@vscode/vsce-sign`, which has its own Microsoft licence. It signs packages and is not included in them.

## Artwork

The mascot and symbol references were generated with ChatGPT, as stated by the maintainer on 2026-12-26. The vector files in this repository are redrawn as code from those references.

- OpenAI's [Terms of Use](https://openai.com/policies/row-terms-of-use/), effective 2026-01-01, say that as between the user and OpenAI, and as far as the law permits, the user owns the output. They list no separate limit on commercial use. Checked 2026-12-26.
- The same terms say that other people may receive similar output, and forbid presenting output as made by a human. Keep the AI origin stated.
- Accounts in the EEA, Switzerland or the UK, and ChatGPT Enterprise or API accounts, have their own terms, which were not checked.
- In the United States, the Copyright Office says that material generated only from prompts is not protected by copyright, while a person's own arrangement or changes can be. Others may therefore be free to copy the reference images. A trademark is a separate question. Ask a lawyer if the brand matters commercially. [Source](https://www.copyright.gov/newsnet/2025/1060.html)

## Candidates that need care

| Project | Licence | Consequence |
|---|---|---|
| Renovate | AGPL-3.0 | Run as a separate program, never bundle |
| Semgrep, OpenGrep | LGPL-2.1 | Run as separate programs. Check the terms of the rules as well |
| OWASP BenchmarkJava | GPL-2.0 | Use as test data only |
| n8n | Not recognised by GitHub. The project calls it fair-code | Not open source. Study only |
| GitNexus | PolyForm Noncommercial 1.0.0, read on 2026-12-28 | Not open source. No commercial use. Measure it separately, reuse no code |
| Serena | GPL-3.0-or-later, read on 2026-12-28 | Run as a separate program, never bundle |
| context-mode, LiteLLM, ELK.js, liboqs | Not recognised by GitHub | Read the licence file before any use |
| Claude Code | None declared | Connect to it. Reuse no code |

Source being visible does not make a project open source. The full table is in [research/competitors.md](../research/competitors.md).
