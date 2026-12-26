# Product opportunity matrix

Status: discovery hypotheses, not validated requirements. This desk-planning matrix
has not been established by user interviews, task studies or competitor benchmarks.
Tool names identify comparison or integration candidates; they do not assert current
capabilities, licensing, maintenance status or supported integrations. See RESEARCH.md
for separately checked sources. Value and complexity are relative estimates (H/M/L).

The immediate priority is understanding a local software repository: a readable
feature overview, explicit uncertainty, source evidence and stable updates. Future
AI improvements do not remove the need for human ownership, verification and
cross-tool provenance; that is a hypothesis to test, not a token-saving claim.

| Perspective | Workflow / current tools | Pain / difficult information | Visual opportunity | Evidence sources / integration candidates | Limits / competitor comparison | Value / complexity / privacy |
|---|---|---|---|---|---|---|
| Nontechnical founders | Describe products to coding agents; preview apps | Cannot connect requested feature to actual implementation | Feature → source → verification trail | Requirements, changed files, tests; agent reports | Feature classification is uncertain; compare agent summaries and CodeSee | H / M / business plans and private code |
| Experienced developers | IDE, terminal, Git, debugger | Dependencies spread across modules | Focused subsystem and impact views | Imports, symbols, Git; LSP/SCIP | Static edges cannot establish runtime behavior; compare Understand and dependency graphs | H / M / proprietary source |
| Students | Read code, run exercises, ask tutors | Purpose and control flow are hard to connect | Progressive explanation levels | Source and explicit traces; course fixtures | Simplification can mislead; compare diagrams and debugger stepping | M / M / student submissions |
| Repository newcomers | Browse README, search symbols, ask maintainers | Missing architecture map | Guided feature tours and source jumps | Documentation, imports, annotations | Documentation may be stale; compare README/Mermaid and agent explanations | H / L / repository access boundaries |
| Open-source contributors | Issues, PRs, local tests | Hard to identify safe change boundary | Contribution-focused dependency neighborhood | Issue links, source, test results; GitHub candidate | No automatic claim of safe impact; compare code search and review graphs | H / M / contributor identity and private forks |
| Multi-repository engineers | Separate checkouts, package registries | Cross-service links disappear between repositories | Federated architecture with unavailable states | Repository documents, manifests, APIs | Identity and permission boundaries; compare service catalogs/Structurizr | H / H / private repository names and topology |
| Data scientists | Python, notebooks, datasets | Hidden execution state and data provenance | Cell and dataset dependencies | Notebook cells, explicit execution records; Jupyter | Static analysis cannot recover all kernel state; compare notebook dependency tools | H / H / datasets and outputs |
| ML engineers | Train, export, deploy models | Model structure and deployed artifact drift | Model → pipeline → artifact graph | ONNX, export graphs, checkpoints; Netron/MLflow candidates | Dynamic behavior and model size; compare Netron and TensorBoard | M / H / weights, data and experiments |
| AI researchers | Run experiments and compare results | Reproduction context is fragmented | Experiment lineage and evidence comparisons | Configs, metrics, revisions; MLflow/DVC candidates | No implied causal finding; compare experiment trackers | M / H / unpublished results and licensed data |
| Notebook users | Execute cells out of order | Actual state differs from visible order | Declared versus observed execution view | Cell IDs, execution counters, kernel events | Must never execute notebooks implicitly; compare JupyterLab tooling | H / H / secrets in cell outputs |
| Terminal-first developers | CLI, grep, Git, tmux | Graph tools require switching environments | CLI validation/export and local viewer | Same .revim document; terminal CLI | Limited terminal graphics; compare textual trees and Mermaid | M / M / shell paths and environment values |
| DevOps engineers | Deploy with CI, IaC and dashboards | Declared and deployed topology differ | Separate desired/deployed/observed layers | Terraform, Kubernetes, traces; OTel candidate | Permissions, drift and remote state; compare service topology tools | H / H / infrastructure and credentials |
| Security engineers | Review permissions and scanner reports | Findings lack architectural context | Trust boundaries and evidence-linked findings | Scanner outputs, configs, identities | Absence of findings is not security; compare scanner-native graphs | H / H / vulnerabilities and sensitive flows |
| Embedded engineers | Build firmware and inspect devices | Firmware-to-device connections are scattered | Firmware and device relationship map | PlatformIO/ESP-IDF configs, telemetry | Board-specific meaning and availability; compare native IDE tools | M / H / firmware and device identifiers |
| Robotics engineers | ROS tools, simulation, telemetry | Topic, control and physical relationships overlap | Typed topic/control/device layers | ROS 2 graph, configuration, recorded telemetry | Timing and physical state cannot be inferred; compare ROS visualization tools | M / H / location and sensor recordings |
| Game developers | Engine editor, scripts and assets | Gameplay spans graphs and code | Mechanic → native graph → service map | Engine metadata, scripts, scene references | Native editor APIs vary; compare Blueprint/Unity/Godot inspectors | M / H / unreleased assets and gameplay |
| Data engineers | SQL, orchestration, lineage tools | Transformation impact is dispersed | Dataset → transformation → consumer lineage | dbt manifests, OpenLineage, run metadata | Dynamic SQL and missing lineage; compare Dagster/Airflow/lineage tools | H / H / table names and sampled data |
| Automation developers | n8n/Node-RED flows and webhooks | Workflow dependencies stop at tool boundary | Link workflows to APIs and code | Workflow exports, API specs, event records | Credentials embedded in exports; compare native workflow canvases | M / H / webhook secrets and customer payloads |
| Engineering managers | Reviews, roadmap and incidents | Cannot distinguish progress from evidence | Requirement → implementation → verification overview | Existing tracker links, tests, deploy records | Must not infer individual productivity; compare dashboards and architecture docs | M / H / employee and delivery information |
| AI coding agents | Query source, tools and memory | Architectural identities and intent vary by tool | Validated structured context and proposals | Same semantic graph, source refs, evidence | Prompt injection and stale claims; compare repository indexers | M / M / code sent to optional providers |
| Comprehension researchers | Design tasks and assess participants | Evidence of visualization benefit is sparse | Reproducible comparison exports | Opt-in actions, task results and graph versions | Consent, confounders and licensing; compare text/source baselines | M / H / participant and research data |
| Legacy maintainers | Debug poorly documented code | Intent and dynamic dependencies are missing | Explicit unknowns and gradual annotations | Source, tests, historical docs | Unsupported languages and weak evidence; compare static analyzers | H / H / old secrets and private systems |
| Remote/restricted users | SSH, containers, offline hosts | UI and compute run in different environments | Host-independent documents and static fallback | Local analysis artifacts; remote host adapters | Browser/extension policies and filesystem access; compare existing remote IDE views | H / H / transfer across trust boundaries |
| Users with accessibility requirements | Keyboard, assistive tech, high contrast | Graphs depend on vision, pointer precision or motion | Ordered structure list, labels, keyboard traversal | Same semantic graph and descriptions | Screen-reader graph usability requires direct testing; compare accessible tree views | H / M / avoid collecting disability data |
| Additional: technical writers | Maintain diagrams and API docs | Diagrams drift from implementation | Evidence-linked publishable architecture views | Source revisions, annotations, docs | Export redaction and explanation quality; compare Mermaid/LikeC4 | M / M / publication may expose internal names |
| Additional: auditors and compliance reviewers | Gather controls and evidence | Claims are disconnected from revisions | Provenance and plane-specific review views | Approved evidence references and test records | Not compliance certification; compare existing evidence repositories | M / H / regulated evidence and access controls |
| Additional: support/incident responders | Triage reports and stack traces | Failures are hard to map to architecture | Revision-aware incident neighborhood | Stack traces, OTel and incident IDs | Suspected causes are not confirmed; compare Sentry/service maps | H / H / user data in logs |
| Additional: educators maintaining exercises | Author examples and evaluate learning | Visuals quickly become inconsistent with lessons | Versioned guided fixtures | Curated source and verified walkthroughs | Needs instructor testing; compare teaching diagrams and debuggers | M / M / student privacy and content licenses |

