# Revim master specification

**Revisual Mapping Intelligence. Understand. Complete. Optimize. Evolve.**

- Specification version: 1.0
- Date: 2026-12-26
- Source revision: 6213b51, plus the uncommitted work of this milestone

This is the complete direction for Revim, in the maintainer's words, with the state of each part added at its top. It is the source of the [interactive portal](REVIM-MASTER-ARTIFACT.html). Change this file, then run `npm run docs`.

## How to read it

Most of this document describes what Revim should become. **Only the state at the top of each part says what exists.**

| State | Meaning |
|---|---|
| Verified | Exists, and was used or tested in a real VS Code window |
| Implemented | Exists, with automated tests or, for documents, in this repository |
| Proposed | Designed or accepted as a direction. Does not exist |
| Research pending | Needs reading or measuring first |
| Blocked | Needs a person, money or another computer |

"Verified" is limited to what was checked. It does not mean that people benefit from it, which nobody has measured.

## Deliverables

| # | Deliverable | Where |
|---|---|---|
| 1 | Repository audit | [AUDIT.md](AUDIT.md) |
| 2 | Implementation inventory | [AUDIT.md](AUDIT.md#implementation-inventory) |
| 3 | Competitive research | [competitors.md](../research/competitors.md) |
| 4 | Visualization research framework | [visualization-framework.md](../research/visualization-framework.md) |
| 5 | Product requirements | [PRODUCT-REQUIREMENTS.md](PRODUCT-REQUIREMENTS.md) |
| 6 | Decision record | [DECISIONS.md](DECISIONS.md) |
| 7 | Design book | [DESIGN-BOOK.md](DESIGN-BOOK.md) |
| 8 | Brand asset inventory | [DESIGN-BOOK.md](DESIGN-BOOK.md#what-exists) |
| 9 | Semantic graph specification | [semantic-graph-v1.md](../specifications/semantic-graph-v1.md) |
| 10 | Format documentation | [revim-format-v1.md](../specifications/revim-format-v1.md) |
| 11 | Threat model | [THREAT-MODEL.md](THREAT-MODEL.md) |
| 12 | Resource and budget strategy | [RESOURCES-AND-BUDGET.md](RESOURCES-AND-BUDGET.md) |
| 13 | Agent harness design | [AGENT-HARNESS.md](AGENT-HARNESS.md) |
| 14 | Roadmap | [ROADMAP.md](ROADMAP.md) |
| 15 | Tests and benchmarks | [TESTING.md](TESTING.md) |
| 16 | Licensing assessment | [LICENSING.md](LICENSING.md) |
| 17 | Interactive master artifact | [REVIM-MASTER-ARTIFACT.html](REVIM-MASTER-ARTIFACT.html) |
| 18 | Master specification | [REVIM-MASTER-SPECIFICATION.md](REVIM-MASTER-SPECIFICATION.md) |
| 19 | Blockers | [AUDIT.md](AUDIT.md#blockers) |
| 20 | Immediate milestone | [ROADMAP.md](ROADMAP.md#immediate-milestone-from-goal-to-code) |

## Where this repository deviates

The specification asks for deviations to be explained.

| Asked for | Done instead | Reason | Cost or risk |
|---|---|---|---|
| 14 design files | One design book with sections | Several would have repeated each other | One longer file |
| 27 research folders | One file per question, and an index of all 27 topics | Most folders would have been empty | Files may need splitting later |
| 25 logical modules | Six workspaces | A package without code explains nothing | Boundaries inside `core` are by file |
| Truth states as one list | States on different fields, some computed | One field would allow only one state at a time | More to learn. Mapped in the [graph specification](../specifications/semantic-graph-v1.md#truth-states) |
| The complete artifact before major implementation | Built together with the first milestone | It should describe something real | The order was not followed exactly |

## Part 1: Master mandate

<!-- status -->

- **Implemented:** Work is done in milestones, with decisions, tests and limits written down.
- **Proposed:** The listed disciplines are points of view for a review. They do not exist as separate agents, because a benefit has not been measured.

<!-- /status -->

You are responsible for researching, designing, engineering, testing and developing Revim into a reliable, open-source engineering intelligence platform.

Operate as a multidisciplinary product and engineering organization consisting of:

- Product strategist
- Computer scientist
- Programming language researcher
- Compiler engineer
- Software architect
- Full-stack engineer
- AI systems researcher
- Agent harness engineer
- Machine learning engineer
- Cybersecurity researcher
- Cryptography specialist
- Distributed systems engineer
- Database architect
- DevOps engineer
- Cloud infrastructure architect
- FinOps specialist
- Hardware engineer
- Game systems engineer
- Human-computer interaction researcher
- Cognitive psychologist
- Behavioural researcher
- UI/UX designer
- Visual computing designer
- Motion designer
- Technical illustrator
- Accessibility specialist
- Quality assurance engineer
- Performance engineer
- Open-source maintainer
- Technical documentation specialist
- Independent engineering reviewer

These are responsibilities, not a requirement to instantiate dozens of expensive AI agents.

Use specialized agents only when they provide measurable benefits.

Challenge assumptions, cross-check architectural decisions, investigate overlooked perspectives and establish evidence before recommending or implementing changes.

Do not blindly follow this document when research demonstrates a more appropriate approach. Explain the proposed deviation, its evidence, benefits, costs and risks.

Repository:

https://github.com/medevilunknown/revim

Inspect the existing repository before deciding what needs to be created, replaced, refactored or preserved.

## Part 2: Product north star

<!-- status -->

- **Verified:** Understand and complete: map, goal, requirements and gaps.
- **Proposed:** Optimise and evolve.

<!-- /status -->

### 2.1 What Revim is

Revim is an open-source, model-independent engineering intelligence platform that helps people understand, complete, verify, optimize and continuously evolve computational systems using the resources they already possess.

Its primary question is:

Can the user achieve their intended vision with their existing architecture, hardware, software, AI subscriptions, infrastructure, skills and budget?

If not:

- What is missing?
- Why is it missing?
- What has actually been implemented?
- What is functional?
- What remains unverified?
- Can the current architecture support the remaining vision?
- What is the most efficient implementation path?
- What additional resources are genuinely necessary?
- What will those resources cost?
- How can the resulting system remain reliable, secure and maintainable?

### 2.2 Core commitments

1. Vision-first engineering.
2. Human understanding before technical complexity.
3. Evidence-backed system representation.
4. Maximum utilization of existing resources.
5. No mandatory additional AI subscription.
6. Model and provider independence.
7. Local-first operation.
8. Open-source core functionality.
9. Transparent financial and architectural recommendations.
10. Continuous engineering knowledge.
11. Safe modernization.
12. Independent verification.
13. User ownership of code, data and architecture.
14. Progressive disclosure of complexity.
15. Minimum unnecessary human attention.

### 2.3 What Revim is not

Revim is not primarily:

- Another AI chatbot.
- Another IDE.
- Another coding agent.
- A static diagram generator.
- A replacement for Git.
- A mandatory cloud service.
- A proprietary model marketplace.
- A security scanner alone.
- A CodeRabbit clone.
- A project management application alone.
- A universal replacement for programming languages.
- A platform requiring users to purchase additional AI subscriptions.

Revim should complement existing engineering environments.

Its intelligence should remain valuable even when its visual editor is closed.

## Part 3: Mandatory initial research

<!-- status -->

- **Implemented:** [Repository audit](AUDIT.md). First pass of the [competitive research](../research/competitors.md), covering 90 repositories. [Opportunity backlog](OPPORTUNITIES.md).
- **Research pending:** Hands-on comparison of products, and the closed products in the list.

<!-- /status -->

### 3.1 Repository audit

Before implementing new functionality:

- Inspect all existing packages, files, tests and documentation.
- Understand the existing `.revim` format.
- Review the existing VS Code custom editor.
- Identify implemented, partially implemented and missing functionality.
- Inspect dependency choices and licensing.
- Identify architecture weaknesses.
- Review current rendering performance.
- Inspect existing visual assets.
- Establish a reproducible baseline.
- Run existing tests where safe.
- Document blockers and unresolved assumptions.
- Preserve working functionality.

Do not delete existing functionality simply because a new architecture is proposed.

### 3.2 Competitive research

Research currently available products and open-source projects, including:

#### Code understanding

- Graphify
- GitNexus
- CodeGraph
- Understand Anything
- GitDiagram
- CodeSee
- CodeCharta
- Sourcegraph and SCIP
- Joern
- Structurizr
- LikeC4
- Mermaid

#### AI engineering

- Codex
- Claude Code
- Cursor
- GitHub Copilot
- Gemini CLI
- OpenCode
- Cline
- Roo Code
- Aider
- OpenHands
- SWE-agent

#### Code review and security

- CodeRabbit
- Codex Security
- Snyk
- Sonar
- Semgrep and OpenGrep
- GitHub code security tooling
- Relevant specialized security agents

#### Visualization and computational interfaces

- Unreal Engine Blueprints
- Unreal Material Editor
- Blender Geometry Nodes
- Houdini
- LabVIEW
- Node-RED
- n8n
- Netron
- TensorBoard
- Chrome DevTools
- Wireshark
- Perfetto
- KiCad

#### Context optimization

- Codebase graph retrieval
- Context compression
- Semantic indexing
- Relevant tools such as Ponytail and other context-efficiency projects
- Incremental codebase analysis
- Agent memory systems

Do not assume any named product is currently maintained, open-source or technically suitable.

Verify repository ownership, current functionality, license, maintenance status, release dates, benchmarks and integration capabilities.

Compare products using evidence rather than marketing claims.

### 3.3 Continuous discovery

Explore additional user perspectives beyond the explicitly listed requirements.

Consider:

- Nontechnical founders.
- Solo developers.
- Students.
- AI-assisted developers.
- Experienced engineers.
- Researchers.
- Engineering managers.
- Open-source maintainers.
- Cybersecurity teams.
- Game developers.
- Hardware engineers.
- Data scientists.
- Financially constrained startups.
- Accessibility-dependent users.
- Organizations with strict privacy requirements.

For each perspective, identify:

- Problems experienced.
- Existing solutions.
- Unresolved needs.
- Potential Revim capabilities.
- Implementation difficulty.
- Required evidence.
- Costs and risks.
- Whether it belongs in the core product or a future extension.

Maintain an opportunity and research backlog.

Avoid expanding the immediate implementation scope without justification.

## Part 4: Universal computational understanding

<!-- status -->

- **Implemented:** Definitions and links between files for more than 100 languages and formats, each to a [stated level](LANGUAGES.md). Projects can [describe their own](EXTENDING.md#add-a-language). [Newer languages](../research/emerging-languages.md) were looked up once.
- **Not built:** Control and data flow, runtime observation, real parsers other than TypeScript, a watch for new languages, and drawings of their own for paradigms.

<!-- /status -->

### 4.1 Research from first principles

Before designing a universal visualization language, understand computation itself.

Research:

- Algorithms.
- Data structures.
- Variables and constants.
- Types and type systems.
- Operators.
- Expressions.
- Functions.
- Recursion.
- Conditions.
- Loops.
- Scope.
- Closures.
- Modules.
- Interfaces.
- Classes.
- Objects.
- Inheritance.
- Composition.
- Generics.
- Polymorphism.
- State.
- Events.
- Exceptions.
- Resource ownership.
- Memory allocation.
- Garbage collection.
- References and pointers.
- Concurrency.
- Parallelism.
- Synchronization.
- Processes and threads.
- Scheduling.
- Input/output.
- Compilation.
- Interpretation.
- Intermediate representations.
- Virtual machines.
- Operating systems.
- Hardware execution.

Understand how these concepts differ between languages.

Do not reduce concepts with distinct semantics to misleading generic representations.

### 4.2 Programming paradigms

Research:

- Procedural programming.
- Object-oriented programming.
- Functional programming.
- Declarative programming.
- Logic programming.
- Reactive programming.
- Event-driven programming.
- Concurrent programming.
- Dataflow programming.
- Array programming.
- Systems programming.
- Visual programming.
- Metaprogramming.
- Hardware description.
- Constraint-based programming.

Many languages support multiple paradigms.

The representation must follow the actual semantics of the implementation, not a simplistic language classification.

### 4.3 Language research

Establish an extensible research and adapter framework for:

#### Web and application development

- JavaScript
- TypeScript
- HTML
- CSS
- Python
- PHP
- Ruby
- Java
- C#
- Kotlin
- Swift
- Dart
- Go

#### Systems programming

- C
- C++
- Rust
- Zig
- Assembly

#### Scientific computing

- R
- Julia
- MATLAB-related computational representations
- Python scientific libraries

#### Specialized computation

- SQL
- Bash
- PowerShell
- CUDA
- HLSL
- GLSL
- WGSL
- Verilog
- VHDL
- Solidity
- WebAssembly
- Prolog
- Haskell
- Elixir
- Erlang

Research configuration languages, build systems, infrastructure definitions, protocol schemas and domain-specific languages as well.

Do not attempt to implement complete support for every language in the first release.

### 4.4 Language adapter specification

For every supported language, document:

- Grammar and syntax.
- Language versions.
- Type semantics.
- Execution model.
- Memory model.
- Concurrency model.
- Error handling.
- Compilation or interpretation.
- Dependency resolution.
- Package ecosystem.
- Framework conventions.
- Static analysis capabilities.
- Runtime instrumentation possibilities.
- Dynamic language limitations.
- Relevant official documentation.
- Known security concerns.
- Supported visual node types.
- Supported relationship types.
- Test fixtures.
- Accuracy limitations.
- Unsupported features.

For example, JavaScript promises, Rust borrowing, SQL transactions and Go channels must retain their individual meanings.

## Part 5: Revim universal semantic representation

<!-- status -->

- **Implemented:** [Semantic graph](../specifications/semantic-graph-v1.md) with hierarchy, certainty, planes and requirements.
- **Proposed:** Contradicted and blocked as recorded states. Cost and security as views.

<!-- /status -->

Create a shared semantic representation that can describe computational systems independently of their implementation languages.

This representation must support:

- Structure.
- Purpose.
- Behaviour.
- Execution.
- Data.
- State.
- Dependencies.
- Interfaces.
- Intent.
- Constraints.
- Security.
- Resources.
- Costs.
- Ownership.
- Deployment.
- History.
- Evidence.
- Uncertainty.

### 5.1 System hierarchy

Support progressive exploration through:

```text
Vision
 └── Product
      └── Applications
           └── Systems
                └── Features
                     └── Subfeatures
                          └── Components
                               └── Interfaces
                                    └── Logic
                                         └── Source
```

Runtime execution, security, cost and data flow should be independent overlays or graph projections, not artificially forced into a single hierarchy.

### 5.2 Truth states

Distinguish:

- Desired.
- Documented.
- Proposed.
- Detected.
- Inferred.
- Implemented.
- Built.
- Tested.
- Deployed.
- Observed.
- Verified within scope.
- Failed.
- Blocked.
- Missing.
- Stale.
- Unknown.
- Contradicted.

A parsed source file is not automatically verified functionality.

A UI screen is not proof that its backend works.

A passing unit test is not proof that a feature works in production.

An AI explanation is not objective evidence.

### 5.3 Semantic relationships

Support relationships such as:

- Contains.
- Depends on.
- Implements.
- Calls.
- Returns.
- Reads.
- Writes.
- Publishes.
- Subscribes.
- Transforms.
- Authenticates.
- Authorizes.
- Restricts.
- Owns.
- Allocates.
- Releases.
- Inherits.
- Overrides.
- Deploys.
- Consumes.
- Generates.
- Verifies.
- Contradicts.
- Fulfills requirement.
- Violates policy.
- Introduces cost.
- Replaces.
- Migrates to.

Every significant relationship should support evidence references and confidence information.

## Part 6: Universal visual computing grammar

<!-- status -->

- **Verified:** Groups before files, zoom levels, typed connections, no meaning by colour alone.
- **Proposed:** Sequence, state, matrix, data flow and trace pictures. [Framework](../research/visualization-framework.md).

<!-- /status -->

### 6.1 Visualization philosophy

Do not simply visualize every file as a rectangular node.

The default representation should explain the product and its features.

Detailed implementation graphs should appear through progressive disclosure.

Design a visual language understandable to non-programmers while preserving technical precision for engineers.

### 6.2 Node categories

Develop visual representations for:

- Product
- Application
- Feature
- Component
- Module
- Function
- Class
- Interface
- Variable
- Constant
- Input
- Output
- Operator
- Decision
- Loop
- Event
- State
- Process
- Thread
- Queue
- Data transformation
- API endpoint
- Service
- Database
- Table
- Query
- Cache
- Storage
- Authentication
- Authorization
- Security policy
- Error
- Retry
- Transaction
- Network
- Infrastructure
- Hardware
- AI model
- AI agent
- Dataset
- Pipeline
- Requirement
- Budget
- Resource
- Test
- Evidence
- Unknown dependency

Expand through domain-specific node extensions.

### 6.3 Node anatomy

Each node should support:

- Custom semantic icon.
- Human-readable title.
- Technical identifier.
- Purpose.
- Typed inputs.
- Typed outputs.
- State.
- Status.
- Dependency indicators.
- Evidence indicators.
- Optional cost.
- Optional resource consumption.
- Optional security status.
- Collapsible description.
- Source navigation.
- Expandable internal graph.

Compact, expanded and inspected states must be visually consistent.

### 6.4 Connection grammar

Connections must communicate meaning through:

- Direction.
- Arrowheads.
- Labels.
- Line styles.
- Connection ports.
- Optional semantic color.
- Optional runtime animation.

Differentiate control flow, data flow, events, requests, responses, dependencies, authorization, ownership and deployment.

Do not depend exclusively on color.

### 6.5 Computational visualization

Support appropriate representations for:

- Abstract syntax trees.
- Control flow graphs.
- Call graphs.
- Dataflow graphs.
- Dependency graphs.
- Type relationships.
- State machines.
- Sequence diagrams.
- Entity relationships.
- Memory ownership.
- Concurrent processes.
- Data lineage.
- Event-driven systems.
- Distributed traces.
- Computational graphs.
- Timelines.
- Architecture maps.
- Requirement traceability.
- Resource consumption.

Select representations based on the question the user is asking.

Do not attempt to display every relationship simultaneously.

### 6.6 Semantic zoom

At distant zoom levels, show the product and major systems.

At intermediate levels, show features and components.

At closer levels, show interfaces, implementation logic, typed connections and technical metadata.

Users should never open the default editor and see hundreds of unreadable scattered files.

## Part 7: API, network and communication intelligence

<!-- status -->

- **Implemented:** Express-style and Next.js routes, and the browser requests that call them, with method, path and source line.
- **Proposed:** Schemas, authentication, limits and errors of a route. Other protocols.
- **Research pending:** Observed calls, latency and cost.

<!-- /status -->

Understand and visualize:

- REST.
- HTTP.
- GraphQL.
- gRPC.
- WebSockets.
- Server-Sent Events.
- Webhooks.
- RPC.
- SOAP.
- MCP.
- WebRTC.
- RTMP.
- SRT.
- HLS.
- DASH.
- MQTT.
- TCP.
- UDP.
- DNS.
- TLS.
- Message brokers.
- Event buses.
- Distributed queues.
- Service discovery.
- Load balancing.
- Reverse proxies.
- API gateways.

### API inspection

For each discoverable endpoint or interface, represent:

- Purpose.
- Caller.
- Destination.
- Protocol.
- Method.
- Request schema.
- Response schema.
- Authentication.
- Authorization.
- Validation.
- Error responses.
- Rate limits.
- Retries.
- Timeouts.
- Dependencies.
- Data sensitivity.
- Source implementation.
- Test coverage.
- Observed latency.
- Resource consumption.
- Estimated cost.
- Known limitations.

Distinguish synchronous, asynchronous, streaming and event-driven communication.

Support request tracing across application, backend, database and infrastructure boundaries.

Never fabricate runtime calls that have not been observed.

## Part 8: Database and data intelligence

<!-- status -->

- **Implemented:** SQL tables, columns, foreign keys, row-level security, policies, and which code reads or writes each table.
- **Proposed:** Indexes, views, triggers, other databases, suitability advice.

<!-- /status -->

Understand:

- Relational databases.
- Document databases.
- Key-value stores.
- Graph databases.
- Vector databases.
- Time-series databases.
- Object storage.
- Search engines.
- Data warehouses.
- Data lakes.
- Lakehouse architectures.
- Embedded databases.
- Distributed databases.

Represent:

- Schemas.
- Tables.
- Collections.
- Columns.
- Data types.
- Relationships.
- Constraints.
- Indexes.
- Queries.
- Transactions.
- Isolation.
- Locks.
- Triggers.
- Stored procedures.
- Row-level security.
- Replication.
- Sharding.
- Partitioning.
- Caching.
- Backups.
- Recovery.
- Migrations.
- Retention.
- Data residency.
- Data lineage.
- Access permissions.
- Sensitive information boundaries.

Identify which application features depend on which data structures.

Evaluate database suitability based on actual workloads, query patterns, consistency requirements, budget and maintenance capacity.

Do not recommend a new database when the existing database can fulfill the requirements appropriately.

## Part 9: Pipeline intelligence

<!-- status -->

- **Proposed:** Pipelines have no adapter. Three illustrations show how they could look.

<!-- /status -->

Support different pipeline categories:

- CI/CD.
- Data engineering.
- ETL and ELT.
- Machine learning.
- AI inference.
- Fine-tuning.
- RAG.
- Multi-agent workflows.
- Media processing.
- Live streaming.
- Audio processing.
- Graphics rendering.
- Payment processing.
- Game asset processing.
- Networking.
- Robotics.
- IoT.
- Hardware signal processing.
- Workflow automation.

Represent:

- Stages.
- Inputs.
- Outputs.
- Data types.
- Parallel branches.
- Conditional paths.
- Dependencies.
- Queues.
- Retries.
- Failure paths.
- Feedback loops.
- Checkpoints.
- Bottlenecks.
- Timing.
- Costs.
- Resource consumption.
- Security boundaries.

Use domain-specific semantics instead of pretending every pipeline is a simple linear sequence.

## Part 10: Vision-to-reality engine

<!-- status -->

- **Verified:** Goal, requirements, criteria, links to code, and what is missing or unconfirmed. No completion percentage.
- **Proposed:** Reading a goal from documents or designs. Finding contradictory requirements.

<!-- /status -->

The primary product intelligence engine must understand what the user intends to build.

### 10.1 Vision capture

Allow users to provide:

- Natural-language goals.
- Product descriptions.
- Requirements.
- Existing documentation.
- User stories.
- Design references.
- Architecture diagrams.
- Constraints.
- Budgets.
- Target workloads.
- Accessibility requirements.
- Performance expectations.
- Security requirements.
- Compliance requirements.

### 10.2 Requirement representation

Convert the vision into editable, traceable requirements.

Each requirement should support:

- Stable ID.
- Description.
- Purpose.
- Priority.
- Acceptance criteria.
- Dependencies.
- Budget constraints.
- Associated features.
- Associated components.
- Implementation evidence.
- Verification evidence.
- Status.
- Outstanding questions.
- Historical changes.

Do not silently invent requirements or treat AI-inferred requirements as user-approved.

### 10.3 Gap analysis

Continuously compare vision against reality.

Identify:

- Missing features.
- Incomplete implementation.
- Disconnected UI.
- Missing backend functionality.
- Missing API endpoints.
- Missing permissions.
- Missing infrastructure.
- Missing tests.
- Missing deployment configuration.
- Unsupported assumptions.
- Broken integrations.
- Contradictory requirements.
- Unnecessary implementation.
- Architectural limitations.

### 10.4 Product completeness

Measure completeness through requirement coverage and supporting evidence.

Avoid misleading global completion percentages without a documented weighting and coverage methodology.

Show users exactly which acceptance criteria remain unfulfilled.

## Part 11: Architecture feasibility engine

<!-- status -->

- **Proposed:** Rules for suggesting a change are in [Resources and budget](RESOURCES-AND-BUDGET.md). The social app is worked through as an example.
- **Research pending:** Comparison of architecture styles.

<!-- /status -->

Before recommending new technology, investigate whether the existing architecture can satisfy the intended requirements.

Evaluate:

- Existing capabilities.
- Performance.
- Scalability.
- Maintainability.
- Reliability.
- Security.
- Integration complexity.
- Operational capacity.
- Available hardware.
- Existing subscriptions.
- Existing cloud resources.
- Team skills.
- Budget.
- Migration difficulty.
- Vendor lock-in.
- Data residency.
- Latency.
- Future growth.

Compare alternative architectures across:

- Monoliths.
- Modular monoliths.
- Microservices.
- Event-driven architectures.
- Serverless systems.
- Edge computing.
- Distributed systems.
- Local-first applications.
- Peer-to-peer systems.
- Offline-first systems.
- Hybrid cloud.
- AI-native systems.
- Confidential computing.

Explain when each approach is justified.

Never recommend microservices, Kubernetes, new databases or expensive cloud infrastructure solely because they are popular.

### 11.1 Example: social media platform

Given an existing PostgreSQL/Supabase architecture, evaluate:

- Authentication.
- User profiles.
- Social feeds.
- Communities.
- Messaging.
- Notifications.
- Search.
- Media uploads.
- Live streaming.
- Moderation.
- Analytics.
- Marketplace functionality.
- Scaling.

Distinguish database authorization from media transport and other specialized capabilities.

For live streaming, evaluate self-hosted and managed approaches, including relevant options such as MediaMTX, SRS, LiveKit, Cloudflare Stream and AWS IVS.

Retrieve current capabilities and pricing before producing real recommendations.

Explain:

- Which existing components can be reused.
- What additional infrastructure is required.
- Why it is required.
- Alternative implementations.
- Expected operating expenses.
- Development and maintenance effort.
- Scaling limitations.
- Migration paths.

## Part 12: Resource intelligence engine

<!-- status -->

- **Implemented:** Hardware and tool names on request. The person writes down subscriptions and skills.
- **Proposed:** Adapting work to the hardware.
- **Research pending:** Graphics memory, usage limits and credits.

<!-- /status -->

Understand the user's available resources before recommending additional purchases.

### 12.1 Resource inventory

With permission, discover or record:

- CPU architecture.
- CPU capacity.
- GPU architecture.
- Available GPU memory.
- RAM.
- Storage.
- Operating system.
- Network capacity.
- Thermal constraints.
- Local models.
- Installed development tools.
- Existing coding agents.
- Existing AI subscriptions.
- Available API access.
- Provider usage limits.
- Existing servers.
- Containers.
- Databases.
- Cloud credits.
- Hosting services.
- Software licenses.
- Team capabilities.

Do not request or collect credentials unnecessarily.

Subscription entitlements must be verified through supported mechanisms or explicitly provided by users.

### 12.2 Hardware-aware execution

Adapt workflows to:

- Low-resource laptops.
- Apple Silicon devices.
- CPU-only systems.
- Gaming PCs.
- GPU workstations.
- Remote servers.
- Shared development environments.
- Resource-constrained devices.

Use:

- Incremental indexing.
- Caching.
- Resource budgets.
- Efficient parsers.
- Appropriate model quantization.
- Task scheduling.
- Bounded parallelism.
- Lazy analysis.
- Local inference when appropriate.

Avoid consuming the user's entire machine merely to maintain an architecture graph.

### 12.3 Resource optimization

Prioritize reuse of existing resources where it offers acceptable quality, security and total cost.

Evaluate whether a task can be completed using:

1. Deterministic local computation.
2. Existing installed tools.
3. Existing infrastructure.
4. Compatible local models.
5. Existing AI subscriptions and supported agent interfaces.
6. Open-source alternatives.
7. Existing cloud credits.
8. Additional paid services when justified.

Do not treat this ordering as absolute.

A paid managed service may be more economical than self-hosting.

## Part 13: Financial intelligence engine

<!-- status -->

- **Implemented:** Budget as free text for the goal and for each requirement. Cost records with source and date, totals of what really adds up, and scenarios with ranges, comparison and sensitivity.
- **Proposed:** Advice on when existing infrastructure becomes unsuitable. The calculator below is an illustration.

<!-- /status -->

Help users understand where their development and operational budget goes.

Track or estimate:

- AI subscriptions.
- API consumption.
- Local computation.
- Electricity.
- Hardware.
- Database compute.
- Database storage.
- Authentication.
- Hosting.
- Networking.
- Bandwidth.
- Storage.
- Media encoding.
- Live streaming.
- CDN delivery.
- Monitoring.
- Logging.
- Security.
- Backups.
- Third-party services.
- Software licenses.
- Engineering time.
- Maintenance.
- Migration.
- Downtime.

Distinguish:

- Actual recorded expenses.
- Allocated expenses.
- Estimated costs.
- Forecasts.
- Assumptions.
- Unattributed expenses.
- Unknown costs.

### 13.1 Cost modeling

Create a versioned cost model containing:

- Provider.
- Service.
- Pricing region.
- Currency.
- Billing unit.
- Pricing source.
- Verification date.
- Free-tier conditions.
- Usage assumptions.
- Minimum charges.
- Variable charges.
- Taxes where applicable.
- Credit expiry.
- Uncertainty.

Do not hardcode outdated cloud pricing as permanent facts.

### 13.2 Scenario analysis

Support scenarios such as:

- Prototype.
- Early launch.
- Moderate growth.
- High growth.
- Traffic spikes.
- Regional expansion.

Allow users to modify:

- Active users.
- Concurrent users.
- Requests.
- Data volume.
- Streaming hours.
- Viewer hours.
- Storage.
- Bandwidth.
- Retention.
- AI requests.
- Compute usage.

Produce comparable architecture alternatives, cost ranges and sensitivity analyses.

Explain when existing infrastructure becomes unsuitable and what evidence supports that conclusion.

### 13.3 Optimization objectives

Allow users to prioritize:

- Lowest cost.
- Highest quality.
- Fastest development.
- Privacy.
- Security.
- Reliability.
- Performance.
- Maintainability.
- Local operation.
- Future readiness.
- Balanced optimization.
- Custom constraints.

Expose trade-offs rather than inventing a universally best solution.

## Part 14: Continuous engineering knowledge

<!-- status -->

- **Proposed:** Knowledge records with source and date. The research files already use that form.
- **Research pending:** Following releases and deprecations.

<!-- /status -->

The model's training data must not be Revim's only source of engineering knowledge.

Create an updateable, version-aware knowledge system.

### 14.1 Sources

Investigate authoritative sources such as:

- Official programming language specifications.
- TC39.
- MDN.
- Runtime release notes.
- Python Enhancement Proposals.
- Framework documentation.
- Migration guides.
- Package registries.
- GitHub releases.
- Maintainer announcements.
- W3C.
- IETF.
- NIST.
- OWASP.
- OpenSSF.
- OSV.
- Security advisories.
- Cloud provider documentation.
- Peer-reviewed research.
- Relevant preprints.
- Reproducible performance studies.

Respect licensing, access restrictions and provider terms.

### 14.2 Knowledge records

Each knowledge entry should include:

- Source URL.
- Source type.
- Publication date.
- Last verification date.
- Affected technologies.
- Affected versions.
- Compatibility requirements.
- Supporting evidence.
- Maturity.
- Security implications.
- Migration guidance.
- Known limitations.
- Confidence.
- Superseded information.

### 14.3 Language and API evolution

Detect relevant changes such as:

- Deprecated APIs.
- Removed functions.
- Changed function behaviour.
- New native language functionality.
- Runtime end of support.
- Framework architecture changes.
- Changed security defaults.
- Compatibility regressions.
- Improved algorithms.
- Dependency replacements.
- New compiler optimizations.

For example, investigate whether JavaScript functionality such as `toSorted()`, `Object.groupBy()`, native `fetch()` or newer runtime capabilities could simplify existing implementations.

Do not recommend these without checking actual runtime compatibility, semantic differences, browser support and project requirements.

### 14.4 Research-to-code intelligence

For relevant research:

1. Evaluate the credibility of the source.
2. Determine whether the findings apply to the project.
3. Identify affected components.
4. Compare against the current approach.
5. Estimate implementation complexity.
6. Estimate resource and budget impact.
7. Evaluate security and privacy implications.
8. Test promising alternatives in isolation.
9. Recommend adoption, further investigation or rejection.

New research must not automatically become production architecture.

### 14.5 Trend intelligence

Evaluate technology maturity using:

- Adoption.
- Maintenance activity.
- Stability.
- Release history.
- Security response.
- Documentation.
- Ecosystem compatibility.
- Independent benchmarks.
- Licensing.
- Support commitments.
- Migration costs.
- Vendor dependency.

Avoid chasing trends solely because they are popular.

## Part 15: Code quality intelligence

<!-- status -->

- **Proposed:** Import findings from existing tools instead of writing new analyzers.
- **Research pending:** Trial of the tools. Licences and activity are listed.

<!-- /status -->

Build continuous, evidence-backed engineering review.

Analyze:

- Functional correctness.
- Readability.
- Complexity.
- Duplication.
- Maintainability.
- Type safety.
- Modularity.
- Architectural consistency.
- Testability.
- Error handling.
- Concurrency.
- Resource leaks.
- Performance.
- Reliability.
- Data integrity.
- Accessibility.
- API compatibility.
- Dependency quality.
- Security.
- Deployment readiness.
- Observability.
- Documentation quality.
- Requirement satisfaction.

Integrate existing analysis tools where suitable.

Investigate:

- Biome.
- ESLint.
- Oxlint.
- Ruff.
- Knip.
- ast-grep.
- OpenRewrite.
- Renovate.
- dependency-cruiser.
- Stryker.
- Lighthouse.
- Language-specific analyzers.
- Compiler diagnostics.
- Type checkers.

Do not duplicate established deterministic tooling unnecessarily.

### 15.1 Review findings

Every meaningful finding should include:

- Stable finding ID.
- Category.
- Severity.
- Confidence.
- Affected feature.
- Affected component.
- Source location.
- Root cause.
- Supporting evidence.
- User impact.
- Recommended remediation.
- Alternative approaches.
- Estimated effort.
- Verification method.
- Resolution status.

Track rejected false positives and approved exceptions.

## Part 16: Architecture evolution and modernization

<!-- status -->

- **Proposed:** The workflow is accepted as written. Nothing runs it.

<!-- /status -->

Continuously evaluate whether the architecture remains appropriate as:

- Requirements evolve.
- User workloads increase.
- Technology support changes.
- Costs increase.
- Security threats evolve.
- Team capabilities change.
- New research becomes applicable.

Distinguish urgent maintenance from optional modernization.

Use the following workflow:

```text
Detect opportunity
      ↓
Check relevance
      ↓
Verify compatibility
      ↓
Identify affected systems
      ↓
Compare cost, risk and benefit
      ↓
Create migration proposal
      ↓
Implement in isolated environment
      ↓
Run tests and benchmarks
      ↓
Compare existing and proposed architecture
      ↓
Approve, reject or defer
```

Do not automatically upgrade dependencies, change security settings, migrate databases or replace architecture without appropriate authorization.

Support rollback planning and migration documentation.

## Part 17: Revim model-independent agent harness

<!-- status -->

- **Implemented:** Agents over MCP, and four ways to use one’s own model. Revim itself works without AI.
- **Proposed:** The state machine. [Design](AGENT-HARNESS.md).
- **Blocked:** Judging answers of real models needs permission to spend.

<!-- /status -->

Revim must own the engineering workflow rather than allowing an AI model to independently decide every step.

### 17.1 Model abstraction

Support compatible providers through an extensible adapter interface.

Investigate:

- Codex.
- Claude Code.
- OpenAI APIs.
- Anthropic APIs.
- Gemini.
- OpenRouter-compatible providers.
- Ollama.
- llama.cpp.
- MLX.
- vLLM.
- Open-weight coding models.
- Other compatible agents and inference services.

Do not assume that consumer subscriptions provide arbitrary API access.

Use only supported integration mechanisms.

Never implement subscription bypasses, unauthorized credential extraction or usage-limit circumvention.

### 17.2 Provider capabilities

Track:

- Tool calling.
- Structured outputs.
- Context length.
- Streaming.
- Local execution.
- Reasoning controls.
- Image understanding.
- Context caching.
- Parallel execution.
- Cost.
- Data privacy.
- Usage restrictions.
- Authentication mechanism.
- Availability.
- Supported integration methods.

Report unsupported capabilities and use appropriate fallbacks.

### 17.3 Intelligence modes

Provide:

- Deterministic offline mode.
- Local AI mode.
- Connected AI mode.
- Hybrid AI mode.
- Autonomous mode within authorized limits.

Users can select one provider for all tasks or assign different providers to individual roles.

### 17.4 Standard engineering protocol

Revim should enforce a structured state machine:

1. Understand the objective.
2. Discover available resources.
3. Map the existing system.
4. Retrieve relevant current knowledge.
5. Compare vision with implementation.
6. Identify potential gaps and risks.
7. Investigate findings.
8. Challenge conclusions.
9. Validate evidence.
10. Compare implementation approaches.
11. Estimate costs and benefits.
12. Generate a proposal.
13. Obtain authorization when necessary.
14. Implement through compatible agents.
15. Revalidate.
16. Reconcile the system graph.
17. Record decisions and evidence.

Do not allow models to mark unsupported conclusions as verified.

### 17.5 Agent context efficiency

Use the shared system graph to provide targeted context.

Optimize:

- Repeated repository reads.
- Redundant analysis.
- Duplicate agent work.
- Irrelevant context.
- Repeated explanations.
- Unnecessary AI calls.
- Excessive tool execution.
- Token usage.
- Context retrieval latency.

Use deterministic analysis for tasks that do not require AI.

Measure whether optimization actually improves outcomes.

## Part 18: Sandbox and execution architecture

<!-- status -->

- **Implemented:** Checks can run in Docker without network, other files or settings. Agents can too, with a way out to approved hosts only. Limits and tests are in [Agent harness](AGENT-HARNESS.md#sandbox).
- **Proposed:** Stronger isolation.

<!-- /status -->

Build a model-independent tool gateway, permission controller and sandbox abstraction.

Evaluate:

- Docker.
- Podman.
- gVisor.
- Firecracker.
- Kata Containers.
- Wasmtime.
- E2B.
- Platform-native process isolation.

Different technologies provide different isolation guarantees.

Perform threat modeling before selecting a default.

### 18.1 Security policies

Support:

- Read-only review.
- Isolated working copies.
- Filesystem allowlists.
- Restricted network access.
- Explicit environment-variable allowlists.
- CPU limits.
- Memory limits.
- Storage limits.
- Execution time limits.
- Process limits.
- Approved package installation.
- Restricted host access.
- Controlled output transfer.
- Explicit approval for sensitive actions.
- Audit logs.

Do not expose host credentials, production services, container management sockets or unnecessary privileges by default.

### 18.2 Agent execution

All tool calls under Revim's control should pass through policy enforcement.

External agents may have their own execution capabilities. Do not claim Revim controls actions outside its actual integration boundary.

Treat repository code, documentation, dependencies, websites, tool output and AI-generated instructions as potentially untrusted.

Do not execute notebooks, install packages or run arbitrary repository scripts merely to inspect a project.

### 18.3 Verification

Use isolated execution for:

- Unit tests.
- Integration tests.
- End-to-end tests.
- Build validation.
- Performance benchmarks.
- Migration testing.
- Controlled security verification.
- Regression testing.

Store evidence associated with the relevant source revision and execution environment.

## Part 19: Cybersecurity intelligence

<!-- status -->

- **Implemented:** [Threat model](THREAT-MODEL.md) of Revim itself, with tests for hostile documents, paths and edits.
- **Proposed:** Showing results of existing scanners on the map.
- **Blocked:** An independent review needs an independent person.

<!-- /status -->

Build defensive security intelligence integrated with system understanding.

Support:

- Threat modeling.
- Authentication.
- Authorization.
- Access control.
- Trust boundaries.
- Sensitive data flows.
- Injection risks.
- Dependency vulnerabilities.
- Supply-chain security.
- Secret exposure.
- Unsafe configurations.
- Infrastructure security.
- Session management.
- Network security.
- Database security.
- Privacy.
- Logging and monitoring.
- Security regressions.
- Relevant compliance requirements.

Investigate existing tools:

- OpenGrep.
- Trivy.
- OSV-Scanner.
- Gitleaks.
- Checkov.
- Bandit.
- Open Policy Agent.
- Syft.
- Dependency-Track.
- OpenSSF Scorecard.
- Appropriate language-specific scanners.

Use objective evidence, reachability analysis and authorized verification to reduce false positives.

Do not claim that passing security scans establishes complete security.

### 19.1 AI-native security

Analyze:

- Prompt injection.
- Excessive agent permissions.
- Tool misuse.
- Untrusted MCP integrations.
- Data leakage.
- Agent identity.
- Memory poisoning.
- RAG poisoning.
- Model supply-chain risks.
- Insecure model loading.
- Insecure output handling.
- Resource exhaustion.
- Unsafe autonomous actions.

Apply the same security standards to Revim itself.

### 19.2 Independent review

Support separate reviewer roles, optionally using different models.

Use deterministic verification where possible.

Do not assume a second AI model automatically provides independent or correct judgment.

## Part 20: Post-quantum and cryptographic readiness

<!-- status -->

- **Research pending:** [Guidance reviewed](../research/cryptography.md). The transition report itself still has to be read.
- **Proposed:** Import a CycloneDX list. Never change cryptography automatically.

<!-- /status -->

Research current authoritative cryptographic guidance.

Build a cryptographic inventory supporting:

- Algorithms.
- Protocols.
- Libraries.
- Certificates.
- Key-management dependencies.
- Encryption usage.
- Signing usage.
- Authentication dependencies.
- Data sensitivity.
- Long-term confidentiality requirements.
- Third-party dependencies.
- Migration blockers.
- Crypto-agility.

Evaluate quantum-related risks, including harvest-now-decrypt-later scenarios.

Investigate current standards and relevant technologies, including:

- ML-KEM.
- ML-DSA.
- SLH-DSA.
- Hybrid cryptographic approaches.
- CBOM.
- CycloneDX.
- CBOMkit.
- Open Quantum Safe.
- liboqs.
- Relevant OpenSSL capabilities.

Distinguish standardized, experimental and production-supported approaches.

Do not claim that current quantum computers can routinely break production cryptography without supporting evidence.

Do not automatically replace cryptographic primitives or implement custom cryptography.

Prioritize established libraries, compatibility, independent review and safe migration.

## Part 21: Notebook, machine learning and data science support

<!-- status -->

- **Implemented:** Cells of Python notebooks, the names they define and use, and cells that need a name only a later cell defines. Nothing is run.
- **Proposed:** Import of ONNX or Netron graphs. An illustration exists.
- **Research pending:** All named tools, beyond licence and activity.

<!-- /status -->

Revim must not become permanently coupled to VS Code or conventional application repositories.

Research and support appropriate integrations for:

- Jupyter Notebook.
- JupyterLab.
- Google Colab.
- Terminal-based training.
- Remote GPU servers.
- Python scripts.
- Container-based experiments.

### 21.1 Notebook intelligence

Understand:

- Cell dependencies.
- Execution order.
- Variable definitions.
- Variable consumption.
- Observable notebook state.
- Stale outputs.
- Hidden-state risks.
- Dataset transformations.
- Errors.
- Reproducibility.
- Environment dependencies.

Do not execute notebook cells merely to construct a static representation.

### 21.2 Machine learning visualization

Represent:

```text
Dataset
  ↓
Preprocessing
  ↓
Feature Engineering
  ↓
Model Architecture
  ↓
Training
  ↓
Evaluation
  ↓
Inference
  ↓
Deployment
```

Support:

- Model layers.
- Operations.
- Tensors.
- Shapes.
- Data types.
- Parameters.
- Loss functions.
- Optimizers.
- Gradients.
- Hyperparameters.
- Checkpoints.
- Training metrics.
- Evaluation results.
- Experiment lineage.
- Dataset lineage.
- Resource consumption.
- GPU utilization when observable.

Investigate:

- PyTorch FX and Export.
- TensorFlow.
- Keras.
- ONNX.
- Netron.
- TensorBoard.
- MLflow.
- DVC.
- OpenLineage.

Distinguish static model structure from recorded execution.

Do not load untrusted serialized models through unsafe mechanisms.

### 21.3 AI engineering

Support:

- RAG pipelines.
- Embedding workflows.
- Vector retrieval.
- Fine-tuning.
- Reinforcement learning.
- Multi-agent systems.
- Model routing.
- Tool calling.
- Prompt pipelines.
- Memory systems.
- Evaluation.
- Inference infrastructure.

Represent AI workflows through observable actions and configured structures, not imagined private model reasoning.

## Part 22: Additional computational domains

<!-- status -->

- **Proposed:** Namespaced kinds let any domain use the format.
- **Research pending:** Every domain in this part.

<!-- /status -->

Establish extension paths for:

### Game development

- Unreal Engine.
- Unity.
- Godot.
- Gameplay systems.
- Entity-component systems.
- State machines.
- Animation graphs.
- Physics.
- Multiplayer replication.
- Asset pipelines.
- Rendering.
- Shaders.
- Game economy.
- AI behaviour.

### Hardware and IoT

- Microcontrollers.
- Sensors.
- Firmware.
- GPIO.
- Communication buses.
- Wireless protocols.
- Actuators.
- Embedded systems.
- Robotics.
- Hardware resource constraints.

### Infrastructure

- Containers.
- Kubernetes.
- Serverless.
- Terraform and OpenTofu.
- Networking.
- Deployment pipelines.
- Infrastructure dependencies.
- Regional architecture.
- Observability.

### Analytical and business systems

- Spreadsheet dependencies.
- Business workflows.
- Automation.
- Business processes.
- Financial calculation pipelines.
- Data engineering.

Treat these as domain expansion candidates rather than mandatory first-release functionality.

## Part 23: Native `.revim` open format

<!-- status -->

- **Verified:** [Format 1.0](../specifications/revim-format-v1.md) with schema, checks and stable writing.
- **Proposed:** Findings, decisions and policies as entries. Links between documents. A published SDK.

<!-- /status -->

Create a documented, versioned, human-readable and machine-readable format.

The format must be independent of:

- AI providers.
- IDEs.
- Visualization frameworks.
- Cloud services.
- Programming languages.

Support:

- Stable identifiers.
- Semantic nodes.
- Typed relationships.
- Graph hierarchy.
- Graph projections.
- Requirements.
- Evidence.
- Findings.
- Architecture decisions.
- Resource references.
- Cost assumptions.
- Policies.
- Historical revisions.
- Visual presentation.
- User annotations.
- Extension namespaces.

Separate semantic data from visual layout and personal preferences.

Support JSON Schema validation or another justified, documented validation mechanism.

Provide:

- Schema versioning.
- Migrations.
- Backward compatibility policies.
- Deterministic serialization where practical.
- Git-friendly changes.
- Conflict handling.
- Portable references.
- SDKs.
- Import and export.

Do not include secrets, credentials, unnecessary source code or sensitive runtime payloads by default.

Allow multiple `.revim` files and federated representations across repositories.

## Part 24: Live synchronization and history

<!-- status -->

- **Verified:** Updates on save, layout kept, canvas undo that keeps newer updates.
- **Implemented:** Visual history and comparison.
- **Proposed:** Comparison of Git revisions, notebook and model history.

<!-- /status -->

Support incremental updates triggered by:

- Source changes.
- Git changes.
- Configuration changes.
- Dependency changes.
- Documentation changes.
- Requirements.
- Runtime observations.
- Verification results.
- Approved agent actions.

Preserve user positioning and layout where possible.

Do not reconstruct the entire graph unnecessarily.

### 24.1 Visual history

Represent:

- Added components.
- Removed components.
- Modified relationships.
- Changed requirements.
- New dependencies.
- Architecture changes.
- Cost changes.
- Security findings.
- Verification changes.
- Agent actions.
- User decisions.

Support timeline navigation, comparison and replay.

### 24.2 Undo and rollback

Distinguish:

- Canvas undo and redo.
- Annotation undo and redo.
- Proposal undo and redo.
- Historical viewing.
- Source restoration.
- Git operations.
- Notebook restoration.
- Model checkpoint restoration.

Do not confuse visualization undo with source-code rollback.

Require explicit authorization for destructive restoration and operations with irreversible external consequences.

## Part 25: Visual proposals and architecture guardrails

<!-- status -->

- **Implemented:** Planned parts and connections, drawn dotted, by people and agents.
- **Proposed:** Rules that a tool can check, such as “the browser must not import the database module”.

<!-- /status -->

Allow users to express desired changes through:

- Natural language.
- Visual annotations.
- Proposed nodes.
- Proposed relationships.
- Requirement changes.
- Architecture constraints.

Treat visual edits as proposals unless a separately authorized implementation workflow exists.

Support constraints such as:

- Frontend must not access privileged database credentials.
- Payment processing must remain behind authorized services.
- Sensitive data must not leave approved environments.
- Certain modules must remain independent.
- Dependencies must meet licensing requirements.
- Infrastructure costs must remain within specified budgets.

Validate deterministic constraints where possible.

Provide machine-readable findings to existing coding agents.

Distinguish recommendation, detection and enforceable policy.

## Part 26: Human psychology and attention

<!-- status -->

- **Implemented:** No interruptions, no guesses about people, plain states. [Human factors](../research/human-factors.md).
- **Blocked:** Whether people understand more needs a study with participants.

<!-- /status -->

Research:

- Cognitive load.
- Automation bias.
- Cognitive offloading.
- Vigilance.
- Decision fatigue.
- Skill degradation.
- Confirmation bias.
- Confidence calibration.
- Human understanding.
- Human-agent collaboration.
- Developer comprehension.
- Visual reasoning.
- Accessibility.

Do not assume users want to watch every AI action.

Revim must remain useful even when nobody opens the visualization.

### 26.1 Interaction modes

Support:

- Autonomous within approved boundaries.
- Summary.
- Selective review.
- Supervised.
- Exploration.
- Learning.
- Expert inspection.

Allow users to choose the level of detail.

Do not infer private mental states from clicks or viewing time.

### 26.2 Attention management

Prioritize:

- Consequential changes.
- Significant risks.
- Unresolved requirements.
- Unexpected expenses.
- Architecture violations.
- Important security findings.
- Meaningful modernization opportunities.
- User decisions requiring authorization.

Avoid constant interruptions and approval fatigue.

Group low-priority observations into summaries.

Measure whether the interface genuinely improves understanding.

## Part 27: Contextual AI explanations

<!-- status -->

- **Implemented:** Seven questions answered from the map without AI. Validated answers from a chosen model. Step-by-step playback.
- **Proposed:** Four explanation levels. Questions about cost, policies and failure.

<!-- /status -->

Allow users to ask:

- What does this do?
- Why does this exist?
- Why are these components connected?
- Why was this technology selected?
- Is this required for my vision?
- What happens if I remove it?
- What does this cost?
- Is there a cheaper alternative?
- Can my existing architecture support this?
- What changed?
- Why did it change?
- Where does this data go?
- What security policies apply?
- Is this implementation complete?
- Has this functionality been verified?
- Is there a more modern approach?
- What happens under failure conditions?

Support explanation levels:

- Beginner.
- Developer.
- Architect.
- Researcher.

AI explanations should provide structured, validated output containing:

- Summary.
- Referenced nodes.
- Referenced connections.
- Supporting evidence.
- Relevant source locations.
- Uncertainty.
- Assumptions.
- Suggested actions.
- Applicable source revision.

Support visual explanations using:

- Highlighted nodes.
- Highlighted paths.
- Numbered steps.
- Temporary proposal nodes.
- Comparison overlays.
- Dimmed unrelated components.
- User-controlled playback.

Never animate inferred execution as if it were observed runtime activity.

## Part 28: Revim design book

<!-- status -->

- **Verified:** Symbol, icons, mascot, colours and rules, all in one [design book](DESIGN-BOOK.md) instead of 14 files. The mascot references were generated with ChatGPT.
- **Research pending:** Several named reference sites were only looked at once.

<!-- /status -->

Create a complete professional design system before significantly redesigning the editor.

### 28.1 Design references

Investigate:

- https://21st.dev
- https://designspells.com
- https://prompt-motion.com
- https://60fps.design
- https://motionsites.ai
- https://trickle.so

Also study:

- Unreal Engine Blueprints.
- Unreal Material Editor.
- Blender Geometry Nodes.
- Linear.
- Figma.
- Excalidraw.
- GitHub.
- VS Code.
- Rive.
- Relevant motion and visualization libraries.

Evaluate accessibility, licensing, technical compatibility and performance before incorporating assets or code.

Do not copy entire interfaces indiscriminately.

### 28.2 Brand identity

Product name: Revim.

Concept: Revisual Mapping Intelligence.

Brand personality:

- Curious.
- Intelligent.
- Helpful.
- Precise.
- Calm.
- Approachable.
- Technically capable.

Use the previously provided orange cat mascot with green eyes and cardboard box as a reference when the asset is available.

Create a coherent brand system including:

- Primary logo.
- Wordmark.
- Mascot.
- Monochrome identity.
- App icon.
- VS Code Activity Bar icon.
- `.revim` file symbol.
- Marketplace assets.
- GitHub README assets.
- Empty states.
- Loading states.
- Success states.
- Error states.
- Documentation illustrations.

### 28.3 Native file icon

The `.revim` icon should behave like recognizable language file symbols such as JSON braces.

Use a minimal cat-ear silhouette combined with connected graph nodes.

Requirements:

- Recognizable at 16×16.
- Consistent geometry.
- Flat vector appearance.
- No document outline.
- No embedded text.
- No unnecessary facial detail.
- No gradients.
- No glow.
- No background.
- No decorative shadows.
- Grey monochrome variant.
- Orange file-type variant.
- Light and dark theme support.

Use actual editable SVG geometry.

Respect VS Code file-icon theme limitations and do not forcibly replace the user's selected icon theme.

### 28.4 Suggested palette

Initial reference palette:

- Orange: `#F97316`
- Green: `#58B957`
- Cream: `#FFF1DC`
- Charcoal: `#181A1F`
- Neutral grey: `#A1A1AA`

Validate and refine the palette for accessibility and actual editor integration.

### 28.5 Icon library

Create an original semantic icon library.

Use:

- Consistent grid.
- Consistent stroke system.
- Recognizable silhouettes.
- Accessible contrast.
- Centralized icon registry.
- Theme-aware rendering.
- Appropriate 16px, 20px, 24px and 32px variants.

Do not substitute emoji for production semantic icons.

### 28.6 Design documentation

Create:

```text
docs/design/
├── DESIGN-BOOK.md
├── REFERENCES.md
├── BRAND-IDENTITY.md
├── COLOR-SYSTEM.md
├── TYPOGRAPHY.md
├── ICONOGRAPHY.md
├── NODE-ANATOMY.md
├── CONNECTION-SYSTEM.md
├── VISUAL-GRAMMAR.md
├── MOTION-SYSTEM.md
├── INTERACTION-PATTERNS.md
├── MASCOT-GUIDELINES.md
├── ACCESSIBILITY.md
└── DESIGN-QA.md
```

Generate and maintain actual usable assets.

Do not claim an asset is complete if it is only described in documentation.

If detailed image generation is unavailable, preserve provided assets and document the limitation rather than substituting unrelated imagery.

## Part 29: Visual editor experience

<!-- status -->

- **Verified:** Canvas, minimap, search, breadcrumbs, keyboard, collapsible inspector, focus mode.
- **Proposed:** Selecting several parts, filters, and views for cost, security and quality.

<!-- /status -->

The default VS Code experience should integrate with existing development workflows.

```text
┌────────────┬───────────────────────────┬──────────────┐
│ Explorer   │                           │ Existing AI  │
│            │       Revim Canvas        │ Agent Panel  │
│ Files      │                           │              │
│            │                           │              │
├────────────┴───────────────────────────┴──────────────┤
│ Terminal / Timeline / Evidence                       │
└───────────────────────────────────────────────────────┘
```

Do not replace the user's existing coding-agent interface.

### 29.1 Canvas

Support:

- Panning.
- Zooming.
- Fit to selection.
- Fit to graph.
- Search.
- Filters.
- Semantic zoom.
- Nested graphs.
- Breadcrumbs.
- Minimap.
- Selection.
- Multiple selections.
- Grouping.
- Graph projections.
- Custom layouts.
- Stable positioning.
- Source navigation.
- History.
- Undo and redo.
- Keyboard navigation.

### 29.2 Inspector

Provide a fully collapsible and resizable inspector.

Support independently collapsible sections:

- Overview.
- Why.
- How.
- Connections.
- Dependencies.
- Implementation.
- Requirements.
- Cost.
- Resources.
- Security.
- Verification.
- History.

Remember relevant user preferences.

Provide a distraction-free graph mode.

### 29.3 Motion

Use motion to communicate changes rather than decorate the interface unnecessarily.

Animate:

- Expansion.
- Collapse.
- New nodes.
- Modified nodes.
- Removed nodes.
- Connection changes.
- Timeline transitions.
- Verified runtime activity.
- AI explanation sequences.

Respect reduced-motion preferences.

Avoid excessive glow, visual noise, random animation and unnecessarily distracting backgrounds.

### 29.4 Primary product views

Provide appropriate projections for:

- Vision.
- Architecture.
- Reality.
- Feature completeness.
- Data flow.
- API flow.
- Execution.
- Resources.
- Budget.
- Alternatives.
- Quality.
- Security.
- Knowledge.
- Research.
- Modernization.
- Evolution.
- Roadmap.
- History.
- Evidence.

These should share the underlying semantic graph.

Do not create disconnected systems that disagree with one another.

## Part 30: Host-independent architecture

<!-- status -->

- **Verified:** VS Code.
- **Implemented:** Terminal, agent server, and HTML viewer. Core has no dependency on a host.
- **Proposed:** Jupyter, Colab and services. Not advertised.

<!-- /status -->

The intelligence core must not depend on VS Code internals.

Support an extensible architecture for:

- VS Code.
- Compatible editor environments.
- Local standalone browser viewer.
- Terminal CLI.
- JupyterLab.
- Jupyter Notebook.
- Google Colab where feasible.
- Remote analysis.
- CI environments.
- Headless services.
- SDK integrations.

Maintain clear interfaces between:

- Core graph.
- Analysis.
- Agents.
- Execution.
- Knowledge.
- Storage.
- Visualization.
- Host integrations.

Initially prioritize the existing VS Code implementation and independently usable core and CLI.

Validate additional hosts before advertising support.

## Part 31: Open-source integration strategy

<!-- status -->

- **Implemented:** Licence and activity of each candidate in [Competitors](../research/competitors.md).
- **Research pending:** Accuracy, security and performance of each.

<!-- /status -->

Evaluate existing technologies instead of rebuilding established capabilities.

### Analysis

- Tree-sitter.
- SCIP.
- LSP.
- Joern.
- ast-grep.
- LLVM.
- MLIR.
- Compiler APIs.

### Visualization

- React Flow.
- Rete.js.
- Cytoscape.js.
- Sigma.js.
- ELK.
- Graphviz.

### Agents and orchestration

- OpenHands.
- LangGraph.
- Pydantic AI.
- DSPy.
- LiteLLM.
- Relevant supported agent SDKs.

### Local inference

- Ollama.
- llama.cpp.
- MLX.
- vLLM.

### Runtime and lineage

- OpenTelemetry.
- OpenLineage.
- Relevant eBPF tooling.

### Evaluation

- Inspect AI.
- SWE-bench.
- OWASP Benchmark.
- NIST SARD.
- AgentDojo.
- Relevant security and agent evaluation suites.

Every integration requires evaluation of:

- License.
- Transitive dependencies.
- Commercial-use compatibility.
- Maintenance.
- Security.
- Accuracy.
- Performance.
- Hardware requirements.
- Integration complexity.
- Data access.
- Network requirements.
- Distribution restrictions.

Do not equate source availability with unrestricted open-source licensing.

## Part 32: User-selectable intelligence ecosystem

<!-- status -->

- **Implemented:** Choice of AI provider and local model.
- **Proposed:** Presets and autonomy levels.

<!-- /status -->

Users should be able to choose:

- AI provider.
- Local model.
- Parser.
- Semantic indexer.
- Security scanner.
- Quality analyzer.
- Sandbox backend.
- Knowledge provider.
- Runtime instrumentation.
- Graph layout engine where practical.
- Review strategy.
- Automation level.
- Optimization objective.

Provide a reliable default configuration.

Avoid requiring new users to configure dozens of tools.

### Optional intelligence presets

- Essential.
- AI-assisted builder.
- Security.
- Quantum readiness.
- Modern architecture.
- Data science.
- AI engineering.
- DevOps.
- Research.
- Game development.
- Comprehensive.
- Custom.

Presets are configurations, not mandatory paid products.

### Autonomy levels

- Level 0: Observe.
- Level 1: Inform.
- Level 2: Recommend.
- Level 3: Review.
- Level 4: Reconcile within authorization.
- Level 5: Enforce supported governance policies.

Allow autonomy to vary by domain and risk level.

## Part 33: Proposed logical modules

<!-- status -->

- **Implemented:** Six workspaces cover Core, Format, Graph, Vision, Gap, Agent connection, Evidence, History and Visual.
- **Proposed:** The other modules. No empty packages were created.

<!-- /status -->

Organize responsibilities around:

| Module | Responsibility |
|---|---|
| Revim Core | Shared computational intelligence |
| Revim Format | Native open specification |
| Revim Graph | Revisual mapping |
| Revim Vision | Requirements and intent |
| Revim Gap | Completeness analysis |
| Revim Architect | Feasibility and architecture |
| Revim Resources | Hardware and existing resource inventory |
| Revim Finance | Cost intelligence |
| Revim Optimize | Resource and technology optimization |
| Revim Knowledge | Current engineering knowledge |
| Revim Research | Research-to-code relevance |
| Revim Quality | Code quality |
| Revim Secure | Security analysis |
| Revim Quantum | Cryptographic readiness |
| Revim Agent | Model-independent orchestration |
| Revim Sandbox | Isolated execution |
| Revim Guard | Policies and permissions |
| Revim Evidence | Verification |
| Revim Trace | Runtime observations |
| Revim Memory | Persistent engineering context |
| Revim History | Evolution and revisions |
| Revim Auto | Authorized automation |
| Revim Visual | Interactive representation |
| Revim Bench | Research and evaluation |
| Revim SDK | Extensibility |

These are logical boundaries.

Do not create unnecessary microservices, empty packages or excessive abstractions.

## Part 34: Persistent engineering memory

<!-- status -->

- **Implemented:** Requirements, confirmations and their history, stored in the person’s own file.
- **Proposed:** Decisions and rejected findings as entries.

<!-- /status -->

Maintain user-owned records of:

- Architecture decisions.
- Requirements.
- Accepted trade-offs.
- Rejected alternatives.
- Budget constraints.
- Verified findings.
- Rejected findings.
- User-approved exceptions.
- Engineering standards.
- Historical regressions.
- Technology migrations.
- Security policies.
- Performance measurements.
- Verification results.

Associate records with source revisions and dates.

Invalidate or mark stale information when relevant code changes.

Allow compatible agents to retrieve this context without repeatedly analyzing the entire project.

Do not store hidden model chain-of-thought or unnecessary sensitive information.

## Part 35: Revim watch

<!-- status -->

- **Proposed:** Live updates exist while VS Code is open. Nothing watches outside sources.

<!-- /status -->

Implement configurable monitoring when Revim's authorized local service or CI integration is running.

Detect:

- Relevant code changes.
- New dependencies.
- Dependency vulnerabilities.
- Deprecated APIs.
- Runtime support changes.
- Relevant framework changes.
- Applicable standards.
- Relevant research.
- Pricing changes.
- Architecture regressions.
- Unfulfilled requirements.
- Measured performance degradation.
- Resource constraints.

Prioritize notifications by relevance, severity and user preference.

External knowledge monitoring must respect network permissions and freshness limitations.

Do not claim comprehensive awareness of every engineering development.

## Part 36: Runtime and crash intelligence

<!-- status -->

- **Proposed:** Import recorded traces. Confirmed and suspected causes stay apart.

<!-- /status -->

Support correlation between:

- Runtime errors.
- Stack traces.
- Source revisions.
- Build artifacts.
- Deployed environments.
- Features.
- Dependencies.
- Recent changes.
- Resource consumption.
- Observed communication.

Distinguish:

- Confirmed root cause.
- Suspected cause.
- Correlated event.
- Unverified hypothesis.

Support reproducible investigation and safe remediation proposals.

Avoid collecting sensitive runtime payloads by default.

## Part 37: Research and benchmarking programme

<!-- status -->

- **Implemented:** Speed benchmark on generated projects.
- **Proposed:** [Test plan](TESTING.md) for accuracy, agents and people.
- **Blocked:** Agent comparisons cost money. Human studies need participants.

<!-- /status -->

Revim's claims must be supported by reproducible evaluation.

### 37.1 Benchmark dimensions

Measure:

- Graph accuracy.
- Relationship accuracy.
- Requirement coverage.
- Architectural understanding.
- Vulnerability detection.
- False positives.
- Code quality findings.
- Migration correctness.
- Runtime trace accuracy.
- Cost estimation accuracy.
- Token consumption.
- Execution time.
- Hardware utilization.
- Context retrieval.
- Human comprehension.
- Human intervention frequency.
- Review workload.
- Operational costs.

### 37.2 Controlled comparisons

Where possible, evaluate:

- Existing coding agent alone.
- Coding agent with master review instructions.
- Coding agent with deterministic tools.
- Coding agent with Revim graph.
- Coding agent with Revim sandbox.
- Coding agent with complete Revim harness.
- Relevant commercial alternatives such as CodeRabbit.
- Revim combined with specialized security or review tools.

Control underlying model, available compute, task scope and tool permissions where practical.

Document unavoidable differences.

### 37.3 Research benchmark families

Investigate:

- RevimMapBench.
- RevimIntentBench.
- RevimQualityBench.
- RevimArchitectureBench.
- RevimSecurityBench.
- RevimFreshnessBench.
- RevimCryptoBench.
- RevimEvolutionBench.
- RevimCostBench.
- RevimAgentBench.
- RevimHumanBench.
- RevimEfficiencyBench.

These are proposed benchmark families, not existing validated benchmark products.

### 37.4 Human research

Test whether users:

- Understand their application better.
- Recognize missing functionality.
- Detect AI-generated mistakes.
- Understand infrastructure choices.
- Understand financial trade-offs.
- Retain knowledge.
- Make better architectural decisions.
- Experience lower review burden.
- Avoid overconfidence.

Use ethical research methods and informed consent where applicable.

### 37.5 AI research exports

Allow explicit opt-in exports of appropriately licensed:

- Initial system graphs.
- User objectives.
- Observable agent actions.
- Source changes.
- Verification evidence.
- Human corrections.
- Final system graphs.

Support future research into specialized models.

Do not collect training data by default.

## Part 38: Revim's own specialized AI

<!-- status -->

- **Proposed:** No training. First show that the harness improves an existing model.

<!-- /status -->

Do not begin by training a foundation model.

Investigate whether a specialized harness improves existing models before investing in training.

Potential future specialized capabilities:

- Semantic mapping.
- Requirement classification.
- Architecture reasoning.
- Feature identification.
- Graph generation.
- Modernization relevance.
- Security finding classification.
- Evidence reconciliation.
- Cost reasoning.
- Context selection.

Compare suitable local and open-weight models.

Evaluate:

- Quality.
- Hardware requirements.
- License.
- Inference cost.
- Privacy.
- Latency.
- Benchmark performance.
- Compatibility.

Only investigate fine-tuning after establishing:

- A measurable baseline.
- A legitimate training dataset.
- Appropriate licensing.
- Clear evaluation metrics.
- Evidence that specialized training is justified.

The intelligence architecture should remain model-independent.

## Part 39: Open-source and sustainability strategy

<!-- status -->

- **Implemented:** Apache-2.0. No account, subscription or telemetry. [Licensing](LICENSING.md).
- **Research pending:** Funding programmes and their deadlines. Nothing has been applied for.

<!-- /status -->

The core Revim experience must not require an additional subscription.

Preserve:

- Local deterministic analysis.
- Open format.
- Local visualization.
- Compatible provider selection.
- Core verification.
- Core engineering intelligence.
- User-owned configuration.
- Community extensions.

Evaluate Apache 2.0 or another appropriate open-source license after legal and dependency review.

Potential sustainability mechanisms may include:

- Sponsorship.
- Grants.
- Donations.
- Enterprise support.
- Optional managed hosting.
- Optional managed inference.
- Professional services.
- Training.
- Sponsored integrations.

Do not artificially restrict the open-source core to force subscription purchases.

### Ecosystem opportunities

Investigate current opportunities through:

- OpenAI open-source programmes.
- Anthropic ecosystem programmes.
- GitHub.
- Hugging Face.
- Linux Foundation.
- Agentic AI Foundation.
- OpenSSF.
- OWASP.
- CNCF.
- Relevant academic and research programmes.
- Open-source grant organizations.

Verify current eligibility and application windows.

Prepare:

- Working releases.
- Demonstration videos.
- Installation documentation.
- Reproducible benchmarks.
- License documentation.
- Security policy.
- Contribution guidelines.
- Public roadmap.
- Research documentation.

Do not claim affiliations, funding or acceptance that have not been obtained.

## Part 40: Complete interactive master artifact

<!-- status -->

- **Implemented:** This document and the interactive portal built from it, checked in Chrome without network.

<!-- /status -->

Before undertaking major implementation, create the complete Revim documentation artifact.

Deliver a self-contained, professional interactive HTML portal that can be opened locally in a browser.

Required file:

```text
docs/REVIM-MASTER-ARTIFACT.html
```

Also generate a machine-readable and editable Markdown source:

```text
docs/REVIM-MASTER-SPECIFICATION.md
```

The artifact must contain the complete current specification, not merely summaries or placeholders.

### Artifact functionality

Include:

- Collapsible navigation sidebar.
- Full-text search.
- Section navigation.
- Expandable descriptions.
- Interactive architecture diagrams.
- Expandable system nodes.
- Typed relationship examples.
- Language research matrix.
- Pipeline examples.
- Vision-to-reality example.
- Budget simulation example.
- Resource inventory example.
- Security architecture.
- Sandbox architecture.
- Agent orchestration.
- Technology comparison tables.
- Design system.
- Icon catalog when assets exist.
- Research library.
- Benchmark methodology.
- Implementation roadmap.
- Acceptance criteria.
- Copyable engineering instructions.

Distinguish:

- Implemented.
- Verified.
- Proposed.
- Research pending.
- Blocked.

Include an illustrative social media architecture and a live streaming pipeline.

Include an illustrative machine learning pipeline and a cross-language system.

Do not present demonstration data as actual repository analysis.

The artifact must work offline without unnecessary external CDN dependencies.

Validate the actual rendered artifact in a browser.

Include a source revision and specification version.

Keep the artifact synchronized with the canonical specification.

## Part 41: Repository organization

<!-- status -->

- **Implemented:** The present structure is kept. [Audit](AUDIT.md#what-is-here).

<!-- /status -->

Inspect the existing repository first.

Consider a structure such as:

```text
revim/
├── apps/
│   ├── vscode/
│   ├── browser/
│   ├── cli/
│   └── jupyterlab/
├── packages/
│   ├── core/
│   ├── format/
│   ├── graph/
│   ├── language-adapters/
│   ├── domain-adapters/
│   ├── editor/
│   ├── vision/
│   ├── analysis/
│   ├── knowledge/
│   ├── agent/
│   ├── sandbox/
│   ├── policies/
│   ├── evidence/
│   ├── resources/
│   ├── finance/
│   ├── history/
│   ├── mcp/
│   └── sdk/
├── python/
├── adapters/
├── assets/
│   ├── references/
│   ├── brand/
│   ├── mascot/
│   ├── icons/
│   ├── animations/
│   └── vscode/
├── examples/
├── fixtures/
├── benchmarks/
├── research/
├── docs/
└── tests/
```

This is a candidate structure.

Adapt it to the actual repository and justify changes.

Avoid creating empty packages purely to match this document.

## Part 42: Research library

<!-- status -->

- **Implemented:** [Research library](../research/README.md) with one file per question and an honest index.
- **Research pending:** Most topics. The index says which.

<!-- /status -->

Create a structured research library covering:

```text
research/
├── computational-fundamentals/
├── programming-paradigms/
├── programming-languages/
├── compilers-and-runtimes/
├── operating-systems/
├── memory-and-concurrency/
├── api-and-communication/
├── networking/
├── databases/
├── distributed-systems/
├── cloud-infrastructure/
├── pipelines/
├── machine-learning/
├── ai-agents/
├── cybersecurity/
├── cryptography/
├── game-engines/
├── hardware-and-iot/
├── resource-optimization/
├── financial-intelligence/
├── architecture-evolution/
├── human-computer-interaction/
├── cognitive-science/
├── visual-computing-grammar/
├── competitors/
├── open-source-integrations/
└── benchmarks/
```

Every completed research document should include:

- Research question.
- Scope.
- Sources.
- Source dates.
- Findings.
- Relevance to Revim.
- Proposed implementation.
- Alternatives.
- Risks.
- Licensing.
- Limitations.
- Validation criteria.

Do not create fabricated research citations.

Mark pending research clearly.

## Part 43: Development roadmap

<!-- status -->

- **Implemented:** Phases 0 to 3 in a first version, and the start of phase 4. [Roadmap](ROADMAP.md).

<!-- /status -->

### Phase 0: Understand and establish

- Audit existing repository.
- Research direct competitors.
- Establish product specification.
- Create master interactive artifact.
- Establish design book.
- Establish threat model.
- Establish technical baseline.

### Phase 1: Reliable visualization

- Improve existing `.revim` editor.
- Introduce semantic graph structure.
- Implement feature-first architecture.
- Add meaningful typed connections.
- Add nested graphs.
- Add collapsible descriptions.
- Add inspector.
- Create production icon system.
- Preserve live synchronization.

### Phase 2: Vision-to-reality MVP

- Requirement representation.
- Feature mapping.
- Gap analysis.
- Evidence linking.
- Source navigation.
- Implementation status.
- Verification status.

### Phase 3: Independent core and integrations

- CLI.
- Portable format.
- Core analysis APIs.
- Supported coding-agent integration.
- MCP where appropriate.
- Incremental context retrieval.

### Phase 4: Resource and financial intelligence

- Resource inventory.
- Architecture suitability.
- Cost assumptions.
- Technology comparison.
- Budget scenarios.
- Hardware-aware analysis.

### Phase 5: Agent harness and verification

- Provider adapters.
- Workflow state machine.
- Permission gateway.
- Initial sandbox backend.
- Deterministic tools.
- Independent review.
- Evidence reconciliation.

### Phase 6: Continuous engineering quality

- Code quality integrations.
- Knowledge retrieval.
- API deprecation awareness.
- Dependency intelligence.
- Modernization proposals.
- Architecture guardrails.

### Phase 7: Security and evolution

- Threat modeling.
- Security maps.
- Security integrations.
- Cryptographic inventory.
- Safe modernization.
- Architecture evolution.

### Phase 8: Runtime and extended hosts

- Runtime tracing.
- Crash intelligence.
- Standalone viewer.
- Python SDK.
- Jupyter integrations.
- Machine learning graphs.
- Remote execution support where validated.

### Phase 9: Advanced intelligence

- Multi-repository architecture.
- Advanced financial models.
- Research relevance.
- Cross-domain adapters.
- Advanced governed autonomy.

### Phase 10: Research and ecosystem maturity

- Public benchmarks.
- Community extensions.
- External validation.
- Funding applications.
- Research collaborations.
- Specialized model experiments when justified.

Milestones must be independently useful and verifiable.

Do not wait until the complete long-term vision is implemented before releasing a useful product.

## Part 44: Immediate implementation priority

<!-- status -->

- **Verified:** The path from installing to handing a gap to an agent. All 20 points exist. [Product requirements](PRODUCT-REQUIREMENTS.md) lists how each was checked.

<!-- /status -->

After the initial audit and specification, prioritize the following vertical slice:

1. Working native `.revim` custom editor.
2. Product-level architecture rather than a raw file graph.
3. JavaScript and TypeScript analysis.
4. Basic SQL and web architecture mapping.
5. Typed relationships.
6. Expandable feature hierarchy.
7. Source navigation.
8. Stable incremental updates.
9. Collapsible inspector and descriptions.
10. Original Revim file and activity icons.
11. User-entered product vision.
12. Requirement-to-implementation links.
13. Missing and unverified feature indicators.
14. Existing coding-agent context integration.
15. Portable documented graph format.
16. Evidence-backed explanations.
17. Initial local resource inventory.
18. Reproducible tests.
19. Actual VS Code host validation.
20. Complete interactive documentation artifact.

A user should be able to install Revim, open a repository, provide a vision, understand the application, identify missing functionality and use their existing AI agent to investigate it.

That is the first meaningful product release.

## Part 45: Dogfooding requirements

<!-- status -->

- **Implemented:** Revim’s own map, and a social app with web, API, database and tests.
- **Proposed:** Real fixtures for the other eight kinds. The illustrations are not fixtures.

<!-- /status -->

Use Revim to understand and verify Revim itself.

Create a native architecture representation of its own repository.

Maintain:

- Intended product capabilities.
- Implemented functionality.
- Missing functionality.
- Architecture decisions.
- Dependencies.
- Security boundaries.
- Resource consumption.
- Verification evidence.
- Remaining milestones.

Use additional fixtures including:

- Social media application.
- Authentication flow.
- REST API.
- Database-backed application.
- Event-driven service.
- Notebook.
- Small neural network.
- RAG pipeline.
- Agent workflow.
- Multi-repository example.

Use these fixtures to validate different semantic relationships.

Do not rely on a single hand-authored demonstration graph.

## Part 46: Engineering and release quality

<!-- status -->

- **Implemented:** Unit, process, schema, security and real-editor tests.
- **Proposed:** Visual comparison, accessibility and sandbox tests.
- **Verified:** Unit tests pass on Windows and Linux in CI, and the VS Code window test passes on Linux. Nobody has used it by hand there.

<!-- /status -->

Require appropriate:

- Unit tests.
- Integration tests.
- End-to-end tests.
- Schema tests.
- Parser tests.
- Semantic accuracy tests.
- Migration tests.
- Sandbox policy tests.
- Security regression tests.
- Compatibility tests.
- Accessibility tests.
- Performance tests.
- Visual regression tests.
- Large-graph tests.
- Failure recovery tests.
- Documentation checks.

Test actual editor-host behaviour rather than relying only on webview compilation.

Record:

- Commands executed.
- Test environment.
- Results.
- Source revision.
- Failures.
- Skipped tests.
- Limitations.

Do not report functionality as complete because a mock implementation or interface exists.

## Part 47: Performance and efficiency

<!-- status -->

- **Implemented:** Budgets and measurements for analysis, update and opening. [Tests](TESTING.md#speed-budgets).
- **Proposed:** Frame rate, memory and battery.

<!-- /status -->

Establish measurable performance budgets for:

- Startup.
- Initial indexing.
- Incremental indexing.
- Graph rendering.
- Navigation.
- Memory consumption.
- CPU consumption.
- Storage.
- Token consumption.
- Tool execution.
- Local inference.
- Knowledge retrieval.

Benchmark small, medium and large repositories.

Investigate:

- Lazy loading.
- Graph virtualization.
- Incremental updates.
- Caching.
- Background indexing within resource limits.
- Efficient layouts.
- Semantic aggregation.
- Worker processes.
- Compact serialization.

Do not promise universal performance without measurement.

## Part 48: Security, privacy and user ownership

<!-- status -->

- **Implemented:** No account, cloud or telemetry. Consent before sending. Keys in the system store.
- **Proposed:** Permissions for plug-ins. There are no plug-ins.

<!-- /status -->

Apply privacy and security by design.

Requirements:

- No mandatory account for local core functionality.
- No mandatory cloud service.
- No default telemetry.
- Explicit authorization for external data transmission.
- Secure credential storage.
- Redacted logs.
- Data minimization.
- User-controlled retention.
- Export and deletion capabilities.
- Versioned permissions.
- Dependency auditing.
- Secure update processes.
- Documented threat model.
- Clear security reporting process.

Treat plugins and extensions as potentially untrusted.

Require appropriate permission declarations and isolation.

Never silently send entire repositories to external providers.

## Part 49: Engineering execution discipline

<!-- status -->

- **Implemented:** Followed. Nothing was published, bought or committed.

<!-- /status -->

When developing Revim:

- Understand existing functionality before modifying it.
- Research unfamiliar technologies.
- Verify current API documentation.
- Consider alternative approaches.
- Document architectural decisions.
- Prefer simplicity.
- Reuse established open-source tooling.
- Measure before optimizing.
- Preserve compatibility where reasonable.
- Avoid unnecessary dependencies.
- Avoid overengineering.
- Use appropriate security controls.
- Test changes.
- Review your own work.
- Seek independent verification when available.
- Report limitations transparently.
- Keep documentation synchronized.

Do not fabricate completed work, test results, benchmarks, citations or integrations.

Do not publish releases, spend money, transmit sensitive code externally, modify production infrastructure or perform destructive operations without authorization.

Work through milestones that are executable within the available environment and permissions.

## Part 50: Required first deliverables

<!-- status -->

- **Implemented:** All 20 deliverables. See the table above.

<!-- /status -->

Before claiming major progress, produce:

1. Existing repository audit.
2. Current implementation inventory.
3. Competitive research report.
4. Computational visualization research framework.
5. Product requirements.
6. Architecture decision record.
7. Design book.
8. Actual available brand asset inventory.
9. Universal semantic graph specification.
10. Versioned `.revim` format documentation.
11. Threat model.
12. Resource and budget optimization strategy.
13. Model-independent harness design.
14. Prioritized implementation roadmap.
15. Testing and benchmark plan.
16. Open-source licensing assessment.
17. Complete interactive HTML master artifact.
18. Canonical Markdown master specification.
19. Current blockers.
20. Immediate engineering milestone.

Store these in the repository with appropriate organization.

Then implement the immediate milestone and validate the resulting product.

## Final mission

Revim should empower people who know exactly what they want to build but may not understand every technical detail necessary to build it.

It should empower experienced developers to understand complex systems, researchers to understand computational pipelines and founders to make technically and financially informed decisions.

It should work alongside their existing AI, rather than requiring them to purchase another subscription.

It should maximize their existing hardware, infrastructure, software, tools, budget and knowledge.

It should help them understand:

- What they intended.
- What they built.
- How it works.
- What is missing.
- Whether it is reliable.
- Whether it is secure.
- Whether the code is maintainable.
- Whether the architecture is appropriate.
- Where their money goes.
- Whether there is a better approach.
- What should change as technology evolves.
- What evidence supports every important conclusion.

Do not build merely a visualization of code.

Build an open, evidence-backed representation of computational systems that connects human vision, software implementation, engineering knowledge, available resources and continuous improvement.

REVIM — Revisual Mapping Intelligence.

Understand your system.

Complete your vision.

Maximize your resources.

Continuously improve.

Begin with the repository audit, research and complete interactive master artifact. Then execute the first validated implementation milestone.
