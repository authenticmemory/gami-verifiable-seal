# Phase 03 — Badge & delivery: requirements

**Ends with:** an institution pastes one `<script>` tag pointing at this service, and on a website its
operators allowed, a neutral "Verifiable record · Check →" seal (or its German form) appears under the
media and opens the record on the verifier. On any other website, or on any failure, nothing appears.
The service runs in production next to gami-app, behind its Caddy.

Scope set on 2026-10-22: `badge.js` written here, English and German, no other feature. Evidence in
[`validation.md`](validation.md).

---

## Positions

**The script is a thin client of the API.** It reads its tag, asks the API, and draws the seal or
nothing. Every decision about whether a seal may show was made in phase 02; the script never second-guesses
it, and it never shows anything the API did not return.

**The embed contract does not change.** Same attributes, same placement, same behaviour as gami-app's
script. Only the host in `src` changes. An institution moving to this service edits one URL, or
nothing at all if the verifier host forwards the old path (roadmap open question 2).

**We are a guest on someone else's page.** The script must not be styled by the page, must not reach
into the page beyond inserting its own element after its own tag, must not send cookies or the page
URL, and must not log anything to the console.

---

## Requirements

### Embed contract

**R1 — The tag institutions paste:**

```html
<script src="https://<seal host>/badge.js"
        data-hash="sha256:<64 hex>"
        data-file-url="https://…/file.mp4"
        data-lang="de"
        async></script>
```

`data-hash` is required; `data-file-url` and `data-lang` are optional. Any other attribute
(`data-file-id`, `data-archival-id`, …) is ignored, so a tag without `data-hash` renders nothing and
sends no request. (Amended 2026-10-23, owner's decision: `data-file-id` was removed; the hash is the
only lookup key.) The seal is inserted directly
after the `<script>` element, so the tag goes directly under the media.

### Behaviour

**R2 — Finding its own tag.** The script uses `document.currentScript`. If that is missing, has no
`data-hash`, or is already processed, it takes the first `script[data-hash]` not marked
`data-gami-done`. It marks the tag it uses with `data-gami-done`, so several seals on one page
each render once.

**R3 — Reading attributes.** Values are trimmed, then `data-hash` is checked with the API's own rule:
64 hex characters, with or without `sha256:`, any case. Missing or malformed: exit silently, **no
request**. A valid hash is sent as written; the API normalises it.

Amended 2026-10-22 after the browser check: sent as written, a malformed hash drew the API's `400`,
which the browser prints as a red "Failed to load resource" on the institution's page. gami-app's
script has the same behaviour.

**R4 — `data-file-url`.** Kept only if it parses as a URL with `https:`. It is **never** sent to the
API. It is appended to the verifier link as `?src=<encodeURIComponent(url)>`; the verifier decides
whether to use it. Anything else is dropped silently.

**R5 — The request.** `GET <script's own origin>/api/public/badge?hash=…` with
`credentials: "omit"` and `referrerPolicy: "no-referrer"`. Only a `200` whose body's `hash` matches
`/^sha256:[0-9a-f]{64}$/` renders. Every other status, a body that does not match, a network error,
or a JSON error: nothing renders, nothing is thrown, nothing is logged.

**R6 — The link.** `<VERIFIER_BASE_URL>/r/<64 hex>`, plus `?src=` per R4. `target="_blank"`,
`rel="noopener"`. The hex comes from the API's answer, which is the canonical lowercase form, not
from the tag as written.

**R7 — The verifier base URL is configuration.** `VERIFIER_BASE_URL` is required from this phase. It
must be an absolute `https:` URL with no query, fragment or trailing slash; an `http:` URL is accepted
only for `localhost` / `127.0.0.1` when `NODE_ENV` is not `production`, which is why the local Docker
stack sets `NODE_ENV=development`. It may carry a path (local gami-app serves the verifier at
`http://localhost:3000/verify`). (Amended 2026-10-23: `EMBED_ALLOW_LOCALHOST`, which also allowed
it, was removed.) At startup the service writes it into
the script in place of a single placeholder, as a JSON string literal. If the placeholder is not found
exactly once, the service refuses to start.

### Rendering

**R8 — Isolation.** The seal lives in a host `<span>` with a **closed** Shadow DOM (falling back to
the plain element where Shadow DOM is unavailable). The host element itself sits in the page, outside
the shadow root, so page rules such as `span { border: … }` reach it; it therefore carries inline
`all: initial !important; display: block !important`, which no page stylesheet can override. (Amended
2026-10-22: the browser check showed a host-page `span` border around the seal; gami-app's script has
the same gap.) Every node is built with
`createElement` / `createElementNS` and `textContent`. No `innerHTML`, no `eval`, no inline event
handlers, no `document.write`.

**R9 — Look, ported from gami-app's script unchanged.** White pill, `1px solid #e5e7eb` border,
`border-radius: 999px`, text `#0b1220`, "Check" in `#4a4f5a`, border `#7c828d` and "Check" `#0b1220`
on hover, a visible focus outline, the Authentic Memory logo at 20 px (the GAMI mark from
`GAMI-logo.svg`: its viewBox and 32 squares, fill `#0E1712`, built inline in the script; replaced the
earlier single-path logo on 2026-10-26), `500 14px/1.3` system font stack. Light only: the visitor's OS dark mode says nothing
about the host page. The label truncates with an ellipsis at narrow widths; "Check →" always stays
visible.

