// Building the served script (specs/03-badge-delivery R7, R13; validation A5, A6).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  BADGE_SCRIPT_PATH,
  BadgeScriptError,
  buildBadgeScript,
  loadBadgeScript,
  MAX_SCRIPT_BYTES,
  PLACEHOLDER,
} from "../../src/lib/badge-script.js";

const V = "https://verify.authenticmemory.org";

describe("buildBadgeScript", () => {
  it("writes the verifier base in as a string literal, once", () => {
    const { body } = buildBadgeScript(`var VERIFIER = ${PLACEHOLDER};`, V);
    assert.equal(body, `var VERIFIER = "https://verify.authenticmemory.org";`);
  });

  it("refuses a source without the placeholder, or with it twice", () => {
    for (const source of ["var VERIFIER = 'x';", `${PLACEHOLDER} ${PLACEHOLDER}`, "__GAMI_VERIFIER_BASE_URL__"]) {
      assert.throws(() => buildBadgeScript(source, V), BadgeScriptError, source);
    }
  });

  it("is not fooled by replacement patterns in the value", () => {
    // String.replace would expand "$&" in a plain replacement string.
    const { body } = buildBadgeScript(`x = ${PLACEHOLDER};`, "https://v.example/$&");
    assert.equal(body, 'x = "https://v.example/$&";');
  });

  it("refuses a script over the size budget", () => {
    assert.throws(() => buildBadgeScript(`${PLACEHOLDER}${"x".repeat(MAX_SCRIPT_BYTES)}`, V), /budget/);
  });

  it("gives a strong ETag that changes with the bytes", () => {
    const a = buildBadgeScript(`a=${PLACEHOLDER}`, V).etag;
    const b = buildBadgeScript(`a=${PLACEHOLDER}`, "https://other.example").etag;
    assert.match(a, /^"[A-Za-z0-9_-]{32}"$/);
    assert.notEqual(a, b);
    assert.equal(a, buildBadgeScript(`a=${PLACEHOLDER}`, V).etag, "deterministic");
  });
});

describe("public/badge.js", () => {
  it("carries the placeholder exactly once and builds within budget", () => {
    const source = readFileSync(BADGE_SCRIPT_PATH, "utf8");
    assert.equal(source.split(PLACEHOLDER).length - 1, 1);
    const { body } = loadBadgeScript(V);
    assert.ok(Buffer.byteLength(body) <= MAX_SCRIPT_BYTES, `${Buffer.byteLength(body)} bytes`);
    assert.ok(body.includes(`var VERIFIER = "${V}";`));
    assert.ok(!body.includes("__GAMI_VERIFIER_BASE_URL__"));
  });

  it("never uses innerHTML, eval, document.write or the console", () => {
    const source = readFileSync(BADGE_SCRIPT_PATH, "utf8");
    for (const banned of ["innerHTML", "outerHTML", "insertAdjacentHTML", "eval(", "new Function", "document.write", "console."]) {
      assert.ok(!source.includes(banned), banned);
    }
  });
});
