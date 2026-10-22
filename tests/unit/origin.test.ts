// Website matching (specs/02-lookup-api R12, R13; validation A15, A16, A19). The first three tests are
// ported from gami-app's tests/unit/domain-list.test.ts (the matching cases, not entry normalisation).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { embedOriginAllowed } from "../../src/lib/origin.js";

describe("embedOriginAllowed", () => {
  it("serves only pages on an allowed website, www included (from gami-app)", () => {
    const sites = ["memorial-archives.international", "*.museum.org"];
    const ok = (origin: string | null) => embedOriginAllowed(origin, sites);

    assert.equal(ok("https://memorial-archives.international"), true);
    assert.equal(ok("https://www.memorial-archives.international"), true, "www is the same site");
    assert.equal(ok("http://memorial-archives.international"), true, "scheme does not change the site");
    assert.equal(ok("https://collection.museum.org"), true, "wildcard subdomain");
    assert.equal(embedOriginAllowed("https://memorial-archives.international", ["www.memorial-archives.international"]), true, "listed with www, page without");

    assert.equal(ok("https://evil.example"), false);
    assert.equal(ok("https://memorial-archives.international.evil.example"), false, "suffix trick");
    assert.equal(ok("https://evilmemorial-archives.international"), false);
    assert.equal(ok("https://shop.memorial-archives.international"), false, "other subdomains need a wildcard");
    assert.equal(ok("https://museum.org"), false, "wildcard does not include the apex");
    assert.equal(embedOriginAllowed("https://memorial-archives.international", []), false, "empty list shows the seal nowhere");
  });

  it("never passes missing, opaque and non-web origins (from gami-app)", () => {
    for (const origin of [null, undefined, "", "null", "file://", "chrome-extension://abc", "not a url", "ftp://example.org"]) {
      assert.equal(embedOriginAllowed(origin, ["example.org"], { allowLocalhost: true }), false, String(origin));
    }
  });

  it("passes localhost only when explicitly allowed (from gami-app)", () => {
    for (const origin of ["http://localhost:8080", "http://127.0.0.1:5500", "http://[::1]:3000"]) {
      assert.equal(embedOriginAllowed(origin, ["example.org"]), false, `${origin} by default`);
      assert.equal(embedOriginAllowed(origin, [], { allowLocalhost: true }), true, `${origin} when allowed`);
    }
    assert.equal(embedOriginAllowed("http://localhost:8080", ["localhost"]), true, "listed localhost");
    assert.equal(embedOriginAllowed("http://localhost:8080", ["locahost"]), false, "a typo does not match");
  });

  it("the localhost exception only adds: listed domains still match with it on", () => {
    assert.equal(embedOriginAllowed("https://example.org", ["example.org"], { allowLocalhost: true }), true);
    assert.equal(embedOriginAllowed("https://other.org", ["example.org"], { allowLocalhost: true }), false);
  });

  it("ignores ports and case", () => {
    assert.equal(embedOriginAllowed("https://EXAMPLE.org:8443", ["example.org"]), true);
    assert.equal(embedOriginAllowed("https://Collection.Museum.org", ["*.museum.org"]), true);
  });

  it("www equivalence does not turn a wildcard into an apex match", () => {
    assert.equal(embedOriginAllowed("https://www.museum.org", ["*.museum.org"]), true, "www is a subdomain");
    assert.equal(embedOriginAllowed("https://museum.org", ["*.museum.org"]), false);
  });
});
