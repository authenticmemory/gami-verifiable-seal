# Phase 04: File address and look, requirements

**Ends with:** the seal appears only under files the institution serves at a public address, and it
looks like the rest of Authentic Memory (Leah's palette, Inter, the mark in petrol). The verifier plays
that address and checks it against the record in the visitor's browser (gami-app, separate PR), so a
visitor can see that what they watched is the anchored file.

Proposed 2026-11-14 (Pablo, Claude). Amends phase 03 R4, R9, R11 and R13; everything else in phase 03
stands. Evidence in [`validation.md`](validation.md).

---

## Positions

**The seal only appears where the visitor can check what they saw.** Today a record opened from the seal
shows a generic frame and a hash, and a preview the verifier only plays is labelled "not checked by
Authentic Memory". In this phase the seal requires the file's address, and the verifier hashes the file
from there. Institutions whose website shows a converted copy, a stream in segments (HLS, DASH) or a
watermarked file do not qualify yet.

**The file address still never reaches our lookup API.** Phase 03 R4 holds: it goes only to the
verifier, which uses it only when its host is in the institution's `preview_hosts`. The seal service
reads nothing new from the database.

**One look with the website and the verifier** (roadmap open question 6), without a request to anyone
but the seal host.

---

## Requirements

**R1: `data-file-url` is required** (amends phase 03 R4). Without an `https:` URL in it the script sends
no request and renders nothing. Otherwise R4 is unchanged: never sent to the API, appended to the link as
`?src=`.

**R2: Look** (replaces phase 03 R9). Values from the website's `tailwind.config.mjs`:

| Part | Value |
|---|---|
| Pill | height 40 px, padding 0 15 px 0 10 px, gap 10 px, radius 999 px, border 1 px `#e2e5e8`, background `#fff` |
| Mark | 22 px, the 32 squares as before, in `currentColor` = petrol `#173a4b` |
| Label | `500 14px` Inter (R3), `#0e1712`, truncates with an ellipsis |
| Separator | 1 × 16 px, `#e2e5e8` |
| Action | petrol `#173a4b`, the website's forward arrow as SVG (14 px, stroke 2), not "→", which depends on the visitor's fonts |
| Hover and focus | border `#173a4b`, shadow `0 6px 14px rgba(15,27,45,.1)`, 1 px up, arrow 2 px right; focus outline 2 px `#173a4b`, offset 3 px |

**R3: Font.** Inter Medium (SIL Open Font License), cut down to the characters of the seal texts,
inlined as WOFF (2.9 KB) and registered with the `FontFace` API under the name `AMSealInter`. No request,
nothing for the page's `font-src`, and it reaches the closed shadow root (`@font-face` inside a shadow
root is ignored by Chrome). Registered once per page. System fonts as fallback. A new language needs a
new cut; the command is in the script.

**R4: Dark pages.** `data-theme="dark"` opts in: mark and label white, border `rgba(255,255,255,.24)`,
background `rgba(255,255,255,.06)`, action `#c0e1ff`. Light stays the default (phase 03 R9's reason
holds: the visitor's OS setting says nothing about the host page).

**R5: Entrance.** The pill fades in once the lookup has answered, and the mark assembles from its empty
centre, as the website's header logo does: each square's turn and delay come from its byte of
SHA-256("Authentic Memory"). Pointed at, the mark breathes. None of it under `prefers-reduced-motion`.

**R6: Wording** (amends phase 03 R11).

| Key | `en` | `de` |
|---|---|---|
| label | Verifiable record | Verifizierbare Datei |
| action | Check | Prüfen |
| aria-label | Verifiable record, check it on Authentic Memory (opens in a new tab) | Verifizierbare Datei, bei Authentic Memory prüfen (öffnet in neuem Tab) |

"Datei", not "Datensatz": it says what is checked, the file, never its content. Decided by Pablo for the
website on 2026-10-16.

**R7: Size** (amends phase 03 R13). At most 24 KB uncompressed. The script is 19.4 KB, 9.3 KB with
gzip; 3.9 KB of it is the inlined font, which hardly compresses.

## Not in this phase

- The verifier's check of the file (gami-app).
- Converted web copies: later they could be anchored as their own records linked to the master (GPR
  `parent`).
- HLS and DASH streams (would need a hash per segment).
