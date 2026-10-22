# Phase 01 — Foundation: validation

A scorecard. Every row says how it is checked. A row that cannot be run is recorded as **not a pass**,
never quietly dropped. Outcome column: `pass` / `fail` / `not run`, with the commit it was run at.

## Automated

| # | Check | How | Outcome |
|---|---|---|---|
| A1 | Typecheck clean | `npm run typecheck`, judged by **exit code** | not run |
| A2 | Missing `DATABASE_URL` refuses to start | unit test on `config.ts`; and `docker run` without it exits non-zero with a line naming the variable | not run |
| A3 | Malformed `DATABASE_URL`, `PORT`, boolean values each refuse | unit tests, one per variable | not run |
| A4 | Defaults applied when optional variables are absent | unit test asserts every default explicitly ([`testing.md`](../testing.md) rule 4) | not run |
| A5 | Password redacted in the start line | unit test on the formatter; integration: start the service and assert the password string is absent from stdout | not run |
| A6 | Writes through the pool fail | integration: `CREATE TEMP TABLE` and an `INSERT` into `gprs` both fail, SQLSTATE `25006` | not run |
| A7 | The compose role cannot read outside the contract | integration: `SELECT * FROM gprs` and `SELECT name FROM institutions` as `gami_seal_ro` fail with a permission error | not run |
| A8 | `/healthz` 200 with the database up | integration: status, body `{"status":"ok"}`, `Cache-Control: no-store` | not run |
| A9 | `/healthz` 503 with the database down | integration: stop the compose Postgres; status 503, body `{"status":"unavailable"}`, response within 3 s | not run |
| A10 | Starts with the database down, recovers | start the service with Postgres stopped; it stays up; start Postgres; `/healthz` turns 200 without a restart | not run |
| A11 | Unknown paths are 404 with an empty body | integration on `/`, `/badge.js`, `/api/public/badge` (not routed until later phases) | not run |
| A12 | Clean shutdown | `docker compose stop seal` exits 0 in under 10 s; the log shows the pool closing | not run |
| A13 | One JSON log line per request, no query string | integration: request `/healthz?x=secret`; the log line parses as JSON and does not contain `secret` | not run |

## Image

| # | Check | How | Outcome |
|---|---|---|---|
| I1 | Builds from a clean checkout with `npm ci` | `docker build .` on a fresh clone | not run |
| I2 | Runs as non-root | `docker run --rm <image> id -u` is not `0` | not run |
| I3 | Docker reports healthy | `docker compose up`; `docker inspect` shows `healthy` | not run |
| I4 | No dev dependencies or sources in the runtime stage | list `/app`: only `dist/`, `node_modules/`, `package.json`; `typescript` absent from `node_modules` | not run |
| I5 | Every dependency pinned exactly, lockfile committed | no `^` or `~` in `package.json`; `package-lock.json` tracked | not run |

## Not validated in this phase

- Anything about the seal: no lookup exists yet.
- Behaviour on the production server and its network: phase 03, with the date it was checked.
