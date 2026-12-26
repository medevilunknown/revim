# Contributing

## Setup

```sh
npm install
npm run check
```

Use Node.js 20 or newer. Keep changes focused and add a regression test for
behavior that is not already covered. Changes to the canvas also need a look in VS Code
(`F5`) in a dark and a light theme, and a run of
`npm run test:host`, which drives a real VS Code window. `docs/EXTENDING.md` covers icons, kinds and hosts.

## Pull requests

- Document meaningful architecture decisions.
- After changing a document, a map or an icon, run `npm run docs` so that
  `docs/REVIM-MASTER-ARTIFACT.html` stays in step. CI fails if it does not.
- Do not add code that sends project content anywhere without the consent step in `ai.ts`.
- Run build and tests before submission.
- Update the development record when a milestone changes.