**R10 — Neutral content.** Logo, label, separator, action. No institution name, date, status, or check
mark. That is a founder decision ([mission](../mission.md#what-the-seal-claims-and-what-it-does-not)).

### Languages

**R11 — English and German.**

| Key | `en` | `de` |
|---|---|---|
| label | Verifiable record | Verifizierbarer Datensatz |
| action | Check | Prüfen |
| aria-label | Verifiable record. Check it on Authentic Memory. | Verifizierbarer Datensatz. Auf Authentic Memory prüfen. |

`data-lang` is lowercased and reduced to its primary subtag (`de-DE` → `de`). Absent or unknown →
`en`. The lookup uses `hasOwnProperty`, so values like `constructor` or `__proto__` fall back to `en`
rather than breaking. For `de`, the link carries `lang="de"`. The German wording is unconfirmed until a
native speaker has read it (validation row S4).

### Serving the script

**R12 — `GET /badge.js`.** The file in `public/badge.js`, with R7 applied once at startup and held in
memory. Headers: `Content-Type: text/javascript; charset=utf-8`, `Cache-Control: public, max-age=300`,
a strong `ETag` (a hash of the served bytes) with `304` on `If-None-Match`, `Access-Control-Allow-Origin: *`,
`Cross-Origin-Resource-Policy: cross-origin`, `X-Content-Type-Options: nosniff`. Five minutes, because
the URL is not versioned: a fix must reach pages within minutes, and an `ETag` keeps revalidation cheap.

**R13 — Size.** The served script is at most 12 KB uncompressed. It has no build step and no
dependencies; what is in the repository is what is served, apart from R7.

**R14 — Headers on the API too.** `GET /api/public/badge` additionally sends
`Cross-Origin-Resource-Policy: cross-origin` and `X-Content-Type-Options: nosniff`, so pages that set
`Cross-Origin-Embedder-Policy` can still use the seal.

### Production

**R15 — Production compose.** `docker-compose.prod.yml`: the service only (no Postgres), image built
from this repository, `restart: unless-stopped`, the same log rotation as gami-app (`json-file`, 10 MB ×
5), environment from `.env`. It joins gami-app's existing Docker network as an `external` network whose
name is configurable (`GAMI_DOCKER_NETWORK`, default `gami_gami-net`; confirmed on the server with
`docker network ls`). It publishes no port; Caddy reaches it by container name on that network.

Decided 2026-10-23, owner's call: no change to gami-app's compose for now. A dedicated network shared
only with `postgres` and `caddy` was considered and deferred. What `gami-net` costs: the seal, the most
exposed service, can also reach `gami-webapp` directly and `mailpit`; the database stays protected by
the read-only, column-scoped role. Revisit when gami-app's compose is next changed anyway.
`TRUST_PROXY=true`.

**R16 — Caddy site block, shipped as a file, applied by an operator.** `ops/seal.caddy`, for gami-app's
`data/caddy/conf.d/` directory (which the base Caddyfile already imports): a site block for the seal
host that `reverse_proxy`s to this container. Caddy appends the client's address to
`X-Forwarded-For`, which is the rightmost entry phase 02 reads. This repository does not edit
gami-app's deployment; the deploy notes say where the file goes.

**R17 — Read-only role script.** `ops/readonly-role.sql` as in
[`reference/gami-app-contract.md`](../reference/gami-app-contract.md#read-only-database-role-for-the-operator-not-the-service),
run once by an operator. The deploy notes say to create it before the first start, and to put that
role's credentials in `DATABASE_URL`.

**R18 — Deploy notes.** `DEPLOY.md`: prerequisites, the role, `.env`, the Caddy block, DNS for the
seal host, `docker compose -f docker-compose.prod.yml up -d --build`, how to check `/healthz` and one
real seal, how to roll back. Plus one paragraph for institutions whose pages set a Content Security
Policy: allow the seal host in `script-src` and `connect-src`.

**R18a — A silent kill switch.** Stopping the container takes the seal off every page without an
error on any of them: `ops/seal.caddy` answers `/badge.js` with an empty script and the lookup with a
`204` (CORS `*`, `no-store`) whenever the upstream gives `502`, `503` or `504`. `/healthz` keeps its
error. (Added 2026-10-27 after PR review: before, a stopped container meant a `502` and a failed
script load on partner pages.)

### Local end-to-end

**R19 — An example page.** `examples/index.html` with several tags: one by hash, one German, one with `data-file-url`, one for a hash with no record, one with `data-archival-id` only.
Served from a second port (`python3 -m http.server 8080`, not `file://`, which sends `Origin: null`),
it shows exactly the seals the fixture allows. The README says how.

---

## Not in this phase

Changing gami-app's verifier, Caddyfile or embed snippet text. Moving old embeds over (roadmap open
question 2). A shared stylesheet, the Geist font or the SVG arrow (open question 6). Subresource
Integrity. Dark mode. Any language beyond English and German.
