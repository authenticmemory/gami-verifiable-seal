# gami-verifiable-seal

The Authentic Memory "Verifiable record" seal: the embeddable `badge.js` and the read-only lookup API
behind it, split out of gami-app to run on its own subdomain. It reads GAMI's database and never
writes to it.

Start with [`specs/README.md`](specs/README.md): the mission, the stack, the roadmap, and one folder per
phase (`plan.md`, `requirements.md`, `validation.md`).

**Status:** phase 02 (lookup API) — `/healthz` and `GET /api/public/badge` work. `badge.js` (phase 03)
is not built yet.

## Run it with Docker

```bash
docker compose up --build
```

This starts the service on `http://127.0.0.1:3100` and a **disposable** Postgres on `127.0.0.1:55432`
holding a copy of the part of gami-app's schema the service reads, plus sample records (`db/`). The
service connects as the read-only role `gami_seal_ro`, exactly as in production.

```bash
curl -i http://127.0.0.1:3100/healthz
```

`200 {"status":"ok"}` when the database is reachable, `503 {"status":"unavailable"}` when not.

Ask for a seal the way a page would. The sample data lists `memorial-archives.example` and
`*.museum.example` for record `sha256:aaaa…`:

```bash
curl -i -H "Origin: https://memorial-archives.example" "http://127.0.0.1:3100/api/public/badge?hash=$(printf 'a%.0s' $(seq 64))"
```

`200 {"hash":"sha256:…"}` means the seal shows; `204` (empty) means it does not. Try another origin,
`file_id=FILE-1001`, or the hashes described in `db/02-fixture-seed.sql`.

To start from an empty database again (the `db/` scripts only run on a fresh volume):

```bash
docker compose down -v
```

## Run it with Node

Needs Node 22 or later, and the compose Postgres running (`docker compose up -d postgres`).

```bash
cp .env.example .env
npm ci
npm run dev
```

## Configuration

Environment variables only. The service refuses to start, naming the variable, if one is invalid.

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `DATABASE_URL` | yes | | Postgres connection string. Use the read-only role. |
| `PORT` | no | `3000` | Listen port |
| `EMBED_ALLOW_LOCALHOST` | no | `false` | Let `localhost` pages show the seal. Local testing only. |
| `TRUST_PROXY` | no | `false` | Take the client IP from `CF-Connecting-IP`, then the rightmost `X-Forwarded-For`. Only behind Cloudflare + Caddy. |
| `NODE_ENV` | no | `production` | Anything else also allows localhost pages. |

`VERIFIER_BASE_URL` becomes required in phase 03.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Run from source with reload, reading `.env` |
| `npm run build` / `npm start` | Compile to `dist/` / run the compiled server |
| `npm run typecheck` | `tsc --noEmit` over sources and tests |
| `npm run test:unit` | Pure-function tests, no database |
| `npm run test:integration` | Needs the compose Postgres. Refuses any database that is not local. |
| `npm test` | Both |

Integration tests use two connections: the read-only role (what the service uses) and the local owner
role (only to create and delete their own fixtures). Override with `SEAL_DATABASE_URL` and
`TEST_DATABASE_URL`.

## Layout

```
src/            server.ts (entry, signals) · app.ts · config.ts · db.ts · log.ts · routes/ · lib/ (seal rules)
tests/          unit/ · integration/ · support/
db/             LOCAL FIXTURE ONLY: schema copy, sample data, read-only role
specs/          the contract this code is built against
```
