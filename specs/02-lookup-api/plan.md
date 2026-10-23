# Phase 02 — Lookup API: plan

**Status:** specified 2026-10-22. Branch `feat/02-lookup-api` off `dev`, after phase 01 has landed.

## Approach

Port gami-app's seal route in the order its decisions depend on each other: parse the request, find
the rows, decide validity, decide the website, shape the answer, then wrap it in the cache and the rate
limiter. Each piece is a pure function where it can be, so most of the rules are unit-tested without a
database; the integration suite then checks that the pieces are wired together the way the table in
R14 says.

The reference is gami-app at `ff7ff3e`: `src/app/api/public/badge/route.ts`, `src/lib/badge.ts`,
`src/lib/registry.ts` (`normaliseHash`, `primaryCandidate`, `lookupRecordByEmbedKeys`) and
`src/lib/domain-list.ts` (`embedOriginAllowed`). Port behaviour, not structure: there is no Drizzle
and no `RecordLookup` here, and the only output is a hash and a website list.

## Why the phase stops here

The API is complete and checkable with `curl` alone. The script is a separate deliverable with its own
reviewers (how it looks, how the German reads), so it gets its own phase.

## What must not break

- Phase 01's read-only connection, health check and shutdown.
- The behaviour pages already rely on in gami-app: the same inputs, the same status codes, the same
  headers. Existing embeds may be pointed at this service unchanged (roadmap open question 2), so a
  difference here is a regression on someone's live page.

---

## Task groups

### 1. Input

1. `src/lib/hash.ts`: `normaliseHash` (R2).
2. `src/lib/query.ts`: `parseBadgeQuery(URLSearchParams) → { hash?, fileId? } | null` (R1, R3, R4).
3. Unit tests: prefix and case variants, 63 and 65 characters, non-hex, whitespace, `file_id` at 100
   and 101 characters, both empty, `archival_id` alone (→ `null`).

### 2. Lookup and validity

1. `src/lib/records.ts`: the single SQL query (R5, R6) and nothing else touching SQL. A comment at the
   file-id expression names the gami-app index it must match.
2. `src/lib/validity.ts`: pure `decide(rows) → { hash, embedDomains } | null` implementing R7 to R11.
3. Unit tests on `decide`: each status; mismatched `subject.file_hash`; unparseable `data`; empty
   `file_hash`; ordering by `proof.created`, fallback to `created_at`, tie by `id`; a file id matching
   two hashes (earliest wins, the other's institution's domains are excluded); two institutions on one
   hash (domains unioned); `NULL` domains.

### 3. Website check

1. `src/lib/origin.ts`: `embedOriginAllowed(origin, domains)`, ported from gami-app's matching rules
   (R12), without its localhost exception (R13, amended 2026-10-23).
2. Unit tests ported from gami-app's `tests/unit/domain-list.test.ts` (the matching cases only, not
   normalisation of entries, which is gami-app's save path).

### 4. Cache and rate limit

1. `src/lib/cache.ts`: TTL map with an injected clock and a size cap (R18).
2. `src/lib/rate-limit.ts`: fixed windows, injected clock, periodic sweep (R17); `clientIp()` with the
   `TRUST_PROXY` rule.
3. Unit tests with a fake clock: expiry at exactly 60 s, eviction at the cap, window reset, sweep,
   rightmost forwarded entry.

### 5. Route

1. `src/routes/badge.ts`: rate limit → parse → cache-or-lookup → website check → respond (R14 to R16).
   One function builds the headers so no branch can forget CORS or `Vary`.
2. Fixture seed extended to cover every R14 row.
3. Integration tests, one per R14 row, asserting status, body and all three headers. Plus: database
   stopped → `204` with `no-store`, and the next request after it is back gets the right answer (the
   failure was not cached).
4. `EXPLAIN` test: both lookups use their index on the fixture with enough rows that a sequential scan
   would not be chosen by default (or with `enable_seqscan = off` to prove the index is usable at all).

---

## Decisions taken at plan time

**Statuses are an allow-list.** `signed`, `stamped`, `upgraded`, rather than gami-app's
`status <> 'unsigned'`. gami-app follows up the status filter with a cryptographic check; this service
does not, so the status is the whole gate and an unknown future status must not slip through it.
Reversed if gami-app adds a published status; then it is added here deliberately.

**Invalid rows are skipped, not fatal.** In gami-app an unparseable `data` throws and the whole lookup
returns `204`. Here the row is dropped and logged, and other valid rows for the same key still answer.
A single corrupt import should not hide another institution's valid record; the `warn` line makes the
corruption visible to us rather than to the visitor.

**The `400` keeps its hour-long public cache.** It is a statement about the URL, which never changes
meaning. Same as gami-app.

**No `Retry-After` on `429`.** The script ignores everything but `200`; a header nobody reads is
surface without purpose.
