# Phase 03 — Badge & delivery: validation

A scorecard. Every row says how it is checked. A row that cannot be run is recorded as **not a pass**.
Outcome column: `pass` / `fail` / `not run`, with the commit (or, for server rows, the date) it was run at.

## Automated — serving

| # | Check | How | Outcome |
|---|---|---|---|
| A1 | Typecheck clean | `npm run typecheck`, by exit code | not run |
| A2 | Phase 01 and 02 suites still green | `npm test` | not run |
| A3 | `/badge.js` headers exactly as R12 | integration | not run |
| A4 | `If-None-Match` with the current `ETag` → `304`, empty body | integration | not run |
| A5 | Served script contains the configured URL once, no placeholder, ≤ 12 KB | integration | not run |
| A6 | Startup refused: `VERIFIER_BASE_URL` missing, `http:` with `NODE_ENV=production`, trailing slash, query, placeholder missing from the file | integration, one per case | not run |
| A7 | API responses carry `Cross-Origin-Resource-Policy: cross-origin` and `nosniff` | integration, every R14 row from phase 02 | not run |
| A8 | Only R6 and R7 differ from gami-app's `badge.js` | `diff` against `gami-app@ff7ff3e:gami-webapp/public/badge.js`, attached to the PR | not run |

## Automated — script behaviour in a browser

Run against `examples/` pages served from a second origin, with the compose stack and fixture.

| # | Check | How | Outcome |
|---|---|---|---|
| B1 | Allowed origin + valid hash → one seal directly after its tag | count seal hosts; check `previousSibling` is the tag | not run |
| B2 | File id only → seal links to the record's hash | read the link from the shadow root (test hook below) | not run |
| B3 | Several tags on one page → one seal each, none duplicated | count | not run |
| B4 | No record / not-allowed origin / `400` / `429` / API down → no element, no console message | console listener records zero messages from our origin | not run |
| B5 | `data-archival-id` only → no request at all | network log | not run |
| B6 | `data-file-url` https → `?src=` on the link and absent from the API request; `http:` or garbage → no `src` | network log + link | not run |
| B7 | Request sends no cookies and no `Referer` | network log | not run |
| B8 | `de`, `de-DE`, `DE` → German texts and `lang="de"`; `fr`, `constructor`, `__proto__`, absent → English | one page per value | not run |
| B9 | Host page CSS (`* { all: unset }`, `a { color: red }`) does not change the seal | computed style inside the shadow root | not run |
| B10 | Link opens in a new tab with `rel="noopener"` | attribute check | not run |

The shadow root is closed, so tests reach it through the browser's DevTools protocol (Playwright can),
never through a hook added to the shipped script.

## People, on a real page

| # | Check | How | Outcome |
|---|---|---|---|
| S1 | Production: `/healthz` 200 through Caddy on the seal host, over TLS | `curl` on the server, date recorded | not run |
| S2 | Production: a real record shows on the pilot website (`memorial-archives.international`, once listed) and nowhere else | open the page; open a copy of the tag on another site | not run |
| S3 | Production: the forwarded client IP is the visitor's, not Caddy's | one request with a known IP, the rate-limit key read from a debug log line, then the line removed | not run |
| S4 | German wording read and accepted by a native speaker | name and date recorded here | not run |
| S5 | The seal looked at next to real media at 320 px, 768 px and desktop widths; nothing overflows, "Check →" visible | screenshots attached to the PR | not run |
| S6 | Keyboard: Tab reaches the seal, focus ring visible, Enter opens the verifier | by hand | not run |

## Not validated in this phase

- Host pages with a strict Content Security Policy that does not allow the seal host. The institution's
  configuration; `DEPLOY.md` says what to allow.
- Existing embeds pointing at the verifier host (roadmap open question 2).
- Browsers without Shadow DOM: the fallback path is kept from gami-app and not tested.
