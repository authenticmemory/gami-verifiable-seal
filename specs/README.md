# specs/

The written contract for the Authentic Memory seal service, in the same shape as `gami-app/specs/`:
a constitution that outlives phases, one folder per phase, and evidence.

**How to read it.** Requirements state what is true now, each with its reason. Validation files hold
evidence with a commit, a command and an observed outcome. `decisions.md` holds the few choices a
requirement cannot carry: reversals, and tradeoffs with a condition that would reverse them. If a
requirement and a decision disagree, the requirement is wrong; fix the requirement.

## Constitution

| File | Holds |
|---|---|
| [`mission.md`](mission.md) | What the seal is, what it claims, and the non-negotiables every phase inherits |
| [`tech-stack.md`](tech-stack.md) | Runtime, dependencies, deployment shape, the dependency rules |
| [`roadmap.md`](roadmap.md) | The phases, their status, and the open questions |

## Standards every phase inherits

| File | Holds |
|---|---|
| [`testing.md`](testing.md) | How checks are written, where they live, and what they cannot catch |
| [`reference/gami-app-contract.md`](reference/gami-app-contract.md) | Every table, column, expression and value this service reads from GAMI's database |

## Phases

Each folder has `plan.md` (approach, task groups, decisions taken at plan time), `requirements.md`
(the current contract) and `validation.md` (the scorecard, with evidence).

| Phase | Ends with | Status |
|---|---|---|
| [`01-foundation/`](01-foundation/requirements.md) | A Docker image that boots, validates its config, reaches Postgres read-only and answers `/healthz` | built 2026-10-22 (`4c6e56d`), validation all pass; not yet merged to `dev` |
| [`02-lookup-api/`](02-lookup-api/requirements.md) | `GET /api/public/badge` answers 200 `{hash}` or 204 by the same rules as gami-app, with the DB-status validity rule | built 2026-10-22 (`606efad`); all rows pass except G1 (not run) |
| [`03-badge-delivery/`](03-badge-delivery/requirements.md) | `badge.js` (en/de) served from this service renders the seal on an allowed website; production compose joins GAMI's network | built locally 2026-10-22, uncommitted; not deployed |

## Also here

- [`decisions.md`](decisions.md): the decisions taken when the service was split out of gami-app.

## Working on a phase

One phase per branch, cut from `dev`: `feat/NN-<name>`. A phase is finished when its validation rows
have outcomes, its requirements read as current truth, and someone has looked at the seal on a real
page. Tests passing is necessary, not sufficient.