## Prioritization and validation

1. Local software exploration: high shared-core compatibility, immediate value
   hypothesis, moderate implementation complexity. Validate whether users locate
   features and explain an import-backed dependency more accurately than a file tree.
2. Contributor onboarding and accessible exploration: reuse the same graph and
   evidence. Test keyboard-only tasks and assistive technology before claiming access.
3. Agent explanation interoperability: reuse IDs and evidence. Evaluate clarity and
   incorrect-confidence rate; do not presume graphs improve agent reasoning.
4. Multi-repository, notebooks and ML: promising expansion candidates from the brief,
   **not user-validated investments**. Require evidence availability and a narrow
   integration prototype before scheduling implementation.
5. Other domains: research only until a shared-core mapping and unmet user need are
   demonstrated. Prefer importing mature tool artifacts to rebuilding their tools.

For comprehension studies, compare source alone, ordinary text explanation,
conventional dependency diagram, Revim graph, and graph plus text. Measure correct
answers, task duration, reported effort and confidence calibration. Include novices,
experienced developers and accessibility participants with informed consent. Tasks:
identify a feature, explain a dependency, find a change, predict potential impact,
and distinguish implemented from verified. No study or benchmark has yet been run.

Revisit this matrix after each milestone: overlooked users, incorrect assumptions,
unsupported workflows, available integrations, unnecessary features and evidence for
the next investment. Discovery never automatically expands implementation scope.

## Discovery review, 2026-12-26

Written after the feature-first milestone. These are observations from building Revim and pointing it at its own repository, not user research.

**What we learned**

- Folder grouping alone gave a poor map of this repository. It became clear only after a person named nine systems and wrote one sentence for each. Helping people name parts may matter more than better detection.
- Comments at the top of a file and package descriptions were the best source of purpose. Projects without them will get weaker maps.
- Planned work next to built work is useful, but it was easy to miscount. An early version said planned parts "depend on" real ones.

**Wrong assumptions**

- "Zoom to fit" was assumed to be a good first view. With 13 parts the text was too small to read, so cards now change with zoom.
- Showing every connection was assumed to help. External packages added most of the clutter, so those wires are now faint.

**Overlooked users**: reviewers of AI-written pull requests. They need "what did this change do to the architecture", which visual history nearly answers but cannot yet show for a branch.

**Best next investment**: compare two Git revisions on the map. It reuses the comparison that already exists and serves reviewers.

**Stop or defer**: more node types, more domains and launch films, until someone outside the project has used the current version on their own code.
