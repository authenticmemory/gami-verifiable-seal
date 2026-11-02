# Phase 01 — Foundation: validation

A scorecard. Every row says how it is checked. A row that cannot be run is recorded as **not a pass**,
never quietly dropped. Outcome column: `pass` / `fail` / `not run`, with the commit it was run at.

## Automated

| # | Check | How | Outcome |
|---|---|---|---|
| A1 | Typecheck clean | `npm run typecheck`, judged by **exit code** | pass `4c6e56d` |
| A2 | Missing `DATABASE_URL` refuses to start | unit test on `config.ts`; and `docker run` without it exits non-zero with a line naming the variable | pass `4c6e56d`: `config.test.ts`; `process.test.ts` (child exits non-zero, line names `DATABASE_URL`); `docker run` without it exits 1 with the same line |
| A3 | Malformed `DATABASE_URL`, `PORT`, boolean values each refuse | unit tests, one per variable | pass `4c6e56d`: 10 refusal cases in `config.test.ts` |
| A4 | Defaults applied when optional variables are absent | unit test asserts every default explicitly ([`testing.md`](../testing.md) rule 4) | pass `4c6e56d` |
| A5 | Password redacted in the start line | unit test on the formatter; integration: start the service and assert the password string is absent from stdout | pass `4c6e56d`: `config.test.ts` and `process.test.ts` |
| A6 | Writes through the pool fail | integration: `CREATE TEMP TABLE` and an `INSERT` into `gprs` both fail, SQLSTATE `25006` | pass `4c6e56d`: `database.test.ts`, through the pool with **both** the owner and the read-only role |
| A7 | The compose role cannot read outside the contract | integration: `SELECT * FROM gprs` and `SELECT name FROM institutions` as `gami_seal_ro` fail with a permission error | pass `4c6e56d`: `database.test.ts` (also `filename`, `preview_hosts`); SQLSTATE `42501` |
| A8 | `/healthz` 200 with the database up | integration: status, body `{"status":"ok"}`, `Cache-Control: no-store` | pass `4c6e56d`: `health.test.ts` |
| A9 | `/healthz` 503 with the database down | integration: stop the compose Postgres; status 503, body `{"status":"unavailable"}`, response within 3 s | pass `4c6e56d`: `health.test.ts`, database cut with a test TCP proxy instead of stopping the shared container; also a database that accepts and never answers → 503 in under 3 s |
| A10 | Starts with the database down, recovers | start the service with Postgres stopped; it stays up; start Postgres; `/healthz` turns 200 without a restart | pass `4c6e56d`: `process.test.ts` (real process, proxy down at boot, then up) and `health.test.ts` |
| A11 | Unknown paths are 404 with an empty body | integration on `/`, `/badge.js`, `/api/public/badge` (not routed until later phases) | pass `4c6e56d`: `health.test.ts`, plus `POST /healthz` |
| A12 | Clean shutdown | `docker compose stop seal` exits 0 in under 10 s; the log shows the pool closing | pass `4c6e56d`: `process.test.ts` for SIGTERM and SIGINT with a keep-alive connection open; `docker compose stop seal` exited 0 in under 1 s, log shows `database pool closed` |
| A13 | One JSON log line per request, no query string | integration: request `/healthz?x=secret`; the log line parses as JSON and does not contain `secret` | pass `4c6e56d`: `process.test.ts` checks the exact key set |

## Image

| # | Check | How | Outcome |
|---|---|---|---|
| I1 | Builds from a clean checkout with `npm ci` | `docker build .` on a fresh clone | pass `4c6e56d`: fresh `git clone` → `docker build` |
| I2 | Runs as non-root | `docker run --rm <image> id -u` is not `0` | pass `4c6e56d`: uid 1000 (`node`) |
| I3 | Docker reports healthy | `docker compose up`; `docker inspect` shows `healthy` | pass `4c6e56d`: `healthy` within one interval |
| I4 | No dev dependencies or sources in the runtime stage | list `/app`: only `dist/`, `node_modules/`, `package.json`; `typescript` absent from `node_modules` | pass `4c6e56d`: `/app` holds `dist`, `node_modules`, `package.json`; no `typescript`, `tsx`, `@types`, `@esbuild` (empty scope folders npm leaves are pruned in the Dockerfile). Image 166 MB |
| I5 | Every dependency pinned exactly, lockfile committed | no `^` or `~` in `package.json`; `package-lock.json` tracked | pass `4c6e56d` |

Run on 2026-10-22, macOS, Docker 27.4, local Node 25 for the test runner (the image runs Node 22).
`npm run typecheck` exit 0; `npm run test:unit` 19/19; `npm run test:integration` 24/24.

## Not validated in this phase

- Anything about the seal: no lookup exists yet.
- Behaviour on the production server and its network: phase 03, with the date it was checked.
