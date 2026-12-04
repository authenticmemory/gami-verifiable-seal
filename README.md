# Authentic Memory Verifiable Seal

## What the seal is

[Authentic Memory](https://authenticmemory.org) helps memory institutions prove that a digital file
has not changed since they registered it. The institution computes the file's fingerprint (a SHA-256
hash), signs it, and anchors it with a public timestamp. The file itself never leaves the
institution. The result is a small proof record that anyone can check in the
[public verifier](https://verify.authenticmemory.org).

This seal script lets institutions add a proof verifier on their own collections website. It tells their visitors that a proof record exists for this file, and its "Check" link opens the
verifier, where the visitor can check the file themselves.

This repository contains two things:

| Part | What it does |
|---|---|
| `badge.js` | The script an institution embeds. It asks the lookup API whether to show a seal, and draws it. |
| Lookup API | Answers one question: is there a published record for this hash that this website may show? It reads Authentic Memory's database and never writes to it. |

It does not create, sign or verify records, manage which websites are allowed, or serve the verifier.
Those live in gami-app.

## What the seal claims, and what it does not

**The seal vouches for the record, not for the pixels on the page.**

| The seal says | The seal does not say |
|---|---|
| A published proof record exists for the file hash in the tag. | The image or video shown above it is that file. |
| The institution's operators allowed this website to show it. | The signature and timestamp were checked just now. |
| | The content of the file is true. |

That is why the seal carries no institution name, no date and no check mark. The check happens in the
verifier, after the click: it loads the file from the address in the tag, computes its fingerprint in
the visitor's browser and compares it with the record.

## Add the seal to a page

Paste one tag directly under the image or video. The seal appears right after the tag.

```html
<script src="https://seal.authenticmemory.org/badge.js"
        data-hash="sha256:<64 hex characters>"
        data-file-url="https://<the address that serves this file>"
        data-lang="en"
        async></script>
```

| Attribute | Required | Meaning |
|---|---|---|
| `data-hash` | yes | The file's SHA-256 hash, with or without the `sha256:` prefix. The only lookup key. |
| `data-file-url` | yes | The `https` address that serves this exact file. It is passed to the verifier in the "Check" link and never sent to the lookup API. |
| `data-lang` | no | `en` (default) or `de`. |
| `data-theme` | no | `dark` for dark pages. Light by default. |

Before the seal shows:

1. **Your website must be on your institution's list.** Authentic Memory's operators add it. A tag
   copied to any other website shows nothing.
2. **If your pages set a Content Security Policy,** allow the seal host in two directives:

   ```
   script-src  https://seal.authenticmemory.org
   connect-src https://seal.authenticmemory.org
   ```

If anything is wrong (no record, website not listed, malformed tag, service unreachable), the seal
does not appear and the page shows no error. To find out why, see
[Run it locally](#run-it-locally) or ask Authentic Memory.

## How it works

```
collection page                      seal.authenticmemory.org               A.M. database
───────────────                      ────────────────────────               ─────────────
<script src=…/badge.js> ───────────► GET /badge.js
badge.js reads data-hash ──────────► GET /api/public/badge?hash=…  ───────► read-only lookup
                                     checks the page's Origin against
                                     the institution's website list
draws the seal            ◄───────── 200 {"hash":"sha256:…"}  or  204 (show nothing)

visitor clicks "Check" ────────────► verify.authenticmemory.org/r/<hash>?src=<file address>
```

- A record counts when its database row is in a published status (`signed`, `stamped` or `upgraded`)
  and the hash stored inside the record matches the row.
- The API returns the hash and nothing else: no institution, metadata, status or reason for a refusal.
- Answers are cached in memory for 30 seconds, so a change to a website list takes effect within 30
  seconds (a newly added website within 10).
- The seal is drawn inside a closed Shadow DOM, built from text nodes only, with its font and logo
  inlined. It loads nothing else and sets no cookies.

The design rules are in [specs/mission.md](specs/mission.md); the choices that could be reversed, with
their reasons, are in [specs/decisions.md](specs/decisions.md).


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
or the other hashes described in `db/02-fixture-seed.sql`.

### See the seal in a browser

```bash
cd examples && python3 -m http.server 8080
```

Open `http://localhost:8080` (not `file://`, which sends `Origin: null` and never gets a seal). Each
example says what you should see. "Check" links to `VERIFIER_BASE_URL`, by default gami-app's
`npm run dev` verifier at `http://localhost:3000/verify`.

### Against Authentic Memory's local records

To try a real record (say `sha256:c3215357…`) from Authentic Memory's dev database instead of the sample data,
create the read-only role there once (`ops/readonly-role.sql`, see `DEPLOY.md`), then point the service
at it. gami-app's dev Postgres listens on `127.0.0.1:5433`; from inside the container that is
`host.docker.internal`:

```bash
SEAL_DATABASE_URL=postgres://gami_seal_ro:<password>@host.docker.internal:5433/gami docker compose up -d seal
```

Pages on `localhost` get the seal only if listed, like any website. gami-app's admin dialog refuses a
bare `localhost`, so list a `*.localhost` name instead, e.g. `seal-test.localhost`, and open your test
page at `http://seal-test.localhost:8080`: browsers resolve every `*.localhost` name to your machine.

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
| `VERIFIER_BASE_URL` | yes | | Where "Check" links: `<base>/r/<hex>`. https, no trailing slash (http localhost only for local testing). |
| `TRUST_PROXY` | no | `false` | Take the client IP from `CF-Connecting-IP`, then the rightmost `X-Forwarded-For`. Only behind Cloudflare + Caddy. |
| `NODE_ENV` | no | `production` | Anything else also accepts an `http://localhost` `VERIFIER_BASE_URL`. |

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
public/         badge.js, served with the verifier base filled in at startup
examples/       a local page with one tag per case
ops/            for the operator: read-only role SQL, Caddy site block
db/             LOCAL FIXTURE ONLY: schema copy, sample data, read-only role
specs/          the contract this code is built against
```

## Licence

[Apache License 2.0](LICENSE). Copyright 2026 Authentic Memory gemeinnützige UG; see [NOTICE](NOTICE).

The Inter font subset embedded in `public/badge.js` is under the
[SIL Open Font License 1.1](https://openfontlicense.org).
