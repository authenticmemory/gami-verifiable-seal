/*!
 * Authentic Memory seal — embed under an image or video on a collection page:
 *   <script src="https://<seal host>/badge.js"
 *           data-hash="sha256:<hex>"                    (required)
 *           data-file-url="https://…/file.mp4"         (optional preview on the verifier)
 *           data-lang="de"                              (optional: "en" default, or "de")
 *           async></script>
 *
 * Renders a neutral "Verifiable record · Check" seal only when a published record exists for that hash
 * and this website is allowed to show it.
 * Not found, unsigned, malformed, rate-limited or offline: renders nothing, never throws.
 * The seal vouches for the record; the "Check" link is where a reader checks the file.
 *
 * Served by gami-verifiable-seal. The verifier link's base is filled in by the server at startup
 * (VERIFIER_BASE_URL); everything else is this file as written.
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
    en: { label: "Verifiable record", action: "Check", aria: "Verifiable record. Check it on Authentic Memory." },
    de: { label: "Verifizierbarer Datensatz", action: "Prüfen", aria: "Verifizierbarer Datensatz. Auf Authentic Memory prüfen." },
  };
  var lang = attr("data-lang").toLowerCase().split("-")[0];
  var t = Object.prototype.hasOwnProperty.call(TEXT, lang) ? TEXT[lang] : TEXT.en;

  // Optional public preview link. Only forwarded to the verifier (never to our lookup API), and
  // only as https; the verifier labels it as provided by this page, not checked by us.
  var fileUrl = "";
  try {
    var parsed = new URL(attr("data-file-url"));
    if (parsed.protocol === "https:") fileUrl = parsed.toString();
  } catch (e) { /* absent or not a URL: no preview */ }

  var origin;
  try { origin = new URL(script.src).origin; } catch (e) { return; }

  var query = new URLSearchParams();
  query.set("hash", hash);

  // The link uses the hash the API returns (normalised); the API lives on this script's host, the
  // verifier on a separate host configured on the server.
  function proofUrlFor(recordHash) {
    var hex = String(recordHash).replace(/^sha256:/, "");
    var url = VERIFIER + "/r/" + hex;
    return fileUrl ? url + "?src=" + encodeURIComponent(fileUrl) : url;
  }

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
  var LOGO_FILL = "#0E1712";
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
    g.setAttribute("fill", LOGO_FILL);
    for (var i = 0; i < LOGO_RECTS.length; i++) {
      var r = LOGO_RECTS[i];
      var rect = document.createElementNS(ns, "rect");
      rect.setAttribute("x", r[0]);
      rect.setAttribute("y", r[1]);
      rect.setAttribute("width", r[2]);
      rect.setAttribute("height", r[3]);
      rect.setAttribute("transform", r[4]);
      g.appendChild(rect);
    }
    svg.appendChild(g);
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

    // Light only, matching the verifier: the visitor's OS dark mode says nothing about the
    // host page's colours, and a white pill reads on most collection pages.
    var style = el("style");
    style.textContent =
      ".seal{display:inline-flex;align-items:center;gap:10px;margin:10px 0;padding:8px 16px 8px 14px;" +
      "border:1px solid #e5e7eb;border-radius:999px;background:#fff;color:#0b1220;" +
      "font:500 14px/1.3 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-decoration:none;" +
      "max-width:100%;box-sizing:border-box;transition:border-color .15s}" +
      ".seal:hover{border-color:#7c828d}" +
      ".seal:focus-visible{outline:2px solid #0b1220;outline-offset:2px}" +
      ".logo{flex:none;width:20px;height:20px}" +
      ".text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".sep{flex:none;width:1px;height:16px;background:#e5e7eb}" +
      ".view{flex:none;color:#4a4f5a;font-weight:400;white-space:nowrap;transition:color .15s}" +
      ".seal:hover .view{color:#0b1220}";

    var a = el("a", "seal");
    a.href = proofUrlFor(data.hash);
    a.target = "_blank";
    a.rel = "noopener";
    a.setAttribute("aria-label", t.aria);
    if (t !== TEXT.en) a.setAttribute("lang", lang);
    a.appendChild(logo());
    a.appendChild(el("span", "text", t.label));
    a.appendChild(el("span", "sep"));
    a.appendChild(el("span", "view", t.action + " \u2192"));

    root.appendChild(style);
    root.appendChild(a);
    if (script.parentNode) script.parentNode.insertBefore(host, script.nextSibling);
  }
})();
