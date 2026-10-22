# Phase 02 — Lookup API: validation

A scorecard. Every row says how it is checked. A row that cannot be run is recorded as **not a pass**.
Outcome column: `pass` / `fail` / `not run`, with the commit it was run at.

Every integration fixture is inserted and deleted by its own test, through a writable test connection,
never through the service's read-only pool ([`testing.md`](../testing.md) rules 1 to 3).

## Automated — input

| # | Check | How | Outcome |
|---|---|---|---|
| A1 | Typecheck clean | `npm run typecheck`, by exit code | not run |
| A2 | Phase 01 suites still green | `npm test` | not run |
| A3 | Hash accepted with or without `sha256:`, any case, with surrounding spaces | unit, `normaliseHash` | not run |
| A4 | 63/65 characters, non-hex, empty → rejected | unit | not run |
| A5 | `file_id` of 100 accepted, 101 rejected; trimmed | unit, `parseBadgeQuery` | not run |
| A6 | `archival_id` alone → `400` | integration | not run |
| A7 | `400` body and `Cache-Control: public, max-age=3600`, with CORS and `Vary` | integration | not run |

## Automated — validity

| # | Check | How | Outcome |
|---|---|---|---|
| A8 | `signed`, `stamped`, `upgraded` each produce a seal; `unsigned` and an unknown status do not | unit on `decide`, and integration for `unsigned` | not run |
| A9 | `subject.file_hash` disagreeing with the row → no seal, `warn` logged with the row id only | unit + integration (log asserted) | not run |
| A10 | Unparseable `data` on one row does not hide a valid row for the same key | unit + integration | not run |
| A11 | Earliest `proof.created` wins; fallback `created_at`; tie by `id` | unit | not run |
| A12 | A file id matching two hashes answers with the earliest, and only that hash's institutions' domains count | unit + integration | not run |
| A13 | Hash and file id of different records → `204` | integration | not run |
| A14 | Lookup by file id alone returns the record's hash | integration | not run |

## Automated — website check

| # | Check | How | Outcome |
|---|---|---|---|
| A15 | Exact host, `www.` equivalence both ways, `*.` subdomain, apex not matched by `*.` | unit, ported gami-app cases | not run |
| A16 | Missing, `null`, `file://`, malformed origins → `204` | integration | not run |
| A17 | `NULL` and empty `embed_domains` → `204` everywhere | integration | not run |
| A18 | Two institutions on one hash: either one's domain shows the seal | integration | not run |
| A19 | Localhost passes with `EMBED_ALLOW_LOCALHOST=true`, fails with it `false` and `NODE_ENV=production` | integration, both set explicitly | not run |

## Automated — responses, cache, limits

| # | Check | How | Outcome |
|---|---|---|---|
| A20 | Every R14 row: status, exact body, `Access-Control-Allow-Origin`, `Vary: Origin`, `Cache-Control` | integration, one test per row | not run |
| A21 | `200` body has exactly one key, `hash` | integration, deep-equal on the parsed body | not run |
| A22 | Database stopped → `204` + `no-store`, error logged; after restart the correct answer returns at once | integration | not run |
| A23 | The 121st request in a minute from one IP → `429`; a new window resets | unit with a fake clock + one integration burst | not run |
| A24 | `TRUST_PROXY=true` uses the rightmost `X-Forwarded-For` entry; `false` ignores the header | unit | not run |
| A25 | Cache expiry at 60 s, positive and negative; cap evicts the oldest | unit, fake clock | not run |
| A26 | Origin checked on a cache hit: the same key answers `200` to an allowed origin and `204` to another, back to back | integration | not run |
| A27 | A website list change shows within 60 s | integration with the TTL clock advanced | not run |
| A28 | Both lookups use their index | `EXPLAIN` in integration (R5) | not run |
| A29 | No route answers `404` or `500` for any `GET /api/public/badge` request in the suite | assertion over all integration responses | not run |

## Regression against gami-app

| # | Check | How | Outcome |
|---|---|---|---|
| G1 | Same answers as gami-app for the cases they share | the same fixture rows and requests against gami-app at `ff7ff3e` (`npm run dev`) and this service; status and headers diffed. Expected differences, listed in advance: rows gami-app rejects on signature (not in the fixture), and A10 | not run |

## Not validated in this phase

- That a valid-status record is cryptographically valid. Not checked by design
  ([decision](../decisions.md#validity-trusts-the-database-status)).
- Behaviour behind the production proxy (forwarded IPs): phase 03, on the server.
- Behaviour with more than one instance.
