# Phase 04: File address and look, plan

**Status:** proposed 2026-11-14. Branch `feat/04-file-and-look` off `dev`. The verifier half is a
separate PR in gami-app.

## Approach

Change `public/badge.js` only, and only where [requirements](requirements.md) R1 to R6 say. The API,
the database contract and the deploy files stay as they are. The size budget (phase 03 R13) moves to
24 KB for the inlined font, in `src/lib/badge-script.ts` and the integration test that pins it.

The proposal was first drawn as a page on the website side (`docs/mockup/seal-v1/` in the website
repository), then applied to this file with a script, so the diff against `stage` stays readable:
`badge.diff` there shows it with the font payload elided.

## What must not break

- Phase 02's answers and phase 03's isolation, request and link rules (R2, R3, R5 to R8, R10).
- The placeholder occurs exactly once (phase 03 R7): the new code never names it.

## Order

1. The script (R1 to R6), budget (R7).
2. `npm run typecheck`, unit and integration suites against the compose Postgres.
3. A page on a second origin against the running service (validation B rows).
4. People rows: Chrome and Safari, phones, the German wording.
