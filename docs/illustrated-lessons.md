# Illustrated lessons (optional preview)

Save [the single HTML file](illustrated-lessons.html) locally and open it in a modern browser with Web Crypto. It runs offline, with a two-step lesson on [TOMO’s checker](https://github.com/medevilunknown/TOMO/blob/20c1b0fdba866d2248e541c054ceec6f706a8d6eb74dc7462e131ea2e5b84ec2/src/tomo/harness.py#L358-L375). Open the source panel, predict the outcome, then reveal the answer. The receipt and magnifier represent the reported information and its inspection. They do not mark a passing test.

## Make a lesson

1. Use the normal REVIM map to explore a feature and check its callers. Select one confirmed relationship at a time. A dependency graph shows structure. To describe execution, inspect the actual branch and attach a matching trace for claims about a run.
2. Keep the original map unchanged. Give TOMO's Annotated Codebase skill the authorized evidence and exact relationship IDs. Ask for a separate tomo.lesson/1 file. Use a local digest of the saved map bytes, for example with Node from the map folder.

```sh
node -e "console.log(require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync('architecture.revim')).digest('hex'))"
```

3. In the viewer, choose both local files. A change in whitespace also changes the fingerprint. Recheck the evidence and regenerate the lesson when the map changes. Check source revisions separately. The map can be stale relative to the repository.

The JSON has format, project (exact project.name), mapSha256 and 1–100 steps. Each step needs edge (relationship ID), source, target, kind, claim, citation, question and answer. The first four must match the map. The other fields are plain text. Each edge needs confirmed certainty and nonempty legacy evidence strings or resolved evidenceRefs. Keep hypotheses in prose. A digest binds the files together but cannot verify their author or the truth of a claim.

This is a teaching companion. The editor, file format, analyzer, existing export and MCP stay unchanged. For native navigation use revim_show when connected. The viewer neither edits nor connects to the editor. Use the main map for branching exploration and this view for a short ordered lesson. Pair a before and after lesson with two different snapshots when describing changes.

Run `node --test scripts/illustrated-lessons.test.mjs` to exercise the inline logic with a minimal DOM.

Editorial inspiration — [Ian Xiaohei Illustrations](https://github.com/helloianneo/ian-xiaohei-illustrations) by Ian, © 2026 Ian ([MIT and notice](https://github.com/helloianneo/ian-xiaohei-illustrations/blob/main/NOTICE.md)). The artwork, markup and examples here are original.

## Native playback

Open **Preview REVIM playback JSON** to inspect the [visual explanation protocol](../specifications/explanation-protocol-v1.md) projection. It focuses the endpoints, highlights the relationship, shows its evidence and annotates the target with the prediction. Answers remain in the study view. The projection uses existing evidence IDs and fixed actions. Legacy strings alone cannot support a confirmed protocol step. Validate with validateExplanation(payload, document) on the current map before using revim_show. Nothing is sent automatically.
