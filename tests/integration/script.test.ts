// GET /badge.js as served by the real process (specs/03-badge-delivery R7, R12; validation A3–A6).
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { MAX_SCRIPT_BYTES } from "../../src/lib/badge-script.js";
import { SEAL_DATABASE_URL, TEST_VERIFIER } from "../support/env.js";
import { startServer, type ServerProcess } from "../support/server-process.js";

describe("GET /badge.js", () => {
  let server: ServerProcess;
  let base: string;
  before(async () => {
    server = await startServer({ DATABASE_URL: SEAL_DATABASE_URL, VERIFIER_BASE_URL: TEST_VERIFIER });
    await server.waitFor('"msg":"listening"');
    base = `http://127.0.0.1:${server.port}`;
  });
  after(async () => {
    server.child.kill("SIGTERM");
    await server.exited;
  });

  it("serves the script with the R12 headers", async () => {
    const res = await fetch(`${base}/badge.js`, { headers: { origin: "https://any-site.example" } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "text/javascript; charset=utf-8");
    assert.equal(res.headers.get("cache-control"), "public, max-age=300");
    assert.match(res.headers.get("etag") ?? "", /^"[A-Za-z0-9_-]{32}"$/);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    assert.equal(res.headers.get("cross-origin-resource-policy"), "cross-origin");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  });

  it("contains the configured verifier once, no placeholder, within the size budget", async () => {
    const body = await (await fetch(`${base}/badge.js`)).text();
    assert.equal(body.split(`"${TEST_VERIFIER}"`).length - 1, 1);
    assert.ok(!body.includes("__GAMI_VERIFIER_BASE_URL__"));
    assert.ok(Buffer.byteLength(body) <= MAX_SCRIPT_BYTES);
  });

  it("answers 304 with no body to a matching If-None-Match, in every form", async () => {
    const etag = (await fetch(`${base}/badge.js`)).headers.get("etag")!;
    for (const inm of [etag, `W/${etag}`, `"other", ${etag}`, "*"]) {
      const res = await fetch(`${base}/badge.js`, { headers: { "if-none-match": inm } });
      assert.equal(res.status, 304, inm);
      assert.equal(await res.text(), "");
      assert.equal(res.headers.get("etag"), etag);
      assert.equal(res.headers.get("cache-control"), "public, max-age=300");
    }
  });

  it("answers 200 to a stale If-None-Match", async () => {
    const res = await fetch(`${base}/badge.js`, { headers: { "if-none-match": '"stale"' } });
    assert.equal(res.status, 200);
    assert.ok((await res.text()).length > 1000);
  });
});

describe("startup refusals for the verifier base", () => {
  for (const [name, value, message] of [
    ["missing", undefined, /VERIFIER_BASE_URL is required/],
    ["http in production", "http://verify.example", /must be https/],
    ["trailing slash", "https://verify.example/", /must not end with a slash/],
    ["query", "https://verify.example?x=1", /query or fragment/],
  ] as const) {
    it(`refuses to start: ${name}`, async () => {
      const server = await startServer({
        DATABASE_URL: SEAL_DATABASE_URL,
        NODE_ENV: "production",
        ...(value === undefined ? {} : { VERIFIER_BASE_URL: value }),
      });
      assert.notEqual(await server.exited, 0);
      assert.match(server.output(), message);
    });
  }
});
