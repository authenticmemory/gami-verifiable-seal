# Phase 02 — Lookup API: validation

A scorecard. Every row says how it is checked. A row that cannot be run is recorded as **not a pass**.
Outcome column: `pass` / `fail` / `not run`, with the commit it was run at.

Every integration fixture is inserted and deleted by its own test, through a writable test connection,
never through the service's read-only pool ([`testing.md`](../testing.md) rules 1 to 3).

## Automated — input

| # | Check | How | Outcome |
|---|---|---|---|
| A1 | Typecheck clean | `npm run typecheck`, by exit code | pass (uncommitted, `feat/02-lookup-api`) |
| A2 | Phase 01 suites still green | `npm test` | pass (uncommitted, `feat/02-lookup-api`): phase 01 suites green; one phase 01 row adjusted, `/api/public/badge` is no longer a 404 |
| A3 | Hash accepted with or without `sha256:`, any case, with surrounding spaces | unit, `normaliseHash` | pass (uncommitted, `feat/02-lookup-api`): `query.test.ts` |
| A4 | 63/65 characters, non-hex, empty → rejected | unit | pass (uncommitted, `feat/02-lookup-api`): `query.test.ts` |
| A5 | `file_id` of 100 accepted, 101 rejected; trimmed | unit, `parseBadgeQuery` | pass (uncommitted, `feat/02-lookup-api`): `query.test.ts` |
| A6 | `archival_id` alone → `400` | integration | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts` |
| A7 | `400` body and `Cache-Control: public, max-age=3600`, with CORS and `Vary` | integration | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts` |

## Automated — validity

| # | Check | How | Outcome |
|---|---|---|---|
| A8 | `signed`, `stamped`, `upgraded` each produce a seal; `unsigned` and an unknown status do not | unit on `decide`, and integration for `unsigned` | pass (uncommitted, `feat/02-lookup-api`): `validity.test.ts` (also `revoked`, `STAMPED`, empty) and `badge.test.ts` |
| A9 | `subject.file_hash` disagreeing with the row → no seal, `warn` logged with the row id only | unit + integration (log asserted) | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts` asserts the warn line's fields are exactly `id`, `reason` |
| A10 | Unparseable `data` on one row does not hide a valid row for the same key | unit + integration | pass (uncommitted, `feat/02-lookup-api`): unit with invalid JSON; integration with valid JSON lacking `subject`, because invalid JSON cannot be inserted while gami-app's file-id index exists |
| A11 | Earliest `proof.created` wins; fallback `created_at`; tie by `id` | unit | pass (uncommitted, `feat/02-lookup-api`): `validity.test.ts` |
| A12 | A file id matching two hashes answers with the earliest, and only that hash's institutions' domains count | unit + integration | pass (uncommitted, `feat/02-lookup-api`): unit + `badge.test.ts` |
| A13 | Hash and file id of different records → `204` | integration | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts` |
| A14 | Lookup by file id alone returns the record's hash | integration | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts` |

## Automated — website check

| # | Check | How | Outcome |
|---|---|---|---|
| A15 | Exact host, `www.` equivalence both ways, `*.` subdomain, apex not matched by `*.` | unit, ported gami-app cases | pass (uncommitted, `feat/02-lookup-api`): `origin.test.ts`, gami-app cases ported plus ports, case, `www` vs wildcard |
| A16 | Missing, `null`, `file://`, malformed origins → `204` | integration | pass (uncommitted, `feat/02-lookup-api`): unit and `badge.test.ts` (`Access-Control-Allow-Origin: *` when missing or `null`) |
| A17 | `NULL` and empty `embed_domains` → `204` everywhere | integration | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts` |
| A18 | Two institutions on one hash: either one's domain shows the seal | integration | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts` |
| A19 | Localhost passes with `EMBED_ALLOW_LOCALHOST=true`, fails with it `false` and `NODE_ENV=production` | integration, both set explicitly | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts`, also `NODE_ENV=development` without the flag |

## Automated — responses, cache, limits

| # | Check | How | Outcome |
|---|---|---|---|
| A20 | Every R14 row: status, exact body, `Access-Control-Allow-Origin`, `Vary: Origin`, `Cache-Control` | integration, one test per row | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts` checks status, exact body and all three headers on every request; live container checked with `curl` on the sample data |
| A21 | `200` body has exactly one key, `hash` | integration, deep-equal on the parsed body | pass (uncommitted, `feat/02-lookup-api`) |
| A22 | Database stopped → `204` + `no-store`, error logged; after restart the correct answer returns at once | integration | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts`, database cut with the test TCP proxy |
| A23 | The 121st request in a minute from one IP → `429`; a new window resets | unit with a fake clock + one integration burst | pass (uncommitted, `feat/02-lookup-api`): unit with a fake clock; integration burst (in-process); live container: 125 `curl` requests gave 429 after the window's 120th |
| A24 | `TRUST_PROXY=true` uses the rightmost `X-Forwarded-For` entry; `false` ignores the header | unit | pass (uncommitted, `feat/02-lookup-api`): `cache-and-limits.test.ts`, with the Cloudflare header added (R17 amended) |
| A25 | Cache expiry at 60 s, positive and negative; cap evicts the oldest | unit, fake clock | pass (uncommitted, `feat/02-lookup-api`): `cache-and-limits.test.ts` |
| A26 | Origin checked on a cache hit: the same key answers `200` to an allowed origin and `204` to another, back to back | integration | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts` |
| A27 | A website list change shows within 60 s | integration with the TTL clock advanced | pass (uncommitted, `feat/02-lookup-api`): `badge.test.ts`, change invisible at 59 s, visible at 60 s |
| A28 | Both lookups use their index | `EXPLAIN` in integration (R5) | pass (uncommitted, `feat/02-lookup-api`): `EXPLAIN` with `enable_seqscan = off` names `gprs_file_hash_idx` and `idx_gprs_memarc_file_id` |
| A29 | No route answers `404` or `500` for any `GET /api/public/badge` request in the suite | assertion over all integration responses | pass (uncommitted, `feat/02-lookup-api`): asserted over every badge response in `badge.test.ts` |

Run on 2026-10-22: `npm run typecheck` exit 0; `npm run test:unit` 71/71; `npm run test:integration`
53/53; no fixture rows left behind afterwards (checked by query). Outcomes say "uncommitted" until the
work is committed; the commit replaces that.

## Regression against gami-app

| # | Check | How | Outcome |
|---|---|---|---|
| G1 | Same answers as gami-app for the cases they share | the same fixture rows and requests against gami-app at `ff7ff3e` (`npm run dev`) and this service; status and headers diffed. Expected differences, listed in advance: rows gami-app rejects on signature (not in the fixture), and A10 | not run |

## Not validated in this phase

- That a valid-status record is cryptographically valid. Not checked by design
  ([decision](../decisions.md#validity-trusts-the-database-status)).
- Behaviour behind the production proxy (forwarded IPs): phase 03, on the server.
- Behaviour with more than one instance.
