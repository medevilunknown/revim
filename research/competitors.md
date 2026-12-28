# Competitors and building blocks

**Status:** first pass complete. Products were not installed or benchmarked.

## Question

Who already helps people understand software, and what is left for Revim to do?

## Scope and sources

The projects named in the specification. Facts about repositories come from the GitHub API on 2026-12-26. Facts about products come from the pages linked below. Stars are left out because they do not measure quality.

## Findings

1. **Graphs of code for agents are common.** GitNexus, Graphify, CodeGraph, code-review-graph and Understand Anything all offer one, and all were active this month. A graph alone does not set Revim apart.
2. **Architecture tools draw what people write.** LikeC4, Structurizr and Mermaid are precise about intent and do not know whether the code agrees.
3. **Requirement tools write plans for agents.** [GitHub Spec Kit](https://github.github.com/spec-kit/) and Kiro turn a goal into a specification and tasks. The [overview we read](https://infoworld.com/article/4171332/four-cutting-edge-tools-for-spec-driven-development.html) describes no lasting link from a requirement to the code and the person who confirmed it.
4. **Review tools judge changes.** [CodeRabbit](https://docs.coderabbit.ai/management/plans) reviews pull requests and is [free for open-source projects](https://www.coderabbit.ai/FAQ). Sources disagree about its paid prices, so none are repeated here. [Codex Security](https://openai.com/index/codex-security-now-in-research-preview) builds a threat model that a team can edit, and tests suspected problems. It was announced as a research preview.
5. **Tools come and go.** [CodeSee was bought by GitKraken in May 2024](https://gitkraken.com/press/gitkraken-acquires-codesee-launches-devex-platform). Roo Code and the Java library of Structurizr are archived. An open file that outlives its tool is worth something.

## Where Revim can be useful

**The link between what a person asked for, the code that is meant to do it, and who confirmed that it works.** The other parts, such as the map and the agent tools, exist to make that link easy to see.

| | Reads code | Records the goal | Traces goal to code | Says who confirmed it |
|---|---|---|---|---|
| Code graphs for agents | Yes | Not found | Not found | Not found |
| Architecture as code | No | As a drawing | Written by hand | Not found |
| Specification tools | Through an agent | Yes | Not found | Not found |
| Review tools | Yes | Partly, from an issue | Per change | Per change |
| Revim | Yes | Yes | Yes | Yes |

"Not found" means that the pages we read do not mention it. It is not proof of absence.

## Proposed use

Connect to coding agents through MCP. Import SCIP when precise symbols are needed. Run scanners and linters as separate programs and show their findings on the map. Build none of these again.

**Alternatives:** build on GitNexus (noncommercial licence) or CodeGraph (MIT). Both would bring a larger graph and still need the requirement layer.

**Risks:** any of these projects could add requirements quickly. Revim's defence is an open format and honest states, not secrecy.

**Limitations:** no accuracy, speed or token comparison. Snyk, Sonar, GitHub's security tools, Cursor and Copilot have no public repository to check here, and their products were not reviewed: **research pending**.

**Validated when:** the same five tasks are done with the three closest tools on the same repository, and the result is published.

## Repositories checked

"Not recognised" means that GitHub could not identify the licence. Read the file before use.

### Code understanding

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [abhigyanpatwari/GitNexus](https://github.com/abhigyanpatwari/GitNexus) | PolyForm Noncommercial 1.0.0 | v1.6.12, 2026-09-12 | 2026-12-26 | Repository graph for agents and a browser view |
| [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify) | Apache-2.0 | v0.9.133, 2026-12-23 | 2026-12-23 | Repository graph for agents |
| [KnowifyLab/Understand-Anything](https://github.com/KnowifyLab/Understand-Anything) | MIT | v2.10.6, 2026-12-17 | 2026-12-23 | Generated graph and tours of a codebase |
| [ahmedkhaleel2004/gitdiagram](https://github.com/ahmedkhaleel2004/gitdiagram) | MIT | None | 2026-12-26 | Diagram from a GitHub address |
| [MaibornWolff/codecharta](https://github.com/MaibornWolff/codecharta) | BSD-3-Clause | vis-2.12.0, 2026-12-18 | 2026-12-24 | City map of code metrics |
| [scip-code/scip](https://github.com/scip-code/scip) | Apache-2.0 | v0.10.0, 2026-09-03 | 2026-12-26 | Index format for precise code navigation |
| [joernio/joern](https://github.com/joernio/joern) | Apache-2.0 | v4.0.720, 2026-12-26 | 2026-12-26 | Graph for security queries |
| [structurizr/java](https://github.com/structurizr/java) | Apache-2.0 | v5.0.3, 2025-11-21 | 2026-02-01 | **Archived** |
| [likec4/likec4](https://github.com/likec4/likec4) | MIT | v1.62.0, 2026-12-16 | 2026-12-26 | Hand-written architecture as code |
| [mermaid-js/mermaid](https://github.com/mermaid-js/mermaid) | MIT | mermaid@13.0.0, 2026-12-16 | 2026-12-26 | Diagrams from text |
| [colbymchenry/codegraph](https://github.com/colbymchenry/codegraph) | MIT | v1.6.7, 2026-11-30 | 2026-12-26 | Local code graph for agents |
| [tirth8205/code-review-graph](https://github.com/tirth8205/code-review-graph) | MIT | v2.4.0.1, 2026-12-15 | 2026-12-22 | Graph to narrow review context |

### AI engineering

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [openai/codex](https://github.com/openai/codex) | Apache-2.0 | rust-v0.180.0, 2026-12-23 | 2026-12-25 |  |
| [anthropics/claude-code](https://github.com/anthropics/claude-code) | None declared | v2.1.358, 2026-12-24 | 2026-12-25 |  |
| [google-gemini/gemini-cli](https://github.com/google-gemini/gemini-cli) | Apache-2.0 | v0.74.1, 2026-12-17 | 2026-12-24 |  |
| [anomalyco/opencode](https://github.com/anomalyco/opencode) | MIT | v2.6.7, 2026-12-22 | 2026-12-26 |  |
| [cline/cline](https://github.com/cline/cline) | Apache-2.0 | v4.1.30, 2026-12-16 | 2026-12-23 |  |
| [RooCodeInc/Roo-Code](https://github.com/RooCodeInc/Roo-Code) | Apache-2.0 | v3.54.0, 2026-05-15 | 2026-05-15 | **Archived** |
| [Aider-AI/aider](https://github.com/Aider-AI/aider) | Apache-2.0 | v0.86.0, 2025-08-09 | 2026-05-22 | No release since August 2025 |
| [OpenHands/OpenHands](https://github.com/OpenHands/OpenHands) | MIT | v1.60.0, 2026-12-24 | 2026-12-26 |  |
| [SWE-agent/SWE-agent](https://github.com/SWE-agent/SWE-agent) | MIT | v1.1.0, 2025-05-22 | 2026-12-21 |  |

### Quality

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [biomejs/biome](https://github.com/biomejs/biome) | Apache-2.0 | biome@2.6.12, 2026-12-22 | 2026-12-26 |  |
| [eslint/eslint](https://github.com/eslint/eslint) | MIT | v10.17.0, 2026-12-11 | 2026-12-26 |  |
| [oxc-project/oxc](https://github.com/oxc-project/oxc) | MIT | oxlint_v1.99.0, 2026-12-21 | 2026-12-26 |  |
| [astral-sh/ruff](https://github.com/astral-sh/ruff) | MIT | 0.17.8, 2026-12-17 | 2026-12-26 |  |
| [webpro-nl/knip](https://github.com/webpro-nl/knip) | ISC | knip@6.58.0, 2026-12-23 | 2026-12-23 |  |
| [ast-grep/ast-grep](https://github.com/ast-grep/ast-grep) | MIT | 0.51.4, 2026-12-12 | 2026-12-26 |  |
| [openrewrite/rewrite](https://github.com/openrewrite/rewrite) | Apache-2.0 | v8.144.0, 2026-12-26 | 2026-12-26 |  |
| [renovatebot/renovate](https://github.com/renovatebot/renovate) | AGPL-3.0 | 45.54.4, 2026-12-26 | 2026-12-26 |  |
| [sverweij/dependency-cruiser](https://github.com/sverweij/dependency-cruiser) | MIT | v18.9.1, 2026-12-08 | 2026-12-25 |  |
| [stryker-mutator/stryker-js](https://github.com/stryker-mutator/stryker-js) | Apache-2.0 | v10.2.0, 2026-12-18 | 2026-12-26 |  |
| [GoogleChrome/lighthouse](https://github.com/GoogleChrome/lighthouse) | Apache-2.0 | v13.9.1, 2026-12-19 | 2026-12-24 |  |

### Security

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [opengrep/opengrep](https://github.com/opengrep/opengrep) | LGPL-2.1 | v2.2.0, 2026-12-16 | 2026-12-24 |  |
| [semgrep/semgrep](https://github.com/semgrep/semgrep) | LGPL-2.1 | v1.190.0, 2026-12-17 | 2026-12-25 |  |
| [aquasecurity/trivy](https://github.com/aquasecurity/trivy) | Apache-2.0 | v0.77.0, 2026-12-01 | 2026-12-25 |  |
| [google/osv-scanner](https://github.com/google/osv-scanner) | Apache-2.0 | v2.8.1, 2026-12-22 | 2026-12-23 |  |
| [gitleaks/gitleaks](https://github.com/gitleaks/gitleaks) | MIT | v8.30.1, 2026-03-21 | 2026-12-09 |  |
| [bridgecrewio/checkov](https://github.com/bridgecrewio/checkov) | Apache-2.0 | 3.4.16, 2026-12-23 | 2026-12-24 |  |
| [PyCQA/bandit](https://github.com/PyCQA/bandit) | Apache-2.0 | 1.9.4, 2026-02-25 | 2026-12-13 |  |
| [open-policy-agent/opa](https://github.com/open-policy-agent/opa) | Apache-2.0 | v1.23.3, 2026-12-16 | 2026-12-24 |  |
| [anchore/syft](https://github.com/anchore/syft) | Apache-2.0 | v1.58.0, 2026-12-16 | 2026-12-25 |  |
| [DependencyTrack/dependency-track](https://github.com/DependencyTrack/dependency-track) | Apache-2.0 | 5.2.3, 2026-12-09 | 2026-12-23 |  |
| [ossf/scorecard](https://github.com/ossf/scorecard) | Apache-2.0 | v5.7.0, 2026-11-19 | 2026-12-25 |  |

### Sandbox

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [moby/moby](https://github.com/moby/moby) | Apache-2.0 | docker-v29.10.2, 2026-12-10 | 2026-12-25 |  |
| [podman-container-tools/podman](https://github.com/podman-container-tools/podman) | Apache-2.0 | v6.2.1, 2026-11-24 | 2026-12-25 |  |
| [gvisor/gvisor](https://github.com/gvisor/gvisor) | Apache-2.0 | release-20261226.0, 2026-12-26 | 2026-12-26 |  |
| [firecracker-microvm/firecracker](https://github.com/firecracker-microvm/firecracker) | Apache-2.0 | v1.19.0, 2026-12-17 | 2026-12-23 |  |
| [kata-containers/kata-containers](https://github.com/kata-containers/kata-containers) | Apache-2.0 | 4.5.0, 2026-12-18 | 2026-12-25 |  |
| [bytecodealliance/wasmtime](https://github.com/bytecodealliance/wasmtime) | Apache-2.0 | v52.0.1, 2026-12-22 | 2026-12-24 |  |
| [e2b-dev/E2B](https://github.com/e2b-dev/E2B) | Apache-2.0 | acp-python@0.1.5, 2026-12-23 | 2026-12-26 |  |

### Local inference

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [ollama/ollama](https://github.com/ollama/ollama) | MIT | v0.40.26, 2026-12-24 | 2026-12-26 |  |
| [ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp) | MIT | v1.2.0, 2026-12-16 | 2026-12-26 |  |
| [ml-explore/mlx](https://github.com/ml-explore/mlx) | MIT | v0.33.0, 2026-12-18 | 2026-12-26 |  |
| [vllm-project/vllm](https://github.com/vllm-project/vllm) | Apache-2.0 | v0.36.0, 2026-12-25 | 2026-12-26 |  |

### Orchestration

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph) | MIT | 1.3.6, 2026-12-22 | 2026-12-26 |  |
| [pydantic/pydantic-ai](https://github.com/pydantic/pydantic-ai) | MIT | v2.84.0, 2026-12-22 | 2026-12-26 |  |
| [stanfordnlp/dspy](https://github.com/stanfordnlp/dspy) | MIT | 3.5.1, 2026-12-18 | 2026-12-25 |  |
| [BerriAI/litellm](https://github.com/BerriAI/litellm) | Not recognised | v1.115.1, 2026-12-25 | 2026-12-26 |  |

### Media

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [bluenviron/mediamtx](https://github.com/bluenviron/mediamtx) | MIT | v1.23.0, 2026-12-21 | 2026-12-26 |  |
| [ossrs/srs](https://github.com/ossrs/srs) | MIT | v7.0-r0, 2026-12-20 | 2026-12-24 |  |
| [livekit/livekit](https://github.com/livekit/livekit) | Apache-2.0 | v1.14.1, 2026-12-16 | 2026-12-25 |  |

### Cryptography

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [open-quantum-safe/liboqs](https://github.com/open-quantum-safe/liboqs) | Not recognised | 0.17.0, 2026-12-09 | 2026-12-23 |  |
| [cbomkit/cbomkit](https://github.com/cbomkit/cbomkit) | Apache-2.0 | 2.5.0, 2026-12-08 | 2026-12-24 |  |
| [CycloneDX/specification](https://github.com/CycloneDX/specification) | Apache-2.0 | 1.7.2, 2026-09-17 | 2026-12-23 |  |
| [openssl/openssl](https://github.com/openssl/openssl) | Apache-2.0 | openssl-4.1.1, 2026-12-01 | 2026-12-25 |  |

### Visualization

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [xyflow/xyflow](https://github.com/xyflow/xyflow) | MIT | vue@2.1.0, 2026-12-10 | 2026-12-23 |  |
| [retejs/rete](https://github.com/retejs/rete) | MIT | v2.0.6, 2025-06-30 | 2026-12-12 |  |
| [cytoscape/cytoscape.js](https://github.com/cytoscape/cytoscape.js) | MIT | v3.35.1, 2026-12-09 | 2026-12-09 |  |
| [jacomyal/sigma.js](https://github.com/jacomyal/sigma.js) | MIT | sigma@4.1.4, 2026-12-22 | 2026-12-23 |  |
| [kieler/elkjs](https://github.com/kieler/elkjs) | Not recognised | 0.12.2, 2026-11-25 | 2026-12-18 |  |
| [lutzroeder/netron](https://github.com/lutzroeder/netron) | MIT | v9.4.2, 2026-12-25 | 2026-12-25 |  |
| [node-red/node-red](https://github.com/node-red/node-red) | Apache-2.0 | 5.0.12, 2026-12-18 | 2026-12-23 |  |
| [n8n-io/n8n](https://github.com/n8n-io/n8n) | Not recognised | n8n@3.7.6, 2026-12-24 | 2026-12-26 |  |
| [google/perfetto](https://github.com/google/perfetto) | Apache-2.0 | v60.0, 2026-12-18 | 2026-12-26 |  |

### Machine learning and lineage

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [onnx/onnx](https://github.com/onnx/onnx) | Apache-2.0 | v1.24.0, 2026-12-18 | 2026-12-26 |  |
| [tensorflow/tensorboard](https://github.com/tensorflow/tensorboard) | Apache-2.0 | 2.22.0, 2026-12-03 | 2026-12-16 |  |
| [mlflow/mlflow](https://github.com/mlflow/mlflow) | Apache-2.0 | v3.19.0, 2026-12-21 | 2026-12-26 |  |
| [treeverse/dvc](https://github.com/treeverse/dvc) | Apache-2.0 | 3.68.0, 2026-12-25 | 2026-12-25 |  |
| [OpenLineage/OpenLineage](https://github.com/OpenLineage/OpenLineage) | Apache-2.0 | 1.56.0, 2026-12-14 | 2026-12-25 |  |
| [open-telemetry/opentelemetry-specification](https://github.com/open-telemetry/opentelemetry-specification) | Apache-2.0 | v1.64.0, 2026-12-18 | 2026-12-22 |  |

### Evaluation

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [UKGovernmentBEIS/inspect_ai](https://github.com/UKGovernmentBEIS/inspect_ai) | MIT | 0.3.298, 2026-12-16 | 2026-12-25 |  |
| [SWE-bench/SWE-bench](https://github.com/SWE-bench/SWE-bench) | MIT | None | 2026-09-18 |  |
| [OWASP-Benchmark/BenchmarkJava](https://github.com/OWASP-Benchmark/BenchmarkJava) | GPL-2.0 | 1.2beta, 2016-10-01 | 2026-12-21 | Release tag is from 2016, repository is active |
| [ethz-spylab/agentdojo](https://github.com/ethz-spylab/agentdojo) | MIT | v0.1.35, 2025-10-27 | 2026-06-02 |  |

### Analysis

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [tree-sitter/tree-sitter](https://github.com/tree-sitter/tree-sitter) | MIT | v0.27.3, 2026-12-14 | 2026-12-26 |  |
| [llvm/llvm-project](https://github.com/llvm/llvm-project) | Not recognised | llvmorg-23.1.8, 2026-12-15 | 2026-12-26 |  |
| [microsoft/language-server-protocol](https://github.com/microsoft/language-server-protocol) | CC-BY-4.0 | None | 2026-12-16 |  |

### Context

| Project | Licence | Latest release | Last push | Note |
|---|---|---|---|---|
| [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | MIT | v5.4.0, 2026-12-12 | 2026-12-14 |  |
| [rtk-ai/rtk](https://github.com/rtk-ai/rtk) | Apache-2.0 | v1.4.0, 2026-12-16 | 2026-12-25 |  |
| [mksglu/context-mode](https://github.com/mksglu/context-mode) | Not recognised | v2.2.25, 2026-12-25 | 2026-12-26 |  |
