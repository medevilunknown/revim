# Research inventory — 2026-12-26

This is a bounded immediate-milestone review, not a claim that all projects in the founding brief have been audited. No benchmark or user study was performed. Source documentation establishes capabilities; it does not establish performance in Revim.

## Decisions supported by reviewed documentation

| Source / specific example | Finding and application | Reuse / license / limits |
| --- | --- | --- |
| [VS Code Custom Text Editor](https://code.visualstudio.com/api/extension-guides/custom-editors) | Retain text document as authority; edits use WorkspaceEdit and host save/undo | Public API integration, no vendor source copied; actual host behavior needs tests |
| [Webviews](https://code.visualstudio.com/api/extension-guides/webview) | Nonce CSP, local resources, validated messages and theme variables | No external content required; UI has its own accessibility responsibilities |
| [File icon themes](https://code.visualstudio.com/api/extension-guides/file-icon-theme) | Theme-selected file associations must not be overwritten | Supply native glyph and language fallback; existing themes can override |
| [React Flow subflows](https://reactflow.dev/learn/layouting/sub-flows) | Parent grouping is an established graph interaction | Keep current renderer for this increment; no dependency added; evaluate migration against actual scale |
| [Unreal Blueprint Graph Editor](https://dev.epicgames.com/documentation/unreal-engine/graph-editor-for-the-blueprints-visual-scripting-editor-in-unreal-engine) | Pin direction and graph navigation inform node grammar | Interaction study only; no Epic assets/code copied; Revim does not execute blueprints |
| [Blender Frame Node](https://docs.blender.org/manual/en/5.0/interface/controls/nodes/types/layout/frame.html) | Group logical sections to reduce visual load | Interaction reference only; groups are not proof of domain semantics |
| [21st toolbar example](https://dev.21st.dev/%40cnippet-dev/components/cnippet-toolbar) | Group related actions and keep keyboard reachability | No copied component; per-component license not verified, so no redistribution |
| [Design Spells / Flighty passport](https://designspells.com/spells/skeuomorphic-passport-with-flippable-pages-in-flighty) | Stateful navigation can communicate location | Do not copy skeuomorphic artwork or motion; restrained breadcrumbs suit engineering |
| [60fps / Health option selection](https://60fps.design/shots/health-sleep-feeling-rested-option-selection-interaction) | Selection should provide immediate feedback | Reference page reviewed; video timing not measured; no assets reused |
| [Prompt Motion / showreel](https://prompt-motion.com/templates/showreel) | Explicit direction matters for visual storytelling | Creator-owned prompts/videos; no copied sequence; launch film deferred |
| [MotionSites / Rime](https://motionsites.ai/design/parka-3d-dashboard) | Product presentation reference | 3D commerce treatment unsuitable for code graph; no paid template purchased or copied |
| [Trickle templates](https://trickle.so/templates) | Onboarding/template discovery is an expansion reference | Individual interactive examples require further inspection; no implementation decision claimed |

## Technical alternatives and evidence gaps

The existing TypeScript compiler API is retained for JS/TS syntax extraction. Replacing it with Tree-sitter or SCIP now would add migration work without proving better feature recognition. CLI and VS Code use the same analyzer module; moving its physical package is still pending. The core types and format package are host independent.

React Flow, Rete, Cytoscape and Sigma should be compared on nested selection, keyboard use and 1k/10k-node interaction using the same fixtures. ELK should be compared on stable incremental layout. SQLite is deferred until profiling shows a persistence/query need. No performance ranking or license compatibility conclusion has been fabricated.

## Licence and activity check, 2026-12-26

Read from the GitHub API. "Last push" shows activity, not quality. None of these is a dependency of Revim.

| Project | Licence reported | Last push |
| --- | --- | --- |
| xyflow (React Flow) | MIT | 2026-12-23 |
| Rete.js | MIT | 2026-12-12 |
| Cytoscape.js | MIT | 2026-12-09 |
| Sigma.js | MIT | 2026-12-23 |
| ELK.js | not recognised by GitHub; read the file before use | 2026-12-18 |
| dagre | MIT | 2026-12-11 |
| Excalidraw | MIT | 2026-12-25 |
| LikeC4 | MIT | 2026-12-26 |
| Structurizr for Java | Apache-2.0; archived | not applicable |
| Mermaid | MIT | 2026-12-26 |
| GitNexus | not recognised by GitHub | 2026-12-26 |
| Graphify | Apache-2.0 | 2026-12-23 |
| Tree-sitter | MIT | 2026-12-26 |
| SCIP | Apache-2.0 | 2026-12-26 |
| Language Server Protocol | CC-BY-4.0 | 2026-12-16 |
| Netron | MIT | 2026-12-25 |
| TensorBoard | Apache-2.0 | 2026-12-16 |
| ONNX | Apache-2.0 | 2026-12-26 |
| MLflow | Apache-2.0 | 2026-12-26 |
| DVC | Apache-2.0 | 2026-12-25 |
| JupyterLab | BSD-3-Clause | 2026-12-23 |
| ipywidgets | BSD-3-Clause | 2026-08-19 |
| OpenTelemetry specification | Apache-2.0 | 2026-12-22 |
| OpenLineage | Apache-2.0 | 2026-12-25 |
| dbt | Apache-2.0 | 2026-12-24 |
| Dagster | Apache-2.0 | 2026-12-23 |
| Model Context Protocol | not recognised by GitHub | 2026-12-26 |
| LangGraph | MIT | 2026-12-26 |
| PlatformIO Core | Apache-2.0 | 2026-12-24 |
| ROS 2 | none declared on the main repository | 2026-12-17 |
| n8n | fair-code, not open source | 2026-12-26 |
| Node-RED | Apache-2.0 | 2026-12-23 |

## Discovery backlog (unreviewed unless above)

| Domain | Candidates | Required next evidence before adoption |
| --- | --- | --- |
| Visual engine | Rete.js, Cytoscape.js, Sigma.js, ELK.js, Excalidraw, Unity Visual Scripting, Godot | Exact repository/version, license, maintenance, accessible interaction and measured scale |
| Architecture | GitNexus, Graphify, CodeGraph, CodeSee, Understand Anything, CodeRabbit, Structurizr, LikeC4, Mermaid | Disambiguate names; verify current source, overlap, format portability and evidence model |
| Context | Context Mode, RTK, Code Review Graph, repository indexes, persistent agent memory | Reproducible retrieval accuracy/freshness and token measurements, not claims of zero AI usage |
| Language analysis | Tree-sitter, SCIP, LSP | Resolution correctness across realistic languages and license review |
| ML | Netron, TensorBoard, PyTorch FX/Export, ONNX, TensorFlow, Keras, JAX, MLflow, DVC, W&B, Hugging Face | Safe static artifact extraction, model version semantics, licenses; never execute untrusted models |
| Notebook | Jupyter, JupyterLab, IPython, Colab, ipywidgets, kernel events | Cell IDs, stale state and execution order; host capabilities individually |
| Infra/runtime | Docker, Kubernetes, Terraform, OpenTelemetry, Sentry, service topology, CI/CD | Declared/deployed/observed distinction, redaction, scoped authorization |
| Data | OpenLineage, dbt, Airflow, Dagster, lineage platforms | Dataset identity, cross-system lineage and license review |
| Agents | MCP, LangGraph, LangChain, LlamaIndex, agent tracing and orchestration | Supported API schemas, untrusted input handling, observable actions versus claims |
| Devices | PlatformIO, Arduino, ESP-IDF, ROS 2, telemetry/simulation | Wiring/configuration/firmware/observations distinction; no simulator build |
| Automation | n8n, Node-RED, workflow graph formats | Import contracts, secret stripping and license compatibility |
| Host expansion | Browser, Python, notebooks, SSH, containers, GPU servers | Local operation, permission model and fallback export; do not presume parity |

Each adoption review must record capability, competitive overlap, reusable components, integration, exact license, maintenance date, measured performance, limitations and adoption/rejection rationale. Research candidates remain research candidates.
