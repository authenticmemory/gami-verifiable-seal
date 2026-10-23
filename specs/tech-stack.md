# Tech stack

Decided 2026-10-22. Versions installed in phase 01 on 2026-10-22, each the newest release at least two
weeks old at that date (a release younger than that has had no time to be noticed if it is bad).

## Shape

One small Node HTTP service with three routes:

| Route | Phase | Purpose |
|---|---|---|
| `GET /healthz` | 01 | Container health: process up and database reachable |
| `GET /api/public/badge` | 02 | The seal lookup |
| `GET /badge.js` | 03 | The embeddable script |

No frontend framework, no build step for `badge.js`, no ORM, no migrations. The service reads two
tables that gami-app owns (see [`reference/gami-app-contract.md`](reference/gami-app-contract.md)).

## Application

| | |
|---|---|
| Runtime | Node.js 22 LTS (same major as gami-app's image, `node:22-alpine`) |
| Language | TypeScript, `strict`, compiled with `tsc` to plain ESM JavaScript |
| HTTP | `hono` + `@hono/node-server` |
| Database | `pg` (node-postgres) with parameterised SQL, against GAMI's PostgreSQL 18 |
| Tests | `node:test` + `tsx`, the same runner gami-app uses |
| Container | Multi-stage Docker image on `node:22-alpine`, non-root |

The full runtime dependency list is three packages. Exact pins, from `package.json`:

| Package | Version | Kind |
|---|---|---|
| `hono` | 4.13.13 | runtime |
| `@hono/node-server` | 2.1.3 | runtime |
| `pg` | 8.23.1 | runtime |
| `typescript` | 6.0.3 (same major as gami-app; 7.0 was one day old) | dev |
| `tsx` | 4.23.15 | dev |
| `@types/node` | 22.20.5 (matches the Node 22 runtime) | dev |
| `@types/pg` | 8.23.1 | dev |

Config validation and logging are hand-written; they are each a few dozen lines and not worth a
dependency.

## Constraints on dependencies

Inherited from gami-app's `tech-stack.md`, where each was learnt the hard way:

- **Pin every dependency exactly.** No `^` or `~`. The service runs on third-party pages' critical
  path; a floating range is an unreviewed change.
- **Commit `package-lock.json`; the Docker build uses `npm ci`.** gami-app's build still re-resolves
  dependencies on every image; this repository starts without that debt.
- **No new dependency without a stated reason in the phase spec and explicit approval.**
- **Never build or deploy an unreviewed dependency ref.** gami-app has had a supply-chain incident.

## Deployment

- Built and run with Docker. Configuration comes only from environment variables.
- Production: on the same server as gami-app, joining its Docker network (`gami-net`) so it reaches
  Postgres by service name and Caddy reaches it by container name; gami-app's compose is unchanged.
  `DATABASE_URL` stays configurable so a separate host needs no code change.
- TLS is terminated by the reverse proxy in front of it; the container listens on plain HTTP and is not
  published on a public interface.
- **One instance.** The cache and the rate limiter live in process memory. Running more than one
  instance multiplies the rate limit and lets caches disagree for up to the cache TTL. A shared store
  is a roadmap question, not a phase-01 concern.

## Environment variables

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `DATABASE_URL` | yes | none | Postgres connection string; the role should be the read-only one |
| `PORT` | no | `3000` | Listen port inside the container |
| `VERIFIER_BASE_URL` | yes | none | Public verifier base, e.g. `https://verify.authenticmemory.org`; https, no trailing slash; `http://localhost…` only when `NODE_ENV` is not production or `EMBED_ALLOW_LOCALHOST=true` |
| `EMBED_ALLOW_LOCALHOST` | no | `false` | Let `localhost` / `127.0.0.1` / `[::1]` pages show the seal, for local testing only |
| `TRUST_PROXY` | no | `false` | Take the client IP from `CF-Connecting-IP`, then the rightmost `X-Forwarded-For` (set only behind Cloudflare + Caddy) |
| `NODE_ENV` | no | `production` in the image | `development` also allows localhost origins, as in gami-app |
