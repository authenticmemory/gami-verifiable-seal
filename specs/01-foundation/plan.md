# Phase 01 — Foundation: plan

**Status:** specified 2026-10-22. Branch `feat/01-foundation` off `dev`.

## Approach

Build the empty service first and prove the properties that are expensive to retrofit: it is
read-only, it refuses bad config, it behaves the same under `docker compose` as under `npm run dev`,
and it stops cleanly. No seal logic, so every check in this phase is about the platform, and a failure
cannot be confused with a lookup bug.

## Why the phase stops here

The lookup is where every product decision lives (validity, website check, status codes). Mixing it
into the scaffold would make phase 01's validation half about infrastructure and half about rules,
and neither half would be finished.

## What must not break

Nothing exists yet. gami-app is untouched by this phase: the service only reads its schema, and only
through a disposable copy of that schema locally.

---

## Task groups

Committed one group at a time.

### 1. Project skeleton

1. `package.json` with exact pins (R12), `tsconfig.json` (`strict`, ESM, `NodeNext`, `outDir: dist`).
2. `.gitignore`, `.dockerignore`, `.env.example` listing every variable with a comment.
3. Layout:
   ```
   src/
     server.ts        entry: load config, create app, listen, handle signals
     app.ts           builds the Hono app from its dependencies (config, db) so tests can build one
     config.ts        reads and validates env, returns a frozen object (R2, R3)
     db.ts            pg pool, read-only session setting, timeouts (R4, R5)
     log.ts           JSON line logger and request logging middleware (R9)
     routes/health.ts /healthz (R6)
   tests/unit/
   tests/integration/
   db/01-fixture-schema.sql, db/02-fixture-seed.sql, db/03-readonly-role.sh
   ```

### 2. Config

1. Parse and validate (R2). Return a frozen object; export a redacting formatter for the start line (R3).
2. Unit tests for every refusal and every default.

### 3. Database

1. Pool with `max: 10`, `connectionTimeoutMillis: 2000`, `statement_timeout: 2000`, and
   `options: '-c default_transaction_read_only=on'` (R4, R5).
2. Pool errors are logged, never thrown to the process (an idle client dropping must not crash it).
3. Integration test: a `CREATE TEMP TABLE` / `INSERT` through the pool fails with SQLSTATE `25006`.

### 4. HTTP

1. `app.ts` with `/healthz` and a catch-all `404` with an empty body (R1, R6).
2. Request logging middleware (R9).
3. `server.ts`: listen, and on `SIGTERM`/`SIGINT` close the server, then the pool, with a 10 s
   deadline (R8).

### 5. Docker

1. Multi-stage `Dockerfile` (R10), non-root user, Node-based `HEALTHCHECK`.
2. `docker-compose.yml`: `postgres:18-alpine` with the fixture schema, seed and an init script that
   creates `gami_seal_ro` with the column grants from the contract file (R11); the service depends on
   Postgres being healthy and connects as that role.
3. Fixture seed: two institutions (one with `embed_domains`, one with `NULL`), records in each status,
   one record with a `memarc_file_id`, two institutions anchoring the same hash. Phase 02 extends it.

### 6. Docs

README: what the service is (one paragraph, linking `specs/mission.md`), running it with Docker, running
it with `npm run dev`, the environment table, the scripts.

---

## Decisions taken at plan time

**No ORM, no migration tool.** The service owns no schema. A migration tool here would invite someone
to "fix" gami-app's tables from the wrong repository. Plain parameterised SQL in one module.

**The fixture schema is a copy, labelled as one.** It drifts if gami-app changes, which is the same
coupling the [decision](../decisions.md#standalone-service-reading-gamis-database-directly)
accepts; the contract file is where the drift is caught.

**`/healthz` checks the database.** A seal service that cannot reach its database answers `204` to
every page, which looks healthy from outside and is not. Docker and the reverse proxy should see it.
Reversed if the database is shared with gami-app and a database outage starts restarting this
container in a loop; then split liveness (process) from readiness (database).

**No lint tool in this phase.** `tsc --strict` is the gate. Adding a linter is a dependency decision
for a later phase if review shows the need.
