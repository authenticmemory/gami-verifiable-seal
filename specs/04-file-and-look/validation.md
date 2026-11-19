# Phase 04: File address and look, validation

A scorecard, as in phase 03. Outcome column: `pass` / `fail` / `not run`, with where it was run.

## Automated

| # | Check | How | Outcome |
|---|---|---|---|
| A1 | Typecheck clean | `npm run typecheck`, by exit code | pass (uncommitted, `feat/04-file-and-look`, 2026-11-14) |
| A2 | Unit and integration suites green | `npm run test:unit`, `npm run test:integration` against `postgres:18-alpine` with `db/` | pass (same): unit 81/81, integration 68/68 |
| A3 | Served script within the budget, placeholder once | `script.test.ts`, `badge-script.test.ts` | pass (same): 19.4 KB, 9.3 KB gzip |

## Browser, a page on a second origin against the running service

`http://localhost:8099` with the fixture, `localhost` added to institution 1's `embed_domains` in the
disposable database only. The page sets hostile styles (`a { color: red !important }`,
`span { border: 2px solid red }`).

| # | Check | How | Outcome |
|---|---|---|---|
| B1 | `data-file-url` https → seal, link `/r/<hex>?src=<url>` | screenshot; link, `lang` and aria read through the test-page hook that opens shadow roots | pass (Firefox 160 headless, 2026-11-14) |
| B2 | No `data-file-url`, or `http:` → no request, no element | service log: 4 lookups for 6 tags | pass (same) |
| B3 | Unsigned record → `204`, no element | service log, screenshot | pass (same) |
| B4 | `data-lang="de"` → "Verifizierbare Datei · Prüfen" | screenshot | pass (same) |
| B5 | `data-theme="dark"` → white mark and label, light-blue action | screenshot | pass (same) |
| B6 | Inter reaches the closed shadow root | fallback set to `serif` in a test copy; the seal still renders in Inter | pass (Firefox only) |
| B7 | Hostile page styles do not reach the seal | screenshot | pass (Firefox) |
| B8 | Chrome and Safari: B1, B4 to B7 | by hand | not run. **Not a pass** |

## People

| # | Check | How | Outcome |
|---|---|---|---|
| P1 | The look next to real media at 320 px, 768 px and desktop | screenshots | not run |
| P2 | Keyboard: Tab reaches the seal, focus ring visible, Enter opens the verifier | by hand | not run |
| P3 | Reduced motion: no entrance, no breathing | OS setting, by hand | not run (headless runs used reduced motion, so the static state is seen; the animation itself only in a normal browser) |
| P4 | German wording | Pablo | agreed for the website 2026-10-16 |
