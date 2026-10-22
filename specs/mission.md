# Mission

## What this service is

The Authentic Memory seal: a small "Verifiable record · Check →" pill that an institution shows under
an image or video on **its own** collection website. Clicking "Check" opens the record on the public
verifier, where a reader can check the file themselves.

GAMI anchors archival files: a GPR record binds a file's SHA-256 hash to an institution's Ed25519
signature and an OpenTimestamps Bitcoin proof. This service does not create, sign or change records. It
answers one question for a web page, "is there a record for this key that may be shown here?", and
ships the script that draws the seal.

It was built inside `gami-app` (reference implementation at commit `ff7ff3e`, files listed in
[`reference/gami-app-contract.md`](reference/gami-app-contract.md)) and is split out so it can run on
its own subdomain and be deployed on its own.

## What the seal claims, and what it does not

**The seal vouches for the record, not for the pixels on the host page.** It says "a record exists for
this file and it is in a published state". It never says "the file you are looking at was verified".
The click-through to the verifier is where a reader compares the actual file.

So the seal carries no institution name, no date and no check mark. That is a founder decision, not a
styling choice, and it is not revisited without the founder.

## Who it is for

**Institutions** (memorial archives, museums). They paste one `<script>` tag into an object-page
template. That is the whole procedure on their side; anything more is our problem, not theirs.

**Visitors to those websites.** They see a neutral seal and can follow it to the verifier. They must
never see an error, a broken element or a console warning caused by us.

**GAMI operators.** They decide which websites may show an institution's seals, in GAMI's admin UI.
This service only reads that decision.

## Non-negotiables

1. **Read-only.** The service never writes to GAMI's database. This is enforced by the database
   connection and by the database role, not by code discipline alone.
2. **Neutral.** Wording, payload and rendering say "a record exists", never "this file is verified".
3. **Nothing leaves but the hash.** The public API returns the record's file hash and nothing else:
   no institution, metadata, signature, status or reason for a refusal.
4. **Fail silent on the host page.** Any failure (no record, not allowed, rate limited, offline, our
   bug) renders nothing and throws nothing. "No seal" is a `204`, never a `404` or `500`, because those
   print red errors into the institution's console.
5. **The host page cannot style or script the seal, and the seal cannot reach into the host page.**
   Closed Shadow DOM, DOM built from text only, no `innerHTML`, no cookies, no referrer.
6. **Only websites the institution's operators approved show the seal.** A copied tag on any other
   site renders nothing. An empty list means the seal shows nowhere.
7. **No archive-vendor name** in code, docs or payloads. The public parameter is `file_id`; the stored
   metadata key it maps to is data and keeps its stored name.
8. **No feature beyond the seal.** Nothing in this repository manages allowlists, previews files,
   verifies signatures or serves the verifier. A new capability needs a phase and a reason.

## Tone

Plain and precise, as in GAMI's own specs. This is memorial and archival work: no marketing voice, and
no claim that outruns what the service actually checks. Where something is not checked, the specs say
so in those words (see [decision: trust DB status](decisions.md#validity-trusts-the-database-status)).
