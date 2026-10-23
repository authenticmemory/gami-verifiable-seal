/*!
 * Authentic Memory seal — embed under an image or video on a collection page:
 *   <script src="https://<seal host>/badge.js"
 *           data-hash="sha256:<hex>"                    (at least one of
 *           data-file-id="<file id>"                     these two)
 *           data-file-url="https://…/file.mp4"         (optional preview on the verifier)
 *           data-lang="de"                              (optional: "en" default, or "de")
 *           async></script>
 *
 * When both keys are given they must match the same record. Renders a neutral "Verifiable record · Check"
 * seal only when that record is found and its proof verifies.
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
  function hasKeys(s) { return s.getAttribute("data-hash") || s.getAttribute("data-file-id"); }
  if (!script || !hasKeys(script) || script.hasAttribute("data-gami-done")) {
    script = document.querySelector(
      "script[data-hash]:not([data-gami-done]), script[data-file-id]:not([data-gami-done])"
    );
  }
  if (!script) return;
  script.setAttribute("data-gami-done", "");

  function attr(name) { return (script.getAttribute(name) || "").trim(); }
  // Checked here with the API's own rules, so a malformed tag sends no request: the API's 400 would
  // print a red "Failed to load resource" on the institution's page. A malformed key counts as absent.
  var hash = attr("data-hash");
  var fileId = attr("data-file-id");
  if (hash && !/^(sha256:)?[0-9a-f]{64}$/i.test(hash)) hash = "";
  if (fileId.length > 100) fileId = "";
  if (!hash && !fileId) return;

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
  if (hash) query.set("hash", hash);
  if (fileId) query.set("file_id", fileId);

  // The record's own hash comes back from the API, so the link works without data-hash too.
  // The API lives on this script's host; the verifier is a separate host, configured on the server.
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

  // Authentic Memory mark: same path as the site logo (src/components/portal/gami-logo.tsx).
  var LOGO_VIEWBOX = "17 33 52 53";
  var LOGO_PATH = "m 30.959389,86.102479 c -2.703723,-0.452592 -5.237354,-2.571928 -5.960414,-4.985778 -0.237967,-0.794436 -0.251098,-0.80888 -0.984816,-1.083007 -3.23777,-1.209679 -5.388309,-5.019052 -4.545932,-8.052497 0.13729,-0.494383 0.124372,-0.525571 -0.502196,-1.212247 -2.664851,-2.920517 -2.41993,-7.347697 0.571984,-10.338719 l 1.093756,-1.093433 -0.318011,-0.644921 c -1.372133,-2.782717 -0.09261,-6.400474 2.807917,-7.939202 0.577627,-0.306426 0.616874,-0.36164 0.616874,-0.867693 0,-3.465179 2.988798,-6.49038 7.079778,-7.165988 0.851778,-0.140667 1.047703,-0.226114 1.376104,-0.600142 1.185007,-1.349654 3.954787,-2.19938 5.390196,-1.653639 0.413874,0.157355 0.410424,0.235024 -0.08594,1.9366 -0.311686,1.068487 -0.312114,1.080864 -0.356803,10.463527 l -0.04474,9.393776 h -2.512745 c -4.061936,0 -4.889604,-0.478751 -5.432611,-3.142403 -0.435229,-2.135008 -2.376217,-4.23112 -3.392364,-3.66347 -0.676993,0.378192 -0.560845,1.033635 0.315886,1.782651 0.872397,0.745311 1.069353,1.083269 1.346271,2.310117 0.803305,3.558854 2.208481,4.451306 7.009175,4.451635 l 2.61286,1.36e-4 v 10.33499 c 0,11.456953 0.05163,10.78414 -0.8638,11.257524 -0.95779,0.495292 -3.708809,0.765173 -5.220425,0.512137 z m 2.778351,-3.057603 c 0.525865,-0.368327 0.40858,-1.046669 -0.265379,-1.534881 -0.695661,-0.50393 -0.987476,-0.930565 -1.254727,-1.834389 -0.432916,-1.46405 -1.927871,-1.257388 -1.750292,0.241958 0.232257,1.961072 2.220729,3.862536 3.270398,3.127312 z M 29.5147,76.203241 c 1.074367,-0.504435 1.669351,-1.009032 1.779121,-1.508843 0.25174,-1.146126 -0.829541,-1.498614 -1.82853,-0.596089 -1.013137,0.915317 -2.549625,0.975464 -3.453513,0.135193 -0.914346,-0.849994 -2.08943,-0.204134 -1.544805,0.849065 0.761411,1.472384 3.163035,2.005586 5.047727,1.120674 z m 4.398681,-4.700461 c 0.891131,-0.721589 -0.200084,-2.63767 -1.964015,-3.448663 -0.593941,-0.273074 -0.928974,-0.319161 -2.607525,-0.358693 -2.937905,-0.06919 -4.266098,-1.084235 -4.266098,-3.260287 0,-0.7676 -1.071359,-1.238376 -1.604631,-0.705108 -0.318385,0.318394 -0.324764,0.475506 -0.06413,1.581064 0.698589,2.963301 2.116307,4.029438 5.546619,4.171115 2.582186,0.106644 3.035454,0.29881 3.537182,1.49962 0.323601,0.774493 0.864762,0.972659 1.422598,0.520952 z M 33.616042,56.597145 c 0.72056,-0.578324 -0.306979,-3.479734 -1.562495,-4.412002 -2.126203,-1.57877 -2.405235,-2.385497 -1.310903,-3.790118 1.017656,-1.306209 -0.02018,-2.278247 -1.248056,-1.168929 -1.870304,1.689704 -1.391321,4.325766 1.096164,6.03273 0.875754,0.600955 1.336684,1.348713 1.410992,2.288951 0.09598,1.214759 0.821023,1.68606 1.614298,1.049368 z m 5.564084,28.737703 -0.336999,-0.337012 0.04034,-20.763134 c 0.04442,-22.858867 -0.01667,-21.17686 0.84893,-23.370661 3.840617,-9.733753 18.699286,-9.391963 22.780987,0.524024 0.821237,1.995095 0.833407,2.092004 0.903222,7.197535 0.03684,2.693738 0.115332,4.681433 0.183206,4.639485 1.065768,-0.658682 3.815519,0.954667 4.645793,2.725806 l 0.355748,0.758876 0.04018,6.886544 c 0.07746,13.26966 -0.581175,15.910165 -4.819336,19.321276 -3.195706,2.572074 -3.669525,2.657825 -14.978017,2.710679 l -9.327063,0.04362 z m 15.540196,-8.719841 c 0.04635,-0.120724 -0.266929,-1.906569 -0.696131,-3.968538 l -0.780372,-3.749029 0.324217,-0.203851 c 4.665078,-2.933248 0.612236,-10.168103 -4.422833,-7.895329 -3.157297,1.42517 -3.373535,6.365918 -0.349112,7.976865 0.243035,0.129452 0.226508,0.268531 -0.43515,3.662389 -0.681299,3.494653 -0.770157,4.135201 -0.597499,4.307855 0.221722,0.221717 6.869573,0.09715 6.95688,-0.130362 z m 4.591104,-27.92292 c -0.01152,-5.065923 -0.07105,-5.461693 -1.048867,-6.968515 -3.660287,-5.640477 -12.724429,-4.821584 -15.027385,1.357629 -0.279365,0.749577 -0.297577,1.039538 -0.343844,5.471695 l -0.04886,4.680175 8.239552,-0.03139 8.239539,-0.03139 z";

  function logo() {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", LOGO_VIEWBOX);
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "logo");
    var path = document.createElementNS(ns, "path");
    path.setAttribute("fill", "currentColor");
    path.setAttribute("d", LOGO_PATH);
    svg.appendChild(path);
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
