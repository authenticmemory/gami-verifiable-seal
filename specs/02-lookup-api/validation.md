# Phase 02 — Lookup API: validation

A scorecard. Every row says how it is checked. A row that cannot be run is recorded as **not a pass**.
Outcome column: `pass` / `fail` / `not run`, with the commit it was run at.

Every integration fixture is inserted and deleted by its own test, through a writable test connection,
never through the service's read-only pool ([`testing.md`](../testing.md) rules 1 to 3).

## Automated — input

| # | Check | How | Outcome |
|---|---|---|---|
| A1 | Typecheck clean | `npm run typecheck`, by exit code | pass `606efad` |
| A2 | Phase 01 suites still green | `npm test` | pass `606efad`: phase 01 suites green; one phase 01 row adjusted, `/api/public/badge` is no longer a 404 |
| A3 | Hash accepted with or without `sha256:`, any case, with surrounding spaces | unit, `normaliseHash` | pass `606efad`: `query.test.ts` |
| A4 | 63/65 characters, non-hex, empty → rejected | unit | pass `606efad`: `query.test.ts` |
| A5 | `file_id` and `archival_id` are not lookup keys: alone → `400`; next to a valid hash → ignored | unit, `parseBadgeQuery`; integration | pass (uncommitted, `dev`): `query.test.ts`, `badge.test.ts`. Replaced 2026-10-23; the `606efad` row tested `file_id` length |
| A6 | `archival_id` alone → `400` | integration | pass `606efad`: `badge.test.ts` |
| A7 | `400` body and `Cache-Control: public, max-age=3600`, with CORS and `Vary` | integration | pass `606efad`: `badge.test.ts` |

## Automated — validity

| # | Check | How | Outcome |
|---|---|---|---|
| A8 | `signed`, `stamped`, `upgraded` each produce a seal; `unsigned` and an unknown status do not | unit on `decide`, and integration for `unsigned` | pass `606efad`: `validity.test.ts` (also `revoked`, `STAMPED`, empty) and `badge.test.ts` |
| A9 | `subject.file_hash` disagreeing with the row → no seal, `warn` logged with the row id only | unit + integration (log asserted) | pass `606efad`: `badge.test.ts` asserts the warn line's fields are exactly `id`, `reason` |
| A10 | Unparseable `data` on one row does not hide a valid row for the same hash | unit + integration | pass `606efad`: unit with invalid JSON; integration with valid JSON lacking `subject`, because invalid JSON cannot be inserted while gami-app's file-id index exists |
| A11 | Removed 2026-10-23 with R8 (earliest-record ordering) | | |
| A12 | Removed 2026-10-23 with R8 (a file id matching two hashes) | | |
| A13 | Removed 2026-10-23 with R6 (hash and file id of different records) | | |
| A14 | Removed 2026-10-23 (lookup by file id alone) | | |

## Automated — website check

| # | Check | How | Outcome |
|---|---|---|---|
| A15 | Exact host, `www.` equivalence both ways, `*.` subdomain, apex not matched by `*.` | unit, ported gami-app cases | pass `606efad`: `origin.test.ts`, gami-app cases ported plus ports, case, `www` vs wildcard |
| A16 | Missing, `null`, `file://`, malformed origins → `204` | integration | pass `606efad`: unit and `badge.test.ts` (`Access-Control-Allow-Origin: *` when missing or `null`) |
| A17 | `NULL` and empty `embed_domains` → `204` everywhere | integration | pass `606efad`: `badge.test.ts` |
| A18 | Two institutions on one hash: either one's domain shows the seal | integration | pass `606efad`: `badge.test.ts` |
| A19 | Localhost pages get no seal unless listed, in production and development; a listed `*.localhost` name works | integration | pass (uncommitted, `feat/03-badge-delivery`): `badge.test.ts` and `origin.test.ts` after the R13 amendment (the `606efad` run tested the removed exception) |

## Automated — responses, cache, limits

| # | Check | How | Outcome |
|---|---|---|---|
| A20 | Every R14 row: status, exact body, `Access-Control-Allow-Origin`, `Vary: Origin`, `Cache-Control` | integration, one test per row | pass `606efad`: `badge.test.ts` checks status, exact body and all three headers on every request; live container checked with `curl` on the sample data |
| A21 | `200` body has exactly one key, `hash` | integration, deep-equal on the parsed body | pass `606efad` |
| A22 | Database stopped → `204` + `no-store`, error logged; after restart the correct answer returns at once | integration | pass `606efad`: `badge.test.ts`, database cut with the test TCP proxy |
| A23 | The 121st request in a minute from one IP → `429`; a new window resets | unit with a fake clock + one integration burst | pass `606efad`: unit with a fake clock; integration burst (in-process); live container: 125 `curl` requests gave 429 after the window's 120th |
| A24 | `TRUST_PROXY=true` uses the rightmost `X-Forwarded-For` entry; `false` ignores the header | unit | pass `606efad`: `cache-and-limits.test.ts`, with the Cloudflare header added (R17 amended) |
| A25 | Cache expiry at 30 s, positive and negative; cap evicts the oldest | unit, fake clock | pass `606efad`: `cache-and-limits.test.ts` |
| A26 | Origin checked on a cache hit: the same key answers `200` to an allowed origin and `204` to another, back to back | integration | pass `606efad`: `badge.test.ts` |
| A27 | A website list change shows within 30 s; an added website within 10 s (R19) | integration with the TTL clock advanced | pass (uncommitted, `feat/03-badge-delivery`): added site invisible at 9.999 s, visible at 10 s; mismatches inside 10 s leave the listed site's cache intact; removed site visible until the TTL (30 s since 2026-10-27); cached "no record" not re-read early |
| A28 | The lookup uses `gprs_file_hash_idx` | `EXPLAIN` in integration (R5) | pass (uncommitted, `dev`): `EXPLAIN` with `enable_seqscan = off` names `gprs_file_hash_idx` |
| A29 | No route answers `404` or `500` for any `GET /api/public/badge` request in the suite | assertion over all integration responses | pass `606efad`: asserted over every badge response in `badge.test.ts` |
| A30 | IPv6 addresses in one /64 share a window; IPv4-mapped addresses key as IPv4; past the key cap newcomers share the overflow window and the map stops growing (R17) | unit | pass (uncommitted, `dev`): `cache-and-limits.test.ts` |
| A31 | Concurrent misses on one hash run one query; a failure is not cached (R20) | integration, counting queries | pass (uncommitted, `dev`): `badge.test.ts` |
| A32 | Copies of a record in one institution return one row without `data`; an inconsistent copy is kept apart; non-JSON `data` and a missing subject hash are reported and the lookup still answers (R5a) | integration, rows read through the service pool | pass (uncommitted, `dev`): `badge.test.ts`; also run as `gami_seal_ro` on a local gami-app database (Postgres 17) |

Run on 2026-10-22: `npm run typecheck` exit 0; `npm run test:unit` 71/71; `npm run test:integration`
53/53; no fixture rows left behind afterwards (checked by query).

## Regression against gami-app

| # | Check | How | Outcome |
|---|---|---|---|
| G1 | Same answers as gami-app for the cases they share | the same fixture rows and requests against gami-app at `ff7ff3e` (`npm run dev`) and this service; status and headers diffed. Expected differences, listed in advance: rows gami-app rejects on signature (not in the fixture), and A10 | not run |

## Not validated in this phase

- That a valid-status record is cryptographically valid. Not checked by design
  ([decision](../decisions.md#validity-trusts-the-database-status)).
- Behaviour behind the production proxy (forwarded IPs): phase 03, on the server.
- Behaviour with more than one instance.
