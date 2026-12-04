/*!
 * Authentic Memory seal — embed under an image or video on a collection page:
 *   <script src="https://<seal host>/badge.js"
 *           data-hash="sha256:<hex>"                    (required)
 *           data-file-url="https://…/file.mp4"         (required: the address that serves this very file)
 *           data-lang="de"                              (optional: "en" default, or "de")
 *           data-theme="dark"                           (optional: for dark pages)
 *           async></script>
 *
 * Renders a neutral "Verifiable record · Check" seal only when a published record exists for that hash
 * and this website is allowed to show it.
 * Not found, unsigned, malformed, rate-limited or offline: renders nothing, never throws.
 * The seal vouches for the record; the "Check" link is where a reader checks the file.
 *
 * Served by gami-verifiable-seal. The verifier link's base is filled in by the server at startup
 * (VERIFIER_BASE_URL); everything else is this file as written.
 *
 * Copyright 2026 Authentic Memory gemeinnützige UG
 * SPDX-License-Identifier: Apache-2.0 AND OFL-1.1
 * The embedded font is a subset of Inter, Copyright (c) 2016 The Inter Project Authors
 * (https://github.com/rsms/inter), under the SIL Open Font License 1.1 (https://openfontlicense.org).
 */
(function () {
  "use strict";

  // Public verifier origin (plus path, if any), written in by the server at startup. Never edit by hand.
  var VERIFIER = "__GAMI_VERIFIER_BASE_URL__";

  var script = document.currentScript;
  if (!script || !script.getAttribute("data-hash") || script.hasAttribute("data-gami-done")) {
    script = document.querySelector("script[data-hash]:not([data-gami-done])");
  }
  if (!script) return;
  script.setAttribute("data-gami-done", "");

  function attr(name) { return (script.getAttribute(name) || "").trim(); }
  // Checked here with the API's own rule, so a malformed tag sends no request: the API's 400 would
  // print a red "Failed to load resource" on the institution's page.
  var hash = attr("data-hash");
  if (!/^(sha256:)?[0-9a-f]{64}$/i.test(hash)) return;

  // Seal text per language. data-lang="de" (also "de-DE", any case) picks German; anything else,
  // or no attribute, falls back to English.
  var TEXT = {
    en: { label: "Verifiable record", action: "Check", aria: "Verifiable record, check it on Authentic Memory (opens in a new tab)" },
    de: { label: "Verifizierbare Datei", action: "Prüfen", aria: "Verifizierbare Datei, bei Authentic Memory prüfen (öffnet in neuem Tab)" },
  };
  var lang = attr("data-lang").toLowerCase().split("-")[0];
  var t = Object.prototype.hasOwnProperty.call(TEXT, lang) ? TEXT[lang] : TEXT.en;

  // The address that serves this very file (phase 04: required). Only forwarded to the verifier
  // (never to our lookup API), and only as https. The verifier plays it from there and hashes it in
  // the visitor's browser, so the visitor can see that what they watched is the anchored file. The
  // verifier ignores hosts not in the institution's preview_hosts. Without it: no request, no seal.
  var fileUrl = "";
  try {
    var parsed = new URL(attr("data-file-url"));
    if (parsed.protocol === "https:") fileUrl = parsed.toString();
  } catch (e) { /* absent or not a URL */ }
  if (!fileUrl) return;

  var dark = attr("data-theme").toLowerCase() === "dark";

  var origin;
  try { origin = new URL(script.src).origin; } catch (e) { return; }

  var query = new URLSearchParams();
  query.set("hash", hash);

  // The link uses the hash the API returns (normalised); the API lives on this script's host, the
  // verifier on a separate host configured on the server.
  function proofUrlFor(recordHash) {
    var hex = String(recordHash).replace(/^sha256:/, "");
    return VERIFIER + "/r/" + hex + "?src=" + encodeURIComponent(fileUrl);
  }

  // Inter Medium, the website's typeface, cut down to the characters of the seal texts (2.9 KB) and
  // registered with the FontFace API: no extra request, nothing to add to the page's font-src, and it
  // reaches the closed shadow root (Chrome ignores @font-face inside a shadow root). Inter is under the
  // SIL Open Font License. A new language needs a new cut with all labels and actions:
  //   pyftsubset Inter-Medium.ttf --text="<labels and actions>" --flavor=woff --no-hinting \
  //     --layout-features=kern,liga,calt,cv11,ss01 --desubroutinize --name-IDs='' --output-file=seal.woff
  var FONT = "AMSealInter";
  var FONT_WOFF = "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";
  try {
    var have = false;
    if (window.FontFace && document.fonts) {
      document.fonts.forEach(function (f) { if (f.family.replace(/["']/g, "") === FONT) have = true; });
      if (!have) {
        var bin = atob(FONT_WOFF), bytes = new Uint8Array(bin.length);
        for (var b = 0; b < bin.length; b++) bytes[b] = bin.charCodeAt(b);
        var face = new FontFace(FONT, bytes.buffer, { weight: "500", display: "swap" });
        document.fonts.add(face);
        face.load()["catch"](function () { /* system font */ });
      }
    }
  } catch (e) { /* system font */ }

  fetch(origin + "/api/public/badge?" + query.toString(), { credentials: "omit", referrerPolicy: "no-referrer" })
    .then(function (res) { return res.status === 200 ? res.json() : null; })
    .then(function (data) { if (data && /^sha256:[0-9a-f]{64}$/.test(data.hash)) render(data); })
    .catch(function () { /* render nothing */ });

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  // Authentic Memory mark, from the GAMI logo file (GAMI-logo.svg): 32 rotated squares in its own
  // viewBox, built node by node with createElementNS like the rest of the seal, so no extra request.
  // Each entry is [x, y, width, height, transform].
  var LOGO_VIEWBOX = "-3.1 6.6 326.4 326.4";
  // SHA-256 of "Authentic Memory": one byte per square (website src/data/brandMark.ts). It sets each
  // square's turn and delay when the mark assembles, as the website's header logo does.
  var LOGO_HASH = "85dbbab562d84cde2455253a620a67b5b82c73b8c658c20c49dabf6add045dd1";
  var LOGO_CENTRE = [166, 162.5];
  var LOGO_RECTS = [
    [138.28,172.25,16.19,16.19,"translate(-83.81 149.25) rotate(-43.24)"],
    [160.7,116.79,16.86,16.86,"translate(-23.84 41.28) rotate(-13.01)"],
    [184.99,190.09,17.5,17.5,"translate(-65.2 98.74) rotate(-24.61)"],
    [104.74,144.2,18.13,18.13,"translate(-56.23 66.49) rotate(-26.37)"],
    [206.34,121.36,18.8,18.8,"translate(-14.13 234.68) rotate(-55.55)"],
    [139.36,215.34,19.44,19.44,"translate(-50.22 42.97) rotate(-14.06)"],
    [123.58,90.35,20.07,20.07,"translate(-16.12 174.6) rotate(-63.28)"],
    [225.76,177.78,20.74,20.74,"translate(-33.85 52.98) rotate(-11.95)"],
    [81.86,182.07,21.38,21.38,"translate(-115.8 240.83) rotate(-77.34)"],
    [190.32,75.74,22.01,22.01,"translate(25.81 218.08) rotate(-60.12)"],
    [180.81,234.82,22.68,22.68,"translate(-90.95 377.97) rotate(-76.99)"],
    [74.97,104.87,23.32,23.32,"translate(-52.78 157.13) rotate(-69.61)"],
    [247.01,130.03,23.99,23.99,"translate(-4.63 275.25) rotate(-55.55)"],
    [96.68,231.12,24.62,24.62,"translate(-140.67 337.29) rotate(-86.48)"],
    [140.11,48.3,25.26,25.26,"translate(13.35 148.17) rotate(-53.79)"],
    [233.79,217.7,25.93,25.93,"translate(-76.77 133.59) rotate(-26.37)"],
    [43.67,153.71,26.56,26.56,"translate(-65.93 40.38) rotate(-25.31)"],
    [231.81,69.73,27.2,27.2,"translate(99.64 297.62) rotate(-74.53)"],
    [146.62,263.7,27.87,27.87,"translate(-154.91 219.79) rotate(-49.57)"],
    [75.86,57.42,28.5,28.5,"translate(-21.99 45.41) rotate(-25.31)"],
    [271.42,164.04,29.14,29.14,"translate(-44.31 110.84) rotate(-20.39)"],
    [49.19,218.42,29.81,29.81,"translate(-168.98 168.35) rotate(-59.06)"],
    [178.49,23.55,30.44,30.44,"translate(-.55 74.7) rotate(-21.8)"],
    [214.76,259.33,31.11,31.11,"translate(-60.78 484.35) rotate(-85.78)"],
    [24.05,106.4,31.75,31.75,"translate(-87.58 105.31) rotate(-64.34)"],
    [272.1,89.73,32.38,32.38,"translate(-16.67 69.48) rotate(-13.36)"],
    [96.27,272.7,33.05,33.05,"translate(-103.47 66.51) rotate(-22.85)"],
    [101.69,13.95,33.69,33.69,"translate(22.25 106.48) rotate(-52.73)"],
    [274.78,211.58,34.32,34.32,"translate(-42.04 67.47) rotate(-12.3)"],
    [8.34,181.92,34.99,34.99,"translate(-174.16 220.35) rotate(-88.59)"],
    [227.71,20.84,35.63,35.63,"translate(80.37 224.39) rotate(-57.3)"],
    [173.12,291.78,36.26,36.26,"translate(-80.24 67.19) rotate(-16.52)"]
  ];

  function logo() {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", LOGO_VIEWBOX);
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "logo");
    var g = document.createElementNS(ns, "g");
    g.setAttribute("fill", "currentColor");
    for (var i = 0; i < LOGO_RECTS.length; i++) {
      var r = LOGO_RECTS[i];
      var rect = document.createElementNS(ns, "rect");
      rect.setAttribute("x", r[0]);
      rect.setAttribute("y", r[1]);
      rect.setAttribute("width", r[2]);
      rect.setAttribute("height", r[3]);
      rect.setAttribute("transform", r[4]);
      // Where the square sits, from its transform, and its byte: it starts towards the empty
      // centre, small and turned, and springs out to its place (CSS .pre / .in below).
      var m = /translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)/.exec(r[4]);
      var a = parseFloat(m[3]) * Math.PI / 180, mx = r[0] + r[2] / 2, my = r[1] + r[3] / 2;
      var ux = Math.cos(a) * mx - Math.sin(a) * my + parseFloat(m[1]) - LOGO_CENTRE[0];
      var uy = Math.sin(a) * mx + Math.cos(a) * my + parseFloat(m[2]) - LOGO_CENTRE[1];
      var byte = parseInt(LOGO_HASH.substr(i * 2, 2), 16);
      var frag = document.createElementNS(ns, "g");
      frag.setAttribute("class", "frag");
      frag.setAttribute("style",
        "--i:" + i + ";--j:" + (byte % 5) * 12 + "ms;--px:" + (-ux * 0.62).toFixed(1) + "px;--py:" + (-uy * 0.62).toFixed(1) +
        "px;--bx:" + (ux * 0.07).toFixed(1) + "px;--by:" + (uy * 0.07).toFixed(1) + "px;--spin:" + (byte & 1 ? 1 : -1) * (25 + byte % 31) +
        "deg;--flut:" + (((byte % 15) - 7) * 1.4).toFixed(1) + "deg");
      var spin = document.createElementNS(ns, "g");
      spin.setAttribute("class", "spin");
      spin.appendChild(rect);
      frag.appendChild(spin);
      g.appendChild(frag);
    }
    svg.appendChild(g);
    return svg;
  }

  // The website's forward arrow, as SVG: the Unicode arrow depends on the visitor's fonts.
  function arrow() {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "arr");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    var line = document.createElementNS(ns, "line");
    line.setAttribute("x1", "5"); line.setAttribute("y1", "12"); line.setAttribute("x2", "19"); line.setAttribute("y2", "12");
    var head = document.createElementNS(ns, "polyline");
    head.setAttribute("points", "12 5 19 12 12 19");
    svg.appendChild(line);
    svg.appendChild(head);
    return svg;
  }

  // Deliberately neutral: the seal signals that a valid proof exists for this object, not that
  // the media on this page was checked. The verifier (the link) is where the detail lives.
  function render(data) {
    var host = document.createElement("span");
    // The host element lives in the page, outside the shadow root, so page rules such as
    // "span { border: … }" reach it. Inline !important declarations beat every page stylesheet.
    host.style.setProperty("all", "initial", "important");
    host.style.setProperty("display", "block", "important");
    var root = host.attachShadow ? host.attachShadow({ mode: "closed" }) : host;

    // Light by default, matching the verifier: the visitor's OS dark mode says nothing about the
    // host page's colours, and a white pill reads on most collection pages. Dark pages opt in with
    // data-theme="dark". Colours from Leah's palette (website tailwind.config.mjs): ink #0e1712,
    // petrol #173a4b, rule #e2e5e8, tint #c0e1ff.
    var style = el("style");
    style.textContent =
      ".seal{display:inline-flex;align-items:center;gap:10px;height:40px;margin:10px 0;padding:0 15px 0 10px;" +
      "border:1px solid #e2e5e8;border-radius:999px;background:#fff;color:#0e1712;" +
      "font:500 14px/1 " + FONT + ",system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;" +
      "font-feature-settings:'cv11','ss01';letter-spacing:-.005em;text-decoration:none;" +
      "max-width:100%;box-sizing:border-box;-webkit-font-smoothing:antialiased;" +
      "transition:opacity .3s,transform .2s,border-color .2s,box-shadow .2s}" +
      ".seal:hover,.seal:focus-visible{border-color:#173a4b;box-shadow:0 6px 14px rgba(15,27,45,.1);transform:translateY(-1px)}" +
      ".seal:focus-visible{outline:2px solid #173a4b;outline-offset:3px}" +
      ".logo{flex:none;width:22px;height:22px;color:#173a4b;overflow:visible}" +
      ".text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.4}" +
      ".sep{flex:none;width:1px;height:16px;background:#e2e5e8}" +
      ".view{flex:none;display:inline-flex;align-items:center;gap:6px;color:#173a4b;white-space:nowrap}" +
      ".arr{width:14px;height:14px;transition:transform .2s}" +
      ".seal:hover .arr,.seal:focus-visible .arr{transform:translateX(2px)}" +
      ".dark{border-color:rgba(255,255,255,.24);background:rgba(255,255,255,.06);color:#fff}" +
      ".dark .logo{color:#fff}.dark .sep{background:rgba(255,255,255,.24)}.dark .view{color:#c0e1ff}" +
      ".dark:hover,.dark:focus-visible{border-color:rgba(255,255,255,.7);box-shadow:0 6px 14px rgba(0,0,0,.3)}" +
      ".dark:focus-visible{outline-color:#fff}" +
      // Entrance: the pill fades in, the mark assembles from its empty centre (.pre until inserted).
      ".pre{opacity:0;transform:translateY(4px)}" +
      ".frag{transition:transform .65s cubic-bezier(.34,1.36,.64,1),opacity .12s linear;" +
      "transition-delay:calc(.08s + var(--i) * 14ms + var(--j))}" +
      ".spin{transform-box:fill-box;transform-origin:center;transition:transform .65s cubic-bezier(.34,1.6,.64,1);" +
      "transition-delay:calc(.08s + var(--i) * 14ms + var(--j))}" +
      ".pre .frag{transform:translate(var(--px),var(--py));opacity:0}" +
      ".pre .spin{transform:rotate(var(--spin)) scale(.2)}" +
      // Pointed at, the mark breathes like the website's header logo.
      ".in:hover .frag,.in:focus-visible .frag{transform:translate(var(--bx),var(--by));" +
      "transition:transform .55s cubic-bezier(.34,1.5,.64,1);transition-delay:calc(var(--i) * 7ms)}" +
      ".in:hover .spin,.in:focus-visible .spin{transform:rotate(var(--flut)) scale(1.1);" +
      "transition:transform .55s cubic-bezier(.34,1.5,.64,1);transition-delay:calc(var(--i) * 7ms)}" +
      "@media (prefers-reduced-motion:reduce){.seal,.seal *{transition:none!important}" +
      ".pre{opacity:1;transform:none}.pre .frag,.pre .spin,.in:hover .frag,.in:hover .spin{transform:none;opacity:1}}";

    var a = el("a", "seal pre" + (dark ? " dark" : ""));
    a.href = proofUrlFor(data.hash);
    a.target = "_blank";
    a.rel = "noopener";
    a.setAttribute("aria-label", t.aria);
    if (t !== TEXT.en) a.setAttribute("lang", lang);
    a.appendChild(logo());
    a.appendChild(el("span", "text", t.label));
    a.appendChild(el("span", "sep"));
    var view = el("span", "view", t.action);
    view.appendChild(arrow());
    a.appendChild(view);

    root.appendChild(style);
    root.appendChild(a);
    if (script.parentNode) script.parentNode.insertBefore(host, script.nextSibling);
    // Two frames, so the browser has painted the .pre state before the transition starts.
    var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
    raf(function () { raf(function () { a.className = "seal in" + (dark ? " dark" : ""); }); });
  }
})();
