# Attention, trust and understanding

**Status:** first pass complete, from abstracts and summaries. No study of Revim exists.

## Question

What goes wrong when people rely on an AI to build software, and what can a map do about it?

## Findings

| Finding | Source |
|---|---|
| In a randomised trial with 52 mostly junior engineers learning a library, those with AI scored about 50% on a quiz afterwards, and those without about 67%. The gap was largest for debugging. People who asked the AI to explain kept more | [Anthropic](https://www.anthropic.com/research/AI-assistance-coding-skills) |
| Observation of developers working with language models led to a list of 90 cognitive biases in 15 groups | [2601.08045](https://arxiv.org/abs/2601.08045v1), 2026 |
| 21 participants differed in how they rely on AI, described as three types | [ICPC 2026 paper](https://eprints.soton.ac.uk/510998/1/AIRELI_ICPC_sub_.pdf) |

We found no controlled experiment that measures automation bias with coding assistants by that name.

## What Revim does

- Asks for a check in the person's own words: "How will you know it works?"
- Words such as "Test linked. Result unknown" instead of a green tick.
- Keeps "found in code" apart from "confirmed by a person".
- Shows no notifications, and works if nobody ever opens the map.
- Never guesses what someone thinks or feels from their clicks.

**Alternatives:** require a review before every change. That invites approval without reading.

**Risks:** the map itself can become the thing people trust without checking. **Licensing:** not applicable.

**Limitations:** small groups, short tasks, and one study by a company that sells an AI.

**Validated when:** people using Revim notice a false claim by an AI more often than people without it, and are not more confident when they are wrong.
