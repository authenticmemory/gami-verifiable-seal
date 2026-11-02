# Testing rules

How this project's checks are written, and why. Adapted from `gami-app/specs/testing.md`, whose rules
came from the same failure recurring across phases: **a test coupled to state someone else can
legitimately change.** In none of those cases was the code wrong; the tests were.

## Where checks live

| Kind | Location | Runs against | Command |
|---|---|---|---|
| Typecheck | whole repository | nothing | `npm run typecheck` (judged by **exit code**) |
| Unit | `tests/unit/*.test.ts` | pure functions only, no network, no database | `npm run test:unit` |
| Integration | `tests/integration/*.test.ts` | the running service and the disposable Postgres from `docker-compose.yml` | `npm run test:integration` |
| Browser | `examples/` pages, by hand or a scripted browser | a real page on another origin | per phase validation |

## Rules

1. **A test owns its fixtures.** It inserts the institutions and records it needs and deletes them in
   a `finally`. The service is read-only; the *test* writes through its own connection with a
   separate, writable role.
2. **Never point integration tests at a shared or production database.** The suite refuses to run
   unless `TEST_DATABASE_URL` names a database on `localhost` or the compose service. A seal test that
   inserts rows into GAMI's real database is an incident.
3. **Scope every query to the fixture.** Fixture rows use ids and hashes generated per test run.
4. **Never rely on a default you also control.** Set `NODE_ENV` explicitly, and take the cache TTL
   and re-check interval from their exported constants, in tests that depend on them.
5. **Judge commands by exit code**, not by reading output. A typecheck that prints errors and exits 0
   through a pipe is a pass nobody earned.
6. **Assert the whole response, not just the status.** For this service the headers (`Access-Control-Allow-Origin`,
   `Vary`, `Cache-Control`) and the absence of a body are the contract as much as the status code.
7. **Every "renders nothing" case is a test.** The seal's main job on a bad day is to stay silent; the
   silent paths are the ones that regress unnoticed.
8. **Time-dependent behaviour uses an injected clock.** Cache TTLs and the rate-limit window are not
   tested with `sleep`.

## What tests cannot catch

Recorded so no phase claims them as passed:

- How the seal looks on a real collection page, at narrow widths, next to real media.
- Whether the German reads naturally. Needs a native speaker.
- A host page whose Content Security Policy blocks our script or our API. That is the institution's
  configuration; the deploy notes say what to allow.
- Behaviour behind the production reverse proxy (forwarded IPs, TLS). Checked once on the server and
  recorded in the phase's validation, with the date.
