# Contributing

Thank you for helping with the Authentic Memory verifiable seal. This is a small service with a narrow
job, and most of what follows exists to keep it that way.

## Before you start

Read [specs/mission.md](specs/mission.md). It is one page, and it lists the rules every change must
keep. The ones that most often decide whether a change can be accepted:

- **Read-only.** The service never writes to GAMI's database.
- **Neutral.** The seal says "a record exists", never "this file is verified". No institution name, no
  date, no check mark.
- **Nothing leaves but the hash.** The API returns the file hash and no reason for a refusal.
- **Fail silent on the host page.** No error, broken element or console message on an institution's
  website because of us.
- **No feature beyond the seal.** A new capability needs a phase and a reason first.

Some decisions are not open for change without the founder, such as the script tag with Shadow DOM
instead of an iframe, and the wording of the seal. They are listed at the top of
[specs/decisions.md](specs/decisions.md). If your idea touches one, open an issue before writing code.

## Reporting a bug or proposing a change

Open a GitHub issue. Say what you expected, what happened, and how to see it: the embed tag you used,
the browser, and the response of the lookup API if you have it.

**Security problems are the exception.** Do not open a public issue. Contact Authentic Memory
privately.

<!-- TODO: add the private contact address, or enable GitHub private vulnerability reporting. -->

## Setting up

You need Docker, and Node 22 or later.

```bash
docker compose up -d postgres    # disposable database with sample records
cp .env.example .env
npm ci
npm run dev                      # service on http://127.0.0.1:3100
```

The [README](README.md) explains how to ask for a seal with `curl` and how to see it on a test page.

## Making a change

### Branches

| Branch | Purpose |
|---|---|
| `dev` | Where work comes together. Cut your branch from here and open your pull request against it. |
| `stage` | A push deploys to staging. Maintainers merge `dev` into it. |
| `main` | What production runs. Production is deployed by hand, never by a push. |

Name a phase branch `feat/NN-<name>`, for example `feat/04-file-and-look`. For a fix or a small change,
use a short descriptive name such as `fix/rate-limit-ipv6`.

### Specs come with the code

This repository is built against a written contract in [specs/](specs/README.md). A change to
behaviour is not finished until the contract says the same thing as the code:

- **Requirements** (`specs/NN-<phase>/requirements.md`) state what is true now, each with its reason.
  If you change a rule, change its requirement in the same pull request.
- **Validation** (`specs/NN-<phase>/validation.md`) holds evidence: a commit, a command and what was
  observed. Record `not run` honestly. It is not a pass.
- **Decisions** ([specs/decisions.md](specs/decisions.md)) are for reversals and for tradeoffs with a
  condition that would reverse them. Add an entry, with the date, when you make one.
- **The database contract** ([specs/reference/gami-app-contract.md](specs/reference/gami-app-contract.md))
  lists every table and column the service reads. A query that reads anything new changes that file,
  the SQL module and the grants in [ops/readonly-role.sql](ops/readonly-role.sql) together.

### Tests

```bash
npm run typecheck
npm run test:unit
npm run test:integration    # needs the compose Postgres
```

All three must pass. CI runs the typecheck and the unit tests; the integration tests run only on your
machine, so run them before you open a pull request.

The rules are in [specs/testing.md](specs/testing.md). In short:

- A test creates the records it needs and deletes them afterwards.
- Integration tests run against a local database only. The suite refuses anything else.
- Assert the whole response. Headers and the absence of a body are part of the contract.
- Every "renders nothing" case gets a test.
- Use the injected clock for anything that depends on time. Do not `sleep`.

Tests cannot judge how the seal looks or reads. If you change `public/badge.js`, look at the seal on a
real page served from another origin, in more than one browser, and say in the pull request which
browsers you used.

### Code

- TypeScript in `strict` mode. No ORM, no frontend framework, no build step for `badge.js`.
- `public/badge.js` runs on other people's websites. It is written in plain ES5-style JavaScript, builds
  the DOM from text nodes only (no `innerHTML`), loads nothing further, and must stay within the size
  budget in [src/lib/badge-script.ts](src/lib/badge-script.ts).
- SQL values are always bind parameters.
- Comments explain why a rule exists, and point to the requirement it implements.
- Do not name archive-software vendors in code, documentation or payloads.

### Dependencies

The service has three runtime dependencies, and adding a fourth needs a good reason. If you add or
update one:

- pin the exact version, and commit the lockfile;
- choose a release that is at least two weeks old;
- update the table in [specs/tech-stack.md](specs/tech-stack.md).

### Commits

Use a short prefix that says what kind of change it is and where, as the history does:

```
feat(03): serve badge.js with en/de seal
fix(seal): cut IPv6 rate-limit keys to /64
docs(01): record phase 01 validation outcomes
ci: deploy the stage branch to staging
```

### Pull requests

Before you ask for a review, check that:

- [ ] the branch is cut from `dev` and the pull request targets `dev`;
- [ ] typecheck, unit tests and integration tests pass;
- [ ] requirements, validation and, where needed, decisions are updated;
- [ ] a change to the seal's look or wording has been seen on a real page;
- [ ] the README and [DEPLOY.md](DEPLOY.md) still describe what the code does.

Keep a pull request to one subject. Explain what changed and why, and what you did not check.

## Wording

The seal is used in memorial and archival work. Write plainly and precisely, without a marketing
voice, and never claim more than the service checks. This applies to code comments, documentation and
the text of the seal itself. Changes to the German text need a native speaker's review.

## Licence

The project is under the [Apache License 2.0](LICENSE). As that licence states in section 5, any
contribution you submit is under the same licence, unless you say otherwise in writing.

Third-party material must be compatible with it. If you add any, name it and its licence in
[NOTICE](NOTICE).
