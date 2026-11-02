# Phase 03 — Badge & delivery: validation

A scorecard. Every row says how it is checked. A row that cannot be run is recorded as **not a pass**.
Outcome column: `pass` / `fail` / `not run`, with the commit (or, for server rows, the date) it was run at.

## Automated — serving

| # | Check | How | Outcome |
|---|---|---|---|
| A1 | Typecheck clean | `npm run typecheck`, by exit code | pass (uncommitted, `feat/03-badge-delivery`) |
| A2 | Phase 01 and 02 suites still green | `npm test` | pass (uncommitted, `feat/03-badge-delivery`): unit 83/83, integration 65/65 overall |
| A3 | `/badge.js` headers exactly as R12 | integration | pass (uncommitted, `feat/03-badge-delivery`): `script.test.ts` against the real process |
| A4 | `If-None-Match` with the current `ETag` → `304`, empty body | integration | pass (uncommitted, `feat/03-badge-delivery`): `"tag"`, `W/"tag"`, a list, and `*`; stale tag → 200 |
| A5 | Served script contains the configured URL once, no placeholder, ≤ 12 KB | integration | pass (uncommitted, `feat/03-badge-delivery`): `script.test.ts`, `badge-script.test.ts`; 10.1 KB served |
| A6 | Startup refused: `VERIFIER_BASE_URL` missing, `http:` with `NODE_ENV=production`, trailing slash, query, placeholder missing from the file | integration, one per case | pass (uncommitted, `feat/03-badge-delivery`): unit for every rule incl. placeholder missing/doubled; process-level for missing, `http:` in production, trailing slash, query |
| A7 | API responses carry `Cross-Origin-Resource-Policy: cross-origin` and `nosniff` | integration, every R14 row from phase 02 | pass (uncommitted, `feat/03-badge-delivery`): asserted on every API response in `badge.test.ts` |
| A8 | Only R6 and R7 differ from gami-app's `badge.js` | `diff` against `gami-app@ff7ff3e:gami-webapp/public/badge.js`, attached to the PR | pass (uncommitted, `feat/03-badge-delivery`): `diff` shows only R6, R7 and the R3, R8 amendments, plus comments |

## Automated — script behaviour in a browser

Run against `examples/` pages served from a second origin, with the compose stack and fixture.

| # | Check | How | Outcome |
|---|---|---|---|
| B1 | Allowed origin + valid hash → one seal directly after its tag | count seal hosts; check `previousSibling` is the tag | pass (uncommitted, `feat/03-badge-delivery`) by hand, built-in browser, `examples/index.html` |
| B2 | Removed 2026-10-23 with `data-file-id` (file id only → link to the record's hash) | | |
| B3 | Several tags on one page → one seal each, none duplicated | count | pass (uncommitted, `feat/03-badge-delivery`) by hand: 12 tags, 12 results, none doubled |
| B4 | No record / not-allowed origin / `400` / `429` / API down → no element, no console message | console listener records zero messages from our origin | pass (uncommitted, `feat/03-badge-delivery`) by hand: unknown, unsigned, inconsistent, malformed → nothing; fresh tab console: no messages (after the R3 amendment; before it, the malformed hash printed a 400) |
| B5 | `data-archival-id` only → no request at all | network log | pass (uncommitted, `feat/03-badge-delivery`) by hand: no request for the `data-archival-id` tag, nor for the malformed hash |
| B6 | `data-file-url` https → `?src=` on the link and absent from the API request; `http:` or garbage → no `src` | network log + link | pass (uncommitted, `feat/03-badge-delivery`) by hand: https URL on the link as `?src=`, absent from the API query; `http:` dropped |
| B7 | Request sends no cookies and no `Referer` | network log | not run: the built-in browser's network log does not show request headers; the code sets `credentials: "omit"` and `referrerPolicy: "no-referrer"`. **Not a pass** |
| B8 | `de`, `de-DE`, `DE` → German texts and `lang="de"`; `fr`, `constructor`, `__proto__`, absent → English | one page per value | pass (uncommitted, `feat/03-badge-delivery`) by hand: `de`, `de-DE`, `DE` German with `lang="de"`; `constructor`, `__proto__`, absent → English |
| B9 | Host page CSS (`* { all: unset }`, `a { color: red }`) does not change the seal | computed style inside the shadow root | pass (uncommitted, `feat/03-badge-delivery`) by hand: page `* {font}`, `a {color: red !important}`, `span {border}` → seal unchanged, host has no border (after the R8 amendment) |
| B10 | Link opens in a new tab with `rel="noopener"` | attribute check | pass (uncommitted, `feat/03-badge-delivery`) by hand |

The shadow root is closed, so tests reach it through the browser's DevTools protocol (Playwright can)
or a hook in the **test page** that forces shadow roots open before the script runs; never through a
hook in the shipped script. The 2026-10-22 run used the test-page hook.

## People, on a real page

| # | Check | How | Outcome |
|---|---|---|---|
| S1 | Production: `/healthz` 200 through Caddy on the seal host, over TLS | `curl` on the server, date recorded | not run |
| S2 | Production: a real record shows on the pilot website (`memorial-archives.international`, once listed) and nowhere else | open the page; open a copy of the tag on another site | not run |
| S3 | Production: the forwarded client IP is the visitor's, not Caddy's | one request with a known IP, the rate-limit key read from a debug log line, then the line removed | not run |
| S4 | German wording read and accepted by a native speaker | name and date recorded here | not run |
| S5 | The seal looked at next to real media at 320 px, 768 px and desktop widths; nothing overflows, "Check →" visible | screenshots attached to the PR | partial: 375 px and desktop looked at on the example page (placeholder media), label truncates and "Prüfen →" stays visible at 220 px; 320 and 768 px and real media not yet. **Not a pass** |
| S6 | Keyboard: Tab reaches the seal, focus ring visible, Enter opens the verifier | by hand | not run |
| S7 | Kill switch (R18a): upstream down gives `/badge.js` 200 empty `no-store`, lookup 204 with CORS `*`, `/healthz` 502 | `curl` against `caddy:2-alpine` (v2.11.7) with no upstream; production check with the container stopped | partial (uncommitted, `dev`): local Caddy run passes all three; production not yet |

## Not validated in this phase

- Host pages with a strict Content Security Policy that does not allow the seal host. The institution's
  configuration; `DEPLOY.md` says what to allow.
- Existing embeds pointing at the verifier host (roadmap open question 2).
- Browsers without Shadow DOM: the fallback path is kept from gami-app and not tested.
