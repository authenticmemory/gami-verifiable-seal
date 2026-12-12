# gami-verifiable-seal

The Authentic Memory "Verifiable record" seal: the embeddable `badge.js` and the read-only lookup API
behind it, split out of gami-app to run on its own subdomain. It reads GAMI's database and never
writes to it.

Start with [`specs/README.md`](specs/README.md): the mission, the stack, the roadmap, and one folder per
phase (`plan.md`, `requirements.md`, `validation.md`).

**Status:** phase 03 (badge & delivery) — `/healthz`, `GET /api/public/badge` and `GET /badge.js`
work locally; production deployment is described in [`DEPLOY.md`](DEPLOY.md) and not yet done.

## The embed tag

What an institution pastes directly under an image or video:

```html
<script src="https://seal.authenticmemory.org/badge.js"
        data-hash="sha256:<64 hex>"
        data-file-url="https://<the address that serves this file>"
        data-lang="en"
        async></script>
```

`data-hash` is required: it is the only lookup key. `data-file-url` is required since phase 04: the
address that serves this very file. It goes only to the verifier, which plays it and checks it against
the record in the visitor's browser; it is never sent to the lookup API. `data-lang="de"` shows German,
`data-theme="dark"` suits dark pages. Locally the `src` is
`http://localhost:3100/badge.js`.

## Privacy notice for the institution's website

The seal loads from our servers in the visitor's browser, so the institution's privacy policy should
mention it. The German text below was prepared with legal advice; an institution adds to it only if it
processes data of its own through the seal. In our assessment no agreement under Art. 26 GDPR is
needed, because we and the institution do not decide jointly on the means and purposes. What happens
after a click on the seal, on verify.authenticmemory.org, is covered by our own privacy policy
(sections 1.8 and 1.9).

**Einbindung eines digitalen Siegels**

Auf unserer Webseite verwenden wir ein digitales Siegel der Authentic Memory gemeinnützige UG
(haftungsbeschränkt) unter einigen Bildern oder Videos. Das Siegel zeigt an, dass wir für diese Bilder
oder Videos einen prüfbaren Nachweis bei Authentic Memory hinterlegt haben.

Beim Besuch unserer Webseite lädt Ihr Browser ein Script von den Servern von Authentic Memory, um das
Vorliegen einer Verifizierung zu bestätigen. Authentic Memory erhält hierbei Ihre IP-Adresse, die nur
für Zwecke der Begrenzung der Anfragen temporär verarbeitet wird, und die Domain unserer Webseite, um
bestätigen zu können, dass diese von uns bei Authentic Memory hinterlegt wurde. Eine dauerhafte
Speicherung der IP-Adresse oder eine Erstellung von Nutzungsprofilen findet durch Authentic Memory nicht
statt. Auch werden im Zusammenhang mit dem Siegel keine Cookies von Authentic Memory gesetzt.

Rechtsgrundlage für diese Verarbeitung ist unser berechtigtes Interesse (Art. 6 Abs. 1 S. 1 lit. f
DSGVO) daran, die Verifizierung der von uns dargestellten Inhalte sichtbar und überprüfbar zu machen.

English translation, for information:

**Embedding of a digital seal**

On our website, we use a digital seal of Authentic Memory gemeinnützige UG (haftungsbeschränkt) beneath
some images or videos. The seal shows that we have deposited a verifiable proof for these images or
videos with Authentic Memory.

When you visit our website, your browser loads a script from Authentic Memory's servers to confirm that
a verification exists. Authentic Memory receives your IP address, which is processed only temporarily
and only to limit requests, and the domain of our website, to confirm that we have registered it with
Authentic Memory. Authentic Memory does not store the IP address permanently or create usage profiles,
and sets no cookies in connection with the seal.

The legal basis for this processing is our legitimate interest (Art. 6(1)(f) GDPR) in making the
verification of the content we display visible and verifiable.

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

### Against gami-app's local records

To try a real record (say `sha256:c3215357…`) from gami-app's dev database instead of the sample data,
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
