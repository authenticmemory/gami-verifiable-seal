// The process as Docker runs it (specs/01-foundation R2, R3, R7, R8, R9; validation A2, A5, A10, A12, A13).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SEAL_DATABASE_URL, TEST_VERIFIER, withHostPort } from "../support/env.js";
import { freePort, startServer } from "../support/server-process.js";
import { startTcpProxy } from "../support/tcp-proxy.js";

const PASSWORD = new URL(SEAL_DATABASE_URL).password;

function logLines(output: string): Array<Record<string, unknown>> {
  return output.split("\n").filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe("startup", () => {
  it("refuses to start without DATABASE_URL, naming it", async () => {
    const server = await startServer({});
    assert.notEqual(await server.exited, 0);
    assert.match(server.output(), /invalid configuration: DATABASE_URL is required/);
  });

  it("refuses to start without VERIFIER_BASE_URL, naming it", async () => {
    const server = await startServer({ DATABASE_URL: SEAL_DATABASE_URL });
    assert.notEqual(await server.exited, 0);
    assert.match(server.output(), /invalid configuration: VERIFIER_BASE_URL is required/);
  });

  it("refuses an http verifier in production", async () => {
    const server = await startServer({ DATABASE_URL: SEAL_DATABASE_URL, VERIFIER_BASE_URL: "http://verify.example", NODE_ENV: "production" });
    assert.notEqual(await server.exited, 0);
    assert.match(server.output(), /VERIFIER_BASE_URL must be https/);
  });

  it("refuses to start with a malformed PORT", async () => {
    const server = await startServer({ DATABASE_URL: SEAL_DATABASE_URL, VERIFIER_BASE_URL: TEST_VERIFIER, PORT: "70000" });
    assert.notEqual(await server.exited, 0);
    assert.match(server.output(), /PORT must be/);
  });

  it("logs its config without the database password", async () => {
    const server = await startServer({ DATABASE_URL: SEAL_DATABASE_URL, VERIFIER_BASE_URL: TEST_VERIFIER });
    try {
      await server.waitFor('"msg":"listening"');
      assert.ok(PASSWORD.length > 0);
      assert.ok(!server.output().includes(PASSWORD), "password absent from output");
      assert.match(server.output(), /gami_seal_ro:\*\*\*@/);
    } finally {
      server.child.kill("SIGTERM");
      await server.exited;
    }
  });

  it("starts while the database is down and recovers without a restart", async () => {
    const db = new URL(SEAL_DATABASE_URL);
    const proxy = await startTcpProxy(db.hostname, Number(db.port || 5432));
    await proxy.down();
    const server = await startServer({ DATABASE_URL: withHostPort(SEAL_DATABASE_URL, "127.0.0.1", proxy.port), VERIFIER_BASE_URL: TEST_VERIFIER });
    try {
      await server.waitFor('"msg":"listening"');
      const down = await fetch(`http://127.0.0.1:${server.port}/healthz`);
      assert.equal(down.status, 503);

      await proxy.up();
      const up = await fetch(`http://127.0.0.1:${server.port}/healthz`);
      assert.equal(up.status, 200);
      assert.equal(server.child.exitCode, null, "still the same process");
    } finally {
      server.child.kill("SIGTERM");
      await server.exited;
      await proxy.close();
    }
  });
});

describe("request logs", () => {
  it("writes one JSON line per request, without the query string", async () => {
    const server = await startServer({ DATABASE_URL: SEAL_DATABASE_URL, VERIFIER_BASE_URL: TEST_VERIFIER });
    try {
      await server.waitFor('"msg":"listening"');
      await fetch(`http://127.0.0.1:${server.port}/healthz?x=secret-query-value`);
      await server.waitFor('"msg":"request"');
      const requests = logLines(server.output()).filter((l) => l.msg === "request");
      assert.equal(requests.length, 1);
      assert.deepEqual(Object.keys(requests[0]!).sort(), ["level", "method", "ms", "msg", "path", "status", "time"]);
      assert.equal(requests[0]!.path, "/healthz");
      assert.equal(requests[0]!.status, 200);
      assert.ok(!server.output().includes("secret-query-value"));
    } finally {
      server.child.kill("SIGTERM");
      await server.exited;
    }
  });
});

describe("shutdown", () => {
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    it(`exits 0 within 10 s on ${signal}, closing the pool`, async () => {
      const server = await startServer({ DATABASE_URL: SEAL_DATABASE_URL, VERIFIER_BASE_URL: TEST_VERIFIER, PORT: String(await freePort()) });
      await server.waitFor('"msg":"listening"');
      // Leave a keep-alive connection open, as a proxy would.
      await fetch(`http://127.0.0.1:${server.port}/healthz`);

      const started = Date.now();
      server.child.kill(signal);
      assert.equal(await server.exited, 0);
      assert.ok(Date.now() - started < 10_000, `stopped in ${Date.now() - started} ms`);
      assert.match(server.output(), /"msg":"database pool closed"/);
    });
  }
});
