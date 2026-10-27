# Phase 02 — Lookup API: requirements

**Ends with:** `GET /api/public/badge?hash=` answers `200 {"hash":"sha256:<hex>"}` exactly when
a published record exists for the hash and the asking website is on that record's institutions'
website list; otherwise `204`. Same status codes, headers and website rules as gami-app's route at
`ff7ff3e`, with the validity rule changed to trust the database status.

Scope set on 2026-10-22: database read only, validity from the status column, keep the website
allowlist read-only, no cache-clear hook. Evidence in [`validation.md`](validation.md).

**Amended 2026-10-23 (owner's decision): the file hash is the only lookup key.** `file_id` (and the
`data-file-id` embed attribute) were removed, together with the file-id index expression and
the earliest-record ordering that only existed to choose between hashes one file id could match. R3,
R6 and R8 are kept as numbers and marked removed, so references to the others stay valid.

---

## Positions

**The answer is binary and says nothing else.** A page learns "show the seal, with this hash" or
nothing. It never learns whether the record is missing, unpublished, refused for its website, or
whether we failed. A reason would let anyone probe which hashes exist and which websites are listed.

**Validity is a database fact, and the spec says so.** A record is valid when its row is in a published
status and the hash inside the stored record agrees with the row. No signature is checked here
([decision](../decisions.md#validity-trusts-the-database-status)). Nothing in this service's code,
comments or responses may describe the answer as "verified".

**The website check runs on every request, the database lookup does not.** Who is asking changes per
request; the record does not. So the cache holds the record's answer and its website list, and the
`Origin` comparison happens after the cache, every time.

---

## Requirements

### Input

**R1 — The query key is `hash`.** It must be present. Every other parameter is ignored, including
`file_id` and `archival_id`: neither is a lookup key, so a request carrying only one of them has no
key (R4). A repeated parameter uses its first value.

**R2 — `hash` is normalised.** Trimmed, lowercased, optional `sha256:` prefix removed, then it must be
exactly 64 hex characters. Stored and compared as `sha256:<hex>`. Anything else is a `400`.

**R3 — Removed 2026-10-23** (it bounded `file_id`, which is no longer read).

**R4 — Malformed input is a `400`.** A missing, empty or invalid hash: `400` with
`{"error":"Provide a valid hash"}` and `Cache-Control: public, max-age=3600`.
This is the only answer with a reason, and it is about the request's shape, not about any record.

### Lookup

**R5 — One parameterised query.** Join `gprs` to `institutions` on `institution_id`, filter by
published status and `gprs.file_hash = $hash`, which gami-app's `gprs_file_hash_idx` serves.
Values are always bind parameters. The query selects only the contract's columns.

**R5a — Few bytes per row, one row per institution.** The query reads `subject.file_hash` out of
`data` in Postgres (`data::jsonb #>> '{subject,file_hash}'`, guarded by `pg_input_is_valid` so one
non-JSON row cannot fail the lookup) and never fetches the signed GPR itself. It returns one row per
institution and stored subject hash (`DISTINCT ON`): copies left by bulk re-imports decide the same
thing, so they come back once, while a valid and an inconsistent row differ and are both kept. No
`LIMIT`: it would drop institutions, and with them websites (R11). (Added 2026-10-27 after PR review.)

**R6 — Removed 2026-10-23** (it required a hash and a file id to describe one record).

### Validity

**R7 — A row is a valid record when all of these hold:**
1. `status` is one of `signed`, `stamped`, `upgraded`. Named explicitly rather than "not `unsigned`",
   so a status gami-app adds later is excluded until someone decides otherwise.
2. `file_hash` normalises (R2) to a `sha256:<hex>` value.
3. `data` parses as JSON and its `subject.file_hash`, normalised, equals that value. Postgres reads
   the value (R5a); the comparison, with its normalisation, stays in the service.

A row failing (2) or (3) is skipped and logged at `warn` with its `id` only, because it means the
database disagrees with itself and an operator should look. (In production a `data` that is not JSON
cannot be stored at all: one of gami-app's own expression indexes evaluates `data::jsonb` on every insert.
The check stays because that index is gami-app's, not this service's.)

**R8 — Removed 2026-10-23.** It picked the earliest record when one file id matched several hashes.
Every row of a hash lookup has the same `file_hash`, so there is nothing to choose between; several
rows mean several imports or institutions anchoring the same file, and each valid one counts (R11).

**R9 — The answer's hash is the record's.** The `200` body carries the normalised `file_hash` of the
valid rows, so the verifier link always uses the canonical `sha256:<lowercase hex>` form whatever
case or prefix the page sent.

**R10 — Pending Bitcoin confirmation does not matter.** `signed`, `stamped` and `upgraded` all show the
same neutral seal, as in gami-app, where a pending timestamp also showed it.

### Website check

**R11 — The website list is the union over the answer's institutions.** `embed_domains` of every
institution owning a valid row (R7) for the hash, de-duplicated. `NULL` counts as empty. An empty union
means the seal shows nowhere.

**R12 — Matching, ported unchanged from gami-app's `domain-list.ts`.** The request's `Origin` header:
- missing, `null`, unparseable, or not `http:`/`https:` → no seal;
- an entry `example.org` matches host `example.org`, and `www.example.org` and `example.org` are
  treated as the same site (in either direction);
- an entry `*.example.org` matches any subdomain of `example.org` but not `example.org` itself;
- matching is case-insensitive; `http` and `https` origins both match; ports are not compared.
Entries are read as stored; gami-app normalises them on save and this service does not re-validate
them.

**R13 — No localhost exception.** `localhost`, `127.0.0.1` and `[::1]` pages get the seal only when
listed, like any other website, whatever `NODE_ENV` is. For local testing, list a `*.localhost` name
(e.g. `seal-test.localhost`): gami-app's admin dialog accepts it (it refuses a bare `localhost`, which
has no dot), and browsers resolve every `*.localhost` name to the local machine. (Amended 2026-10-23:
the first version let localhost pages through outside production or with `EMBED_ALLOW_LOCALHOST=true`;
the owner removed the exception and the variable.)

### Responses

**R14 — Status codes.**

| Situation | Status | Body | `Cache-Control` |
|---|---|---|---|
| Valid record, website allowed | `200` | `{"hash":"sha256:<hex>"}` and nothing else | `no-store` |
| No valid record, or website not allowed | `204` | empty | `no-store` |
| Malformed query (R4) | `400` | `{"error":"Provide a valid hash"}` | `public, max-age=3600` |
| Rate limited (R17) | `429` | `{"error":"Too many requests"}` | `no-store` |
| Any exception during lookup (database down or slow, bad JSON at the wrong place, a bug) | `204` | empty | `no-store` |

Never `404`, never `500`. Browsers print both as red console errors on the institution's page, and a
`500` from a framework default also lacks the CORS header, which doubles the error.

**R15 — Every answer carries CORS and `Vary`.** `Access-Control-Allow-Origin` echoes the request's
`Origin` (or `*` when there is none or it is `null`), and `Vary: Origin` is always present, because the
same URL now answers differently per website and no cache may reuse one site's answer for another. The
request is a simple `GET` with no credentials or custom headers, so there is no preflight and no
`OPTIONS` route.

**R16 — Exceptions are logged, not cached.** An exception produces the silent `204` (R14) and one
`error` log line with the stack. It is never stored in the cache, so the next request retries.

### Abuse limits

**R17 — 120 requests per minute per client IP.** Checked before parsing. Fixed one-minute windows in
process memory, with expired entries swept so memory stays bounded. The client IP is:
- with `TRUST_PROXY=false`: the socket's remote address; forwarded headers are ignored, since a client
  can write anything into them;
- with `TRUST_PROXY=true` (production): `CF-Connecting-IP`, then the **rightmost** `X-Forwarded-For`
  entry, then the socket address.

Production sits behind Cloudflare, and the server accepts port 443 only from Cloudflare's ranges
(gami-app's `client-ip.ts`, read 2026-10-22). Behind Cloudflare and Caddy the rightmost forwarded entry
is a Cloudflare edge address, so keying on it would put every visitor of one Cloudflare location into
one bucket. `CF-Connecting-IP` is the visitor, as gami-app already uses it. Amended 2026-10-22 during
the build; the first draft said rightmost `X-Forwarded-For` only. No IP at all shares one `anon`
bucket.

An IPv6 client is keyed by its **/64**, and an IPv4-mapped address by the IPv4 address it maps: one
subscriber usually holds a whole /64, so a full-address key let one client send each request from a
new address, never reach the limit, and add a map entry per request. At most **10 000** clients are
tracked at once; past that, newcomers share one `overflow` window until the next sweep, so memory is
bounded and a flood of addresses still meets a limit. (Amended 2026-10-27 after PR review.)

**R18 — In-process cache.** Keyed by the normalised hash. Holds `{ hash | null, embedDomains }`. Positive and negative entries both live **30 seconds**
([decision](../decisions.md#allowlist-changes-apply-within-the-cache-ttl)); at most 5000 entries,
oldest evicted first. Negative entries are what make a flood of invented hashes cost one query per hash
per TTL. So an operator's change to a website list, or a record changing status, shows within 30
seconds. (Amended 2026-10-27 from 60 seconds: a removed website loses its seal sooner, for one more
query per hash per minute.)

**R19 — A website the cached answer does not list triggers a throttled re-read.** On a cache hit for a
*record* whose websites do not include the asking page, the entry is dropped and the database read
again, but only if the cached answer is at least **10 seconds** old; younger, the answer is a `204`
from the cache. So a website an operator just added sees its seal within 10 seconds, while a copied
tag on a busy site, or forged origins, cost at most one read per record per 10 seconds and cannot keep
emptying the listed site's cache. A cached "no record" is not about websites and keeps its full 30
seconds. A *removed* website keeps its seal until the next re-read: at most 30 seconds, sooner if any
unlisted site asks after 10. (Added 2026-10-22 at the owner's request.)

**R20 — Concurrent misses share one query.** While a lookup for a hash is running, further misses for
the same hash wait for it instead of starting their own. A page with many visitors just after the
entry expired would otherwise queue one query per request on the 10-connection pool, where the
2-second connection timeout also counts the wait, and valid seals would come back `204`. A failed
lookup fails every request waiting on it (each a `204`, R16) and is not kept. (Added 2026-10-27 after
PR review.)

---

## Not in this phase

`badge.js` and languages (03). Signature or timestamp verification. `preview_hosts`. Any endpoint to
clear the cache. A shared cache or rate limiter across instances.
