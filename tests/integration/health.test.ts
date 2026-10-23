// /healthz and unknown paths, in process (specs/01-foundation R1, R5, R6; validation A8, A9, A10, A11).
import assert from "node:assert/strict";
import net from "node:net";
import { after, before, describe, it } from "node:test";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";
import { createPool, type Pool } from "../../src/db.js";
import { loadBadgeScript } from "../../src/lib/badge-script.js";
import { SEAL_DATABASE_URL, TEST_VERIFIER, withHostPort } from "../support/env.js";
import { startTcpProxy, type TcpProxy } from "../support/tcp-proxy.js";

const quiet = () => {};

function appFor(databaseUrl: string) {
  const config = loadConfig({ DATABASE_URL: databaseUrl, NODE_ENV: "test", VERIFIER_BASE_URL: TEST_VERIFIER });
  const pool = createPool(config.databaseUrl, quiet);
  return { app: createApp({ config, pool, logger: quiet, badgeScript: loadBadgeScript(TEST_VERIFIER) }), pool };
}

async function expectBody(res: Response, status: number, body: unknown) {
  assert.equal(res.status, status);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), body);
}

describe("/healthz", () => {
  const db = new URL(SEAL_DATABASE_URL);
  let proxy: TcpProxy;
  let pool: Pool;
  let app: ReturnType<typeof createApp>;

  before(async () => {
    proxy = await startTcpProxy(db.hostname, Number(db.port || 5432));
    ({ app, pool } = appFor(withHostPort(SEAL_DATABASE_URL, "127.0.0.1", proxy.port)));
  });
  after(async () => {
    await pool.end();
    await proxy.close();
  });

  it("is 200 ok with the database up", async () => {
    await expectBody(await app.request("/healthz"), 200, { status: "ok" });
  });

  it("is 503 unavailable within 3 s with the database gone, and 200 again when it is back", async () => {
    await proxy.down();
    const started = Date.now();
    await expectBody(await app.request("/healthz"), 503, { status: "unavailable" });
    assert.ok(Date.now() - started < 3_000, "answered within 3 s");

    await proxy.up();
    await expectBody(await app.request("/healthz"), 200, { status: "ok" });
  });

  it("is 503 within 3 s when the database accepts connections but never answers", async () => {
    const silent = net.createServer(() => { /* accept and say nothing */ });
    await new Promise<void>((r) => silent.listen(0, "127.0.0.1", r));
    const { port } = silent.address() as net.AddressInfo;
    const hung = appFor(withHostPort(SEAL_DATABASE_URL, "127.0.0.1", port));
    try {
      const started = Date.now();
      await expectBody(await hung.app.request("/healthz"), 503, { status: "unavailable" });
      assert.ok(Date.now() - started < 3_000, `answered in ${Date.now() - started} ms`);
    } finally {
      await hung.pool.end().catch(() => {});
      silent.close();
    }
  });

  it("never reveals the failure in the body", async () => {
    await proxy.down();
    try {
      const text = await (await app.request("/healthz")).text();
      assert.equal(text, JSON.stringify({ status: "unavailable" }));
    } finally {
      await proxy.up();
    }
  });
});

describe("unknown paths", () => {
  const { app, pool } = appFor(SEAL_DATABASE_URL);
  after(() => pool.end());

  for (const path of ["/", "/badge.js/x", "/badge", "/public/badge.js", "/api/public/badge/extra", "/healthz/extra"]) {
    it(`GET ${path} is an empty 404`, async () => {
      const res = await app.request(path);
      assert.equal(res.status, 404);
      assert.equal(await res.text(), "");
    });
  }

  it("POST /healthz is an empty 404", async () => {
    const res = await app.request("/healthz", { method: "POST" });
    assert.equal(res.status, 404);
    assert.equal(await res.text(), "");
  });
});
