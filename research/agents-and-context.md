# Agents, context and evidence

**Status:** first pass complete, from abstracts and summaries.

## Question

Does a graph of the project make a coding agent better, or only different?

## Findings

| Work | Reported result | Source |
|---|---|---|
| Prometheus | Solved 28.67% of SWE-bench Lite at $0.23 per issue, using a repository graph | [2507.19942](https://arxiv.org/html/2507.19942v1) |
| KGCompass | Repaired 58.3%, found the right function in 56.0% | [2503.21710](https://arxiv.org/html/2503.21710v3) |
| RPG-Encoder | Found the right place within five guesses in 93.7% | [2602.02084](https://arxiv.org/pdf/2602.02084) |

These systems differ in model, tools and tests, so the numbers cannot be compared with each other. We found no controlled study that shows a graph saves tokens. **Revim therefore does not claim that it does.**

## Relevance and proposed use

Finding the right place is where graphs seem to help. So the agent tools answer "where" and "what depends on it" in short replies, and leave reading and editing to the agent.

**Alternatives:** plain search, which is free and often enough. Context compression tools such as Ponytail (MIT) and RTK (Apache-2.0) can be used beside Revim.

**Risks:** a wrong or old map misleads an agent faster than no map. Each reply says how current it is. **Licensing:** no code used.

**Limitations:** preprints, authors' own results. **Validated when:** the four-way comparison in [docs/TESTING.md](../docs/TESTING.md) has been run and published.
