# What this service reads from gami-app

Read off `gami-app` at `ff7ff3e` on 2026-10-22, from `gami-webapp/src/lib/db/schema.ts`,
`src/lib/registry.ts`, `src/lib/badge.ts`, `src/lib/domain-list.ts` and `public/badge.js`. gami-app
owns all of it; this service never creates, alters or writes any of it. If gami-app changes anything
below, this file and the SQL module change in the same pull request.

## Tables and columns

### `gprs`

| Column | Type | Used for |
|---|---|---|
| `id` | `text` (primary key, `urn:uuid:…`) | Tie-break when two records have the same creation time |
| `institution_id` | `integer` → `institutions.id` | Join to the institution's website allowlist |
| `data` | `text` (the full signed GPR as JSON) | `subject.file_hash`, `proof.created`, `subject.metadata.memarc_file_id` |
| `status` | `text`: `unsigned` \| `signed` \| `stamped` \| `upgraded` | Validity rule |
| `file_hash` | `text`, default `''`, form `sha256:<64 lowercase hex>` | Lookup by hash; the hash returned to the page |
| `created_at` | `text` (ISO time) | Fallback ordering when `proof.created` is missing or unparseable |

### `institutions`

| Column | Type | Used for |
|---|---|---|
| `id` | `serial` | Join key |
| `embed_domains` | `text[]`, nullable, **no default** (`NULL` means empty) | Websites whose pages may show the seal |

`institutions.preview_hosts` exists next to it and is **not** read: it belongs to the verifier's
preview feature, which is out of scope.

## Indexes the queries must hit

| Index | Definition | Query must use |
|---|---|---|
| `gprs_file_hash_idx` | `btree (file_hash)` | `gprs.file_hash = $1` |
| `idx_gprs_memarc_file_id` | `btree (((((data)::jsonb -> 'subject') -> 'metadata') ->> 'memarc_file_id'))` | the **identical** expression, `((((data)::jsonb -> 'subject') -> 'metadata') ->> 'memarc_file_id') = $2`, or the planner falls back to a full scan of `gprs` |

Because `idx_gprs_memarc_file_id` evaluates `data::jsonb` for every row written, `gprs.data` is always
valid JSON while that index exists: Postgres rejects the insert otherwise (found 2026-10-22, phase 02).

`gprs` is large (bulk imports of up to about a million rows). A lookup that stops using either index is
a production incident, so phase 02 checks both with `EXPLAIN`.

## Values inside `gprs.data` (the signed GPR)

| Path | Meaning |
|---|---|
| `subject.file_hash` | The hash the record was signed over, `sha256:<hex>` |
| `subject.metadata.memarc_file_id` | The file id the seal's public `file_id` maps to. The key name is stored data and part of the signed form: it is not renamed, and the vendor it names is not repeated anywhere else |
| `proof.created` | When the record was signed (ISO time, chosen by the signer) |

`subject.metadata` is inside the signed canonical form, so editing it in the database breaks the
signature. gami-app's seal notices that; this service, which trusts the status column, does not (see
[decision](../decisions.md#validity-trusts-the-database-status)).

## Behaviour ported from gami-app

| Behaviour | gami-app source | Phase here |
|---|---|---|
| Hash normalisation (`sha256:` optional, any case, 64 hex) | `registry.ts` `normaliseHash` | 02 |
| Query parsing (`file_id` trimmed, ≤ 100 chars, at least one key) | `badge.ts` `parseBadgeQuery` | 02 |
| Earliest record wins; only rows with its hash count | `registry.ts` `primaryCandidate`, `lookupRecordByEmbedKeys` | 02 |
| Website matching (exact, `*.` subdomains only, `www.` equivalence) | `domain-list.ts` `embedOriginAllowed` | 02 |
| Status codes, CORS and cache headers | `app/api/public/badge/route.ts` | 02 |
| The script, styles, logo path and texts | `public/badge.js` | 03 |

**Deliberately not ported:** `verifyGpr` and everything it imports (signature, DID resolution, OTS
parsing), `clearBadgeCache()`, `preview_hosts` and the verifier's `?src=` preview, the allowlist editor
and admin routes.

## Read-only database role (for the operator, not the service)

Phase 03 ships this as `ops/readonly-role.sql`, run once by an operator with a superuser on GAMI's
database. The service never runs it.

```sql
CREATE ROLE gami_seal_ro LOGIN PASSWORD '<set by operator>';
GRANT CONNECT ON DATABASE gami TO gami_seal_ro;
GRANT USAGE ON SCHEMA public TO gami_seal_ro;
GRANT SELECT (id, institution_id, data, status, file_hash, created_at) ON gprs TO gami_seal_ro;
GRANT SELECT (id, embed_domains) ON institutions TO gami_seal_ro;
ALTER ROLE gami_seal_ro SET default_transaction_read_only = on;
```

Column-level grants make the contract above enforceable: a query reading anything else fails loudly
rather than quietly widening what the service can see.
