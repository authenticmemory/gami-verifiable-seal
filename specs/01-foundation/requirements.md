# Phase 01 — Foundation: requirements

**Ends with:** a Docker image that boots, refuses a bad configuration, connects to Postgres read-only,
answers `GET /healthz`, and shuts down cleanly. No seal logic yet.

Scope set on 2026-10-22: Hono + Node + `pg`, Docker, `DATABASE_URL` from the environment, likely the
same server as gami-app on a shared Docker network. Evidence in [`validation.md`](validation.md).

---

## Positions

**Read-only is a property of the connection, not of the code.** Nothing in this service needs to
write, so nothing should be able to. Two independent layers, because either one alone can be
misconfigured without anyone noticing: the connection forces read-only transactions, and the
production role has `SELECT` on named columns only.

**A bad configuration fails at startup, never at the first request.** The first request to a
misconfigured seal comes from a stranger's page, where a failure is silent by design (mission rule 4).
Silent on the host page is right; silent in our logs is not. So the process refuses to start.

---

## Requirements

**R1 — One process, one port.** A single Node process serves HTTP on `PORT` (default `3000`). In this
phase it serves `GET /healthz` only; every other path is `404` with an empty body. Later phases add
routes; none is stubbed here.

**R2 — Configuration is read once, validated, and frozen.** At startup the service reads the variables
in [`tech-stack.md`](../tech-stack.md#environment-variables) and refuses to start, with one line naming
the variable and the problem, when:
- `DATABASE_URL` is missing or is not a `postgres://` / `postgresql://` URL;
- `PORT` is not an integer from 1 to 65535;
- a boolean variable is anything other than `true` or `false`.
`VERIFIER_BASE_URL` is validated from phase 03. Unknown variables are ignored. The parsed config is a
frozen object passed to the parts that need it; nothing else reads `process.env`.

**R3 — Secrets never reach the logs.** The startup line logs the effective config with the
`DATABASE_URL` password replaced by `***`. No later log line includes the connection string.

**R4 — The database connection is read-only.** Every pooled connection sets
`default_transaction_read_only = on` at connect time. A write attempted through the pool fails with
Postgres's read-only error. Production also uses the column-scoped role in
[`reference/gami-app-contract.md`](../reference/gami-app-contract.md#read-only-database-role-for-the-operator-not-the-service).

**R5 — Database calls are bounded.** The pool has a small fixed size (10), a connect timeout (2 s) and
a `statement_timeout` (2 s). A slow or unreachable database produces an error within those bounds,
never a request that hangs. Phase 02 turns that error into a silent `204`.

**R6 — `/healthz` tells Docker whether the service can do its job.** `GET /healthz` runs `SELECT 1`.
Success: `200` with `{"status":"ok"}`. Failure or timeout: `503` with `{"status":"unavailable"}`. Both
`Cache-Control: no-store`. The body never includes error text, hostnames or versions.

**R7 — The service starts without the database.** If Postgres is down at boot, the process still
starts and `/healthz` reports `503` until it comes back. Startup does not crash-loop on a database
that is restarting alongside it.

**R8 — Clean shutdown.** On `SIGTERM` or `SIGINT` the service stops accepting connections, lets
in-flight requests finish, closes the pool and exits `0` within 10 seconds. Docker's stop must not need
`SIGKILL`.

**R9 — One log line per request, JSON to stdout.** Fields: time, method, path (no query string),
status, duration in ms. Errors log a message and stack. No request bodies, cookies or headers other
than those named.

**R10 — The image.** Multi-stage build on `node:22-alpine`: install with `npm ci` from the committed
lockfile, compile TypeScript, copy only `dist/`, production `node_modules` and `package.json` into the
runtime stage. Runs as a non-root user. `NODE_ENV=production`. A `HEALTHCHECK` calls `/healthz`
without adding curl or wget to the image (a Node one-liner).

**R11 — Local stack in one command.** `docker compose up` starts the service and a disposable
`postgres:18-alpine`. Postgres is initialised from `db/01-fixture-schema.sql` (the tables, columns and
indexes in the contract file, plus a few columns outside it so the grants can be shown to refuse
them, with a header saying it is a copy of gami-app's shape, not a migration),
`db/02-fixture-seed.sql` (sample institutions and records for trying the service by hand) and
`db/03-readonly-role.sh` (the read-only role with the contract's column grants). The service connects
as that role, exactly as in production.

**R12 — Dependencies are pinned and few.** Runtime: `hono`, `@hono/node-server`, `pg`. Dev:
`typescript`, `tsx`, `@types/node`, `@types/pg`. Exact versions, lockfile committed, recorded in
[`tech-stack.md`](../tech-stack.md).

**R13 — Scripts.** `npm run dev` (watch mode against the compose Postgres), `build`, `start`,
`typecheck`, `test:unit`, `test:integration`. Documented in the README with the `docker compose` flow.

---

## Not in this phase

The badge lookup, the website check, CORS, caching and rate limiting (02). `badge.js`, languages and
production compose (03). Any write to any database.
