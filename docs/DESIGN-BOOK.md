# Revim design book

Status: implemented and viewed in VS Code 1.150.0 in dark, light and high contrast themes. User comprehension remains an acceptance gate. Identity authority: all five supplied images in `assets/references/`, inspected 2026-12-26.

## Identity and source interpretation

The brand sheet establishes a curious orange cat in a tan, open cardboard box. Oversized round green eyes dominate the face, with narrow black vertical pupils, a cream muzzle, two forehead stripes, triangular ears and uneven ink contours. Never substitute a generic cat. The wordmark is soft and rounded; engineering UI typography remains neutral and compact.

The illustrated document badge is a large branding illustration, not the 16px native file symbol. The grey mascot demonstrates monochrome reproduction. The grey graph glyph defines the open cat-head contour, two ears and a central ring branching to two lower rings. The orange reference establishes a color variant; its glow is deliberately excluded as required by the brief. Small glyphs use identical geometry across theme variants. No raster is embedded in SVG icons.

The references were generated with ChatGPT, as stated by the maintainer on 2026-12-26, and the manifest says so. Do not credit an illustrator, and do not claim that the mascot was drawn by hand. See [LICENSING.md](LICENSING.md#artwork). The repository's existing Apache-2.0 code license is unchanged.

## Tokens and typography

Use VS Code theme variables for foreground, background, borders, focus, controls and errors. Fallback charcoal #181A1F, grey #A1A1AA, cream #FFF1DC. Orange #F97316 identifies Revim and selected interactions; darker orange is required on light surfaces. Green #58B957 signals feature identity, never verification by color alone. Source, service, data and event colors follow the reference sheet's mint, cyan, gold and amber families.

Use the host UI font at 12–14px with 1.4–1.5 line height. Titles 13px semibold; labels 11px, never uppercase. Spacing scale: 4, 8, 12, 16, 24, 32px. Node width 264px.

Text stays readable at every zoom. Below 74% a card becomes a title and a short summary whose size on screen does not shrink. Below 42% only the title remains. A view never opens below 38%. No oversized dashboard cards, decorative gradients, glow or glass panels.

## Graph grammar

Default to capability groups. Directory and filename classifications must say inferred. Double-click or Enter enters a group; breadcrumbs return to parents. Preserve viewport per scope. Containment is hierarchy; dependencies are directed wires. Node header has a semantic icon and title, followed by a category, certainty label, optional collapsed description, child count and ports. Pin sides convey input/output direction; edge labels name the relationship. Source imports establish syntax, not runtime execution.

Show edge evidence in the inspector. Never animate static edges as observed traffic. Avoid displaying every source file at root. Layout is stable across reanalysis. Arranging is a command (`A`), never a side effect. Consumers sit to the left of what they depend on. Wires go around cards they do not belong to and share lanes. Solid means recorded, dashed means inferred, dotted means planned. Wires to external packages are faint until hovered. Neighbours outside the current group appear as pills at the edge.

## Inspector and interaction

Inspector is independently hidden and resized; descriptions are individually collapsible. Persist preferences in host view state. Text and source details are on demand. Keep source preview below purpose and evidence. Use native buttons, details/summary, visible focus and accessible labels. I toggles inspector when focus is outside inputs. Enter explores a group; Escape returns. Keep toolbar actions reachable by Tab. Dragging is supplementary to inspection and navigation.

History lists up to 30 snapshots, kept between sessions in VS Code, and highlights affected nodes. It is not Git history or source restore. Imported explanations are explicit, untrusted, validated visual steps; no execution or provider account is necessary.

## Vision panel

A flag in the toolbar opens it (`V`). The number on the flag counts requirements that are not confirmed. Order: the goal, a count per state, the requirements with the most urgent first, then a form to add one.

- States use a word and an outline, never colour alone. "Confirmed" is the only green one.
- "It works" appears only when code is linked. "It fails" always appears.
- Never show a percentage or a progress bar.
- A card on the map shows a flag with the number of its requirements. The flag stays visible when zoomed out only while something is unconfirmed.
- Typing survives live updates. Selecting a part keeps the panel open, so the part can be linked.

## Motion and responsive behavior

Only brief state changes and focus transitions; honor `prefers-reduced-motion: reduce`. Mascot is reserved for welcome/status, not repeated on every node. At narrow widths prioritize canvas and hide the inspector through its control. Inspector must never make canvas negative-width. Toolbars can wrap. Preserve text zoom and host theme compatibility.

## What exists

| Asset | Files | State |
|---|---|---|
| File and Activity Bar symbol | 3 variants | In use |
| Node icons | 19 | In use |
| Control icons | 28 | In use |
| Mascot | 7 states | 6 in use. "Success" waits for a place |
| Logo, wordmark, one-colour symbol, Marketplace icon, banners | 11 | In use or ready |
| References | 5 images | Kept for comparison, not shipped |

[assets/manifest.json](../assets/manifest.json) lists all 75 files with source and terms, and the [catalog](../assets/catalog/index.html) shows them. There are no animation files, because nothing in the product needs one.

## Asset quality gates

Inspect glyphs at 16, 20, 24, 32px on dark and light surfaces and in the application. Inspect raster edges at intended display dimensions. All assets appear in the local catalog with source/license/status. Generated variants require visual comparison against the supplied anatomy. A file's existence alone does not establish production acceptance. Pending states must be labeled pending rather than substituted.

## Comprehension study (not yet conducted)

Use a counterbalanced source-only, dependency-graph and Revim comparison with novice and experienced participants. Tasks: identify feature, locate implementation evidence, explain dependency, identify changed component, distinguish inferred from verified. Record correctness, completion time, perceived effort and confidence calibration. No claim of improved comprehension until measured.
