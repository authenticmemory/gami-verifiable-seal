# Decisions

The few choices a requirement cannot carry on its own: a reversal, or a tradeoff with a condition that
would reverse it. Everything else is stated with its reason where the rule lives. Dated, newest last.

Decisions inherited from gami-app and **not** to be revisited without the founder: script tag with
Shadow DOM rather than an iframe; neutral wording; `archival_id` removed; lookup by hash only
(narrowed from "hash and/or file id" on 2026-10-23, see below); no vendor name; two allowlists managed
by operators only; empty website list means no seal; `204` rather than `404` for "no seal"; the seal
opens the verifier in a new tab.

## Standalone service reading GAMI's database directly

**2026-10-22, open.** The seal moves to its own repository and subdomain. It reads `gprs` and
`institutions` from GAMI's Postgres over a read-only connection, rather than calling a GAMI API or
keeping a synced copy.

Chosen because it needs no new endpoint in gami-app and no sync job, and the queries are two indexed
lookups. The cost is coupling: a column rename in gami-app breaks the seal without a compile error.
Contained by keeping every table, column and expression this service reads in one file
([`reference/gami-app-contract.md`](reference/gami-app-contract.md)) and in one SQL module, with an
integration test against that shape.

Reversed if gami-app's schema around `gprs` starts changing often, or if the database must not be
reachable from a second service; then gami-app exposes a lookup endpoint and this service calls it.

## Validity trusts the database status

**2026-10-22, open.** gami-app shows the seal only after re-running the verifier's cryptographic
checks (`verifyGpr`: file hash match and an Ed25519 signature against the key the institution
publishes in its DID document). This service does **not**. A record counts as valid when its row is in
a published status (`signed`, `stamped` or `upgraded`) and the file hash inside the stored record
equals the row's `file_hash`.

Chosen because the full check is about a thousand lines of ported code (canonical form, DID and
did:webvh resolution, multibase) plus outbound calls to institutions' DID hosts on a public, unauthenticated
path, and it would drift from gami-app's copy.

What is given up, stated plainly: the seal no longer notices a record whose stored bytes were edited
after signing (gami-app's seal disappears in that case; this one stays), or a signing key that no
longer resolves. The verifier, which the seal links to, still runs the full check, so a reader who
clicks sees the true state. The seal's neutral claim ("a record exists") is what keeps this tolerable.

Reversed if the seal must hold without trusting database integrity, or if gami-app exposes
verification as a callable service.

## Allowlist changes apply within the cache TTL

**2026-10-22, refined the same day.** gami-app clears its seal cache the moment an operator saves an
allowlist. This service cannot receive that call, so its cache entries live 30 seconds, positive and
negative, and an allowlist change takes effect within 30 seconds (60 until 2026-10-27). Refined: when a cached record does not
list the asking website, the entry is re-read, at most once per 10 seconds per record
([02 R19](02-lookup-api/requirements.md)), so a newly added website sees its seal within 10 seconds.
Evicting on every mismatch was considered and rejected: a copied tag on a busy site would turn each of
its views into a query and keep emptying the listed site's cache. Reversed by a notification path from
gami-app (an invalidation endpoint or Postgres `LISTEN/NOTIFY`), which would be a write-free addition
but still a new feature.

## The verifier link comes from configuration

**2026-10-22.** In gami-app the script built its "Check" link from the origin it was loaded from,
because script and verifier were one host. Here they are different hosts, so the verifier origin is the
`VERIFIER_BASE_URL` setting, written into `badge.js` when the service starts. The API payload stays
`{hash}` only, as in gami-app.

## Hono and node-postgres, not Next.js

**2026-10-22.** The service is one JSON route, one static script and a health check. Next.js would
bring a build, a large image and framework behaviour (default error pages, header handling) that each
had to be worked around in gami-app's seal route. Reversed only if the service gains pages.

## The file hash is the only lookup key

**2026-10-23, owner's decision.** The embed tag and the API accepted a file id as well as the hash.
Both are gone: `data-file-id`, the `file_id` parameter, the file-id expression query and the
earliest-record ordering that only existed to choose between the several hashes one file id could
match. A tag without `data-hash` renders nothing and sends no request. What it costs: an object page
must know its file's hash; the CMS template can no longer fill in an archive's file id instead.
Reversed if institutions cannot get at the hash in their templates.
