# Roadmap

Living document. Each phase is built through its own folder (`specs/NN-slug/{plan,requirements,validation}.md`)
on its own branch off `dev`. Revise this file freely; that is the point of it.

Baseline: the seal as built in gami-app at `ff7ff3e` (PR #152 and the follow-up CSP commit). Nothing
has been removed from gami-app yet; until the cut-over, both copies exist.

## Why this order

**Each phase must be runnable and checkable on its own before the next builds on it.**

1. The foundation first, because the two properties hardest to retrofit are "it is read-only" and "it
   runs the same in Docker as on a laptop". Both are cheaper to prove on an empty service.
2. The API second, because it holds every decision (validity, website check, caching, status codes) and
   can be tested with `curl` alone, without a browser.
3. The script last, because it is a thin client of the API, and because the parts of it that tests
   cannot judge (how it looks, how the German reads) need a person and a real page.

## Phases

| # | Phase | Ends with | Status |
|---|---|---|---|
| 01 | **Foundation** | A Docker image that boots, refuses bad config, connects read-only, and answers `/healthz` | built 2026-10-22, on `feat/01-foundation` |
| 02 | **Lookup API** | `GET /api/public/badge` answers by the same rules as gami-app, with the DB-status validity rule | built 2026-10-22 (`606efad`); G1 not run |
| 03 | **Badge & delivery** | `badge.js` with en/de served from here renders the seal on an allowed site; production compose and deploy notes | built locally 2026-10-22, uncommitted; production rows (S1–S3), German review (S4), B7, S5, S6 open |
| — | **Staging** | `stage` branch → GHCR → `gami-infra` `overlays/staging-seal/` → ArgoCD `gami-seal-staging`, at `seal-staging.authenticmemory.org` | set up 2026-10-27; first deploy pending (DNS, secrets, one-time registration) |
| — | **▸ Ready for cut-over** | 01–03: the service can replace gami-app's seal for new embeds | |
| 04 | **File address and look** | the seal only with `data-file-url`, which the verifier checks (gami-app); Leah's palette, Inter inlined, German "Verifizierbare Datei" | proposed 2026-11-14 on `feat/04-file-and-look`, uncommitted |

## Open questions

Not in any phase yet. Each needs an owner's answer before it can become one.

1. **The subdomain.** Assumed `seal.authenticmemory.org`; the specs only depend on it through config.
2. **Existing embeds.** Tags already pasted point at `https://verify.authenticmemory.org/badge.js`.
   Either the verifier host forwards `/badge.js` and `/api/public/badge` to this service, or every
   institution updates its snippet. The first keeps old tags working and is a reverse-proxy change in
   gami-app's deployment, not in this repository.
3. **Removing the seal code from gami-app** once the cut-over is done, including its
   `clearBadgeCache()` call (nothing here can receive it).
4. **Cryptographic verification.** Phase 02 trusts the database status. If the seal must not depend on
   database integrity, the verify path (signature against the DID-published key) must be ported or
   called. See [decision](decisions.md#validity-trusts-the-database-status).
5. **More than one instance**: a shared cache and a shared rate limiter.
6. **One source of truth for the seal's look**: a shared CSS and logo with the verifier, the Geist font
   (needs an `@font-face` on the host page under a unique name), the SVG arrow instead of "→", 13.5 px.
   Phase 04 proposes the website's look instead: Inter (Geist is gone from the website and verifier),
   inlined and registered with `FontFace`, so the host page needs nothing; the SVG arrow; 14 px.
7. **Later**: Subresource Integrity for `badge.js` (needs a versioned URL), and server-side binding of
   the displayed file (fetch and hash).
   Phase 04 binds the displayed file in the visitor's browser instead (the verifier, gami-app).
8. **Native-speaker review** of the German wording.
