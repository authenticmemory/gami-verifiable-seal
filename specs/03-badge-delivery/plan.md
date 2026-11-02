# Phase 03 — Badge & delivery: plan

**Status:** specified 2026-10-22. Branch `feat/03-badge-delivery` off `dev`, after phase 02 has landed.

## Approach

Port gami-app's `public/badge.js` at `ff7ff3e` with two changes only: the "Check" link comes from
`VERIFIER_BASE_URL` instead of the script's own host, and the
`/r/` vs `/verify/r/` host guess goes away with it. Everything else (attribute handling, Shadow DOM,
styles, logo, texts) is carried over as it is, because pages already embed it and its look was agreed.
Then serve it, and ship what an operator needs to run the service next to gami-app.

## Why the phase stops here

After this phase the service can take new embeds. Moving existing embeds, removing gami-app's copy and
making the seal and verifier share one stylesheet are each decisions with other owners (roadmap open
questions 2, 3, 6), not code this repository can finish alone.

## What must not break

- Phase 02's answers. The script is a client; no API behaviour changes here except two extra headers
  (R14).
- The embed contract. A tag written for gami-app's seal works here with only `src` changed.

---

## Task groups

### 1. The script

1. `public/badge.js`: port, with the placeholder for the verifier base URL (R7) and the link built from
   it (R6). Keep the header comment documenting the tag.
2. Diff against gami-app's file and confirm the only differences are R6 and R7, and the R3 and R8
   amendments. Record the diff in the pull request.

### 2. Serving it

1. Config: `VERIFIER_BASE_URL` becomes required and validated (R7).
2. `src/routes/script.ts`: read the file once at startup, substitute, refuse to start if the placeholder
   count is not 1, compute the `ETag`, serve with R12's headers and `304` support.
3. R14's two headers added in phase 02's single header-building function.

### 3. Tests

1. Integration: `/badge.js` headers, `ETag`/`304`, the substituted URL appears once and the placeholder
   is gone, size ≤ 12 KB.
2. Script behaviour in a DOM (a scripted browser against the example page, or `jsdom` if a browser in
   CI is too heavy; either is a dev dependency to be approved, see below): each case in R2 to R6 and
   R11.
3. Startup refusal: missing, `http:` in production, trailing slash, query string, placeholder absent.

### 4. Local end-to-end

1. `examples/index.html` (R19) and fixture rows it needs. Since the localhost exception was removed
   (02 R13, 2026-10-23), the page must be opened on a listed name such as `seal-test.localhost`.
2. README section: run compose, serve the example on port 8080, what you should see.

### 5. Production

1. `docker-compose.prod.yml` (R15), `ops/seal.caddy` (R16), `ops/readonly-role.sql` (R17).
2. `DEPLOY.md` (R18).
3. Deploy to the server; record the date and results of S1 to S3 in validation.

---

## Decisions taken at plan time

**Substitute at startup, not at build time and not per request.** At build time would bake one
environment's verifier URL into the image; per request is work for nothing. Startup keeps one image for
local, staging and production.

**Five-minute browser cache, no versioned URL.** Institutions paste the URL once and never change it,
so it cannot carry a version. Reversed if Subresource Integrity is adopted (open question 7), which
needs a versioned, immutable URL.

**Outcome, 2026-10-22: no dependency added.** The B rows were run by hand in the desktop app's
built-in browser against `examples/index.html` (the Playwright plugin here had no browser installed),
with a test-page hook that forces shadow roots open to read the links; the shipped script carries no
hook. Automating the B rows stays open and still needs the approval below.

**DOM testing needs one dev dependency, chosen at that point.** Either Playwright (already used as a
tool in this workspace, real browser, closest to the truth) or `jsdom` (lighter, no closed Shadow DOM
fidelity guarantees). The phase asks for approval before adding either, per
[`tech-stack.md`](../tech-stack.md#constraints-on-dependencies). Recommendation: Playwright, because
closed Shadow DOM and `document.currentScript` under `async` are exactly where `jsdom` is least
trustworthy.

**The service does not touch gami-app's Caddy.** It ships a site-block file; an operator places it.
Two repositories editing one reverse proxy is how a deploy of one takes the other down.
