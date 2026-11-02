// GET /api/public/badge end to end against the compose Postgres, through the service's read-only pool
// (specs/02-lookup-api; validation A6–A32). Every row is created and removed by this file.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";
import { createPool, type Pool } from "../../src/db.js";
import type { Level } from "../../src/log.js";
import { loadBadgeScript } from "../../src/lib/badge-script.js";
import { findRecordRows, recordQuery } from "../../src/lib/records.js";
import { CACHE_TTL_MS, RECHECK_MS } from "../../src/routes/badge.js";
import { SEAL_DATABASE_URL, TEST_VERIFIER, withHostPort } from "../support/env.js";
import { Fixtures, randomHash } from "../support/fixtures.js";
import { startTcpProxy } from "../support/tcp-proxy.js";

const SITE = "https://collection.museum-test.example";
const OTHER = "https://copied-tag.example";

const fx = new Fixtures();
const pools: Pool[] = [];
const statuses: number[] = []; // every badge response in this file, for A29

after(async () => {
  await fx.cleanup();
  await Promise.all(pools.map((p) => p.end()));
  // A29: no request to the badge route in this whole file answered 404 or 500.
  assert.ok(statuses.length > 30);
  assert.deepEqual(statuses.filter((s) => s === 404 || s >= 500), []);
});

interface Harness {
  get(query: string, origin?: string | null): Promise<Response>;
  logs: Array<{ level: Level; msg: string; fields: Record<string, unknown> }>;
  advance(ms: number): void;
  /** Database queries the service has sent so far. */
  readonly queries: number;
}

function harness(env: Record<string, string> = {}, databaseUrl = SEAL_DATABASE_URL): Harness {
  let now = 1_700_000_000_000;
  const logs: Harness["logs"] = [];
  const config = loadConfig({ DATABASE_URL: databaseUrl, NODE_ENV: "production", VERIFIER_BASE_URL: TEST_VERIFIER, ...env });
  const pool = createPool(databaseUrl, () => {});
  pools.push(pool);
  let queries = 0;
  const query = pool.query.bind(pool) as (...args: unknown[]) => unknown;
  pool.query = ((...args: unknown[]) => { queries++; return query(...args); }) as typeof pool.query;
  const app = createApp({
    config,
    pool,
    logger: (level, msg, fields = {}) => { logs.push({ level, msg, fields }); },
    clock: () => now,
    badgeScript: loadBadgeScript(TEST_VERIFIER),
  });
  return {
    logs,
    advance: (ms) => { now += ms; },
    get queries() { return queries; },
    async get(query, origin = SITE) {
      const res = await app.request(`/api/public/badge?${query}`, { headers: origin === null ? {} : { origin } });
      statuses.push(res.status);
      return res;
    },
  };
}

/** Status, exact body, and the three headers every answer carries (specs/testing.md rule 6). */
async function expectAnswer(res: Response, want: { status: number; body?: unknown; acao: string; cache: string }) {
  assert.equal(res.status, want.status);
  assert.equal(res.headers.get("access-control-allow-origin"), want.acao);
  assert.equal(res.headers.get("vary"), "Origin");
  assert.equal(res.headers.get("cache-control"), want.cache);
  // Phase 03 R14, on every answer.
  assert.equal(res.headers.get("cross-origin-resource-policy"), "cross-origin");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  const text = await res.text();
  if (want.body === undefined) assert.equal(text, "", "empty body");
  else assert.deepEqual(JSON.parse(text), want.body);
}

const seal = (hash: string, origin = SITE) => ({ status: 200, body: { hash }, acao: origin, cache: "no-store" });
const noSeal = (origin = SITE) => ({ status: 204, acao: origin, cache: "no-store" });
const BAD_REQUEST = { error: "Provide a valid hash" };

let siteInst: number;
let otherInst: number;
let noListInst: number;
before(async () => {
  siteInst = await fx.institution(["museum-test.example", "*.museum-test.example"]);
  otherInst = await fx.institution(["co-archive-test.example"]);
  noListInst = await fx.institution(null);
});

describe("input (R1–R4)", () => {
  const h = harness();

  for (const [name, query] of [
    ["no keys", ""],
    ["an invalid hash", "hash=sha256:xyz"],
    ["file_id alone (not a lookup key)", "file_id=FILE-1001"],
    ["archival_id alone", "archival_id=A-1"],
  ]) {
    it(`${name} → 400 with the public hour-long cache`, async () => {
      await expectAnswer(await h.get(query!), { status: 400, body: BAD_REQUEST, acao: SITE, cache: "public, max-age=3600" });
    });
  }

  it("accepts the hash without its prefix, upper-case", async () => {
    const hash = randomHash();
    await fx.record({ institutionId: siteInst, hash });
    await expectAnswer(await h.get(`hash=${hash.slice(7).toUpperCase()}`), seal(hash));
  });
});

describe("validity (R7–R10)", () => {
  const h = harness();

  for (const status of ["signed", "stamped", "upgraded"]) {
    it(`a ${status} record shows the seal`, async () => {
      const hash = randomHash();
      await fx.record({ institutionId: siteInst, hash, status });
      await expectAnswer(await h.get(`hash=${hash}`), seal(hash));
    });
  }

  it("an unsigned record does not", async () => {
    const hash = randomHash();
    await fx.record({ institutionId: siteInst, hash, status: "unsigned" });
    await expectAnswer(await h.get(`hash=${hash}`), noSeal());
  });

  it("an unknown hash does not", async () => {
    await expectAnswer(await h.get(`hash=${randomHash()}`), noSeal());
  });

  it("a record whose stored hash disagrees with its row does not, and is logged by id only", async () => {
    const hash = randomHash();
    const id = await fx.record({ institutionId: siteInst, hash, subjectHash: randomHash() });
    await expectAnswer(await h.get(`hash=${hash}`), noSeal());
    const warn = h.logs.find((l) => l.level === "warn" && l.fields.id === id);
    assert.ok(warn, "warned");
    assert.deepEqual(Object.keys(warn.fields).sort(), ["id", "reason"]);
  });

  // The inconsistent row here is valid JSON missing its subject; unit tests cover invalid JSON, which
  // gami-app's production schema rejects on insert anyway.
  it("an inconsistent row does not hide a valid one for the same hash", async () => {
    const hash = randomHash();
    await fx.record({ institutionId: otherInst, hash, rawData: JSON.stringify({ proof: { created: "2025-01-01T00:00:00Z" } }) });
    await fx.record({ institutionId: siteInst, hash });
    await expectAnswer(await h.get(`hash=${hash}`), seal(hash));
  });
});

describe("website check (R11–R13)", () => {
  const h = harness();
  let hash: string;
  before(async () => {
    hash = randomHash();
    await fx.record({ institutionId: siteInst, hash });
  });

  it("the listed site, its www form and a wildcard subdomain show it", async () => {
    for (const origin of ["https://museum-test.example", "https://www.museum-test.example", SITE, "http://museum-test.example"]) {
      await expectAnswer(await h.get(`hash=${hash}`, origin), seal(hash, origin));
    }
  });

  it("another site does not, even right after a cache hit for the listed one", async () => {
    await expectAnswer(await h.get(`hash=${hash}`), seal(hash));
    await expectAnswer(await h.get(`hash=${hash}`, OTHER), noSeal(OTHER));
    await expectAnswer(await h.get(`hash=${hash}`), seal(hash));
  });

  it("missing, null and file: origins do not; CORS falls back to *", async () => {
    await expectAnswer(await h.get(`hash=${hash}`, null), noSeal("*"));
    await expectAnswer(await h.get(`hash=${hash}`, "null"), noSeal("*"));
    await expectAnswer(await h.get(`hash=${hash}`, "file://"), noSeal("file://"));
  });

  it("an institution with NULL or an empty list shows its seal nowhere", async () => {
    const a = randomHash();
    await fx.record({ institutionId: noListInst, hash: a });
    await expectAnswer(await h.get(`hash=${a}`), noSeal());
    const emptyInst = await fx.institution([]);
    const b = randomHash();
    await fx.record({ institutionId: emptyInst, hash: b });
    await expectAnswer(await h.get(`hash=${b}`), noSeal());
  });

  it("two institutions on one hash: either one's website shows it", async () => {
    const shared = randomHash();
    await fx.record({ institutionId: siteInst, hash: shared, created: "2026-01-01T00:00:00Z" });
    await fx.record({ institutionId: otherInst, hash: shared, created: "2026-02-01T00:00:00Z" });
    await expectAnswer(await h.get(`hash=${shared}`), seal(shared));
    await expectAnswer(await h.get(`hash=${shared}`, "https://co-archive-test.example"), seal(shared, "https://co-archive-test.example"));
  });

  it("localhost pages get no seal unless listed, in production and in development", async () => {
    const dev = harness({ NODE_ENV: "development" });
    for (const local of ["http://localhost:8080", "http://127.0.0.1:5500", "http://[::1]:3000"]) {
      await expectAnswer(await h.get(`hash=${hash}`, local), noSeal(local));
      await expectAnswer(await dev.get(`hash=${hash}`, local), noSeal(local));
    }
  });

  it("a listed *.localhost name works like any website (local testing)", async () => {
    const inst = await fx.institution(["seal-test.localhost"]);
    const local = randomHash();
    await fx.record({ institutionId: inst, hash: local });
    await expectAnswer(await h.get(`hash=${local}`, "http://seal-test.localhost:8080"), seal(local, "http://seal-test.localhost:8080"));
    await expectAnswer(await h.get(`hash=${local}`, "http://localhost:8080"), noSeal("http://localhost:8080"));
  });
});

describe("cache (R18)", () => {
  // These tests change the database between requests and observe which answer comes back: a stale
  // answer proves the cache was used, a fresh one proves it was re-read.

  it("a newly listed website sees the seal after the re-check interval, not before", async () => {
    const h = harness();
    const inst = await fx.institution(["before-test.example"]);
    const hash = randomHash();
    await fx.record({ institutionId: inst, hash });
    const added = "https://after-test.example";

    await expectAnswer(await h.get(`hash=${hash}`, added), noSeal(added)); // read at t0, cached
    await fx.setDomains(inst, ["before-test.example", "after-test.example"]);
    h.advance(RECHECK_MS - 1);
    await expectAnswer(await h.get(`hash=${hash}`, added), noSeal(added)); // within 10 s: no re-read
    h.advance(1);
    await expectAnswer(await h.get(`hash=${hash}`, added), seal(hash, added)); // re-read, now listed
  });

  it("mismatches inside the re-check interval neither re-read nor empty the listed site's cache", async () => {
    const h = harness();
    const inst = await fx.institution(["listed-test.example"]);
    const hash = randomHash();
    await fx.record({ institutionId: inst, hash });
    const listed = "https://listed-test.example";

    await expectAnswer(await h.get(`hash=${hash}`, listed), seal(hash, listed)); // read at t0
    await fx.setDomains(inst, []); // removed in the database; the cache does not know yet
    h.advance(RECHECK_MS / 2);
    for (let i = 0; i < 5; i++) await expectAnswer(await h.get(`hash=${hash}`, OTHER), noSeal(OTHER));
    // Had any of those cleared the entry, this would re-read and find the site removed.
    await expectAnswer(await h.get(`hash=${hash}`, listed), seal(hash, listed));

    h.advance(RECHECK_MS / 2); // t0 + RECHECK_MS: the next mismatch re-reads and sees the removal
    await expectAnswer(await h.get(`hash=${hash}`, OTHER), noSeal(OTHER));
    await expectAnswer(await h.get(`hash=${hash}`, listed), noSeal(listed));
  });

  it("a removed website keeps its seal until the cache TTL when no other site asks", async () => {
    const h = harness();
    const inst = await fx.institution(["removed-test.example"]);
    const hash = randomHash();
    await fx.record({ institutionId: inst, hash });
    const removed = "https://removed-test.example";

    await expectAnswer(await h.get(`hash=${hash}`, removed), seal(hash, removed));
    await fx.setDomains(inst, null);
    h.advance(CACHE_TTL_MS - 1);
    await expectAnswer(await h.get(`hash=${hash}`, removed), seal(hash, removed));
    h.advance(1);
    await expectAnswer(await h.get(`hash=${hash}`, removed), noSeal(removed));
  });

  it("a cached 'no record' is not re-read early: a record that appears is found after the cache TTL", async () => {
    const h = harness();
    const hash = randomHash();
    await expectAnswer(await h.get(`hash=${hash}`), noSeal());
    await fx.record({ institutionId: siteInst, hash });
    h.advance(CACHE_TTL_MS - 1);
    await expectAnswer(await h.get(`hash=${hash}`), noSeal());
    h.advance(1);
    await expectAnswer(await h.get(`hash=${hash}`), seal(hash));
  });
});

describe("failures (R14, R16)", () => {
  it("database gone → silent 204 no-store, logged; the failure is not cached", async () => {
    const db = new URL(SEAL_DATABASE_URL);
    const proxy = await startTcpProxy(db.hostname, Number(db.port || 5432));
    const h = harness({}, withHostPort(SEAL_DATABASE_URL, "127.0.0.1", proxy.port));
    const hash = randomHash();
    await fx.record({ institutionId: siteInst, hash });
    try {
      await proxy.down();
      await expectAnswer(await h.get(`hash=${hash}`), noSeal());
      assert.ok(h.logs.some((l) => l.level === "error" && l.msg === "seal lookup failed"));

      await proxy.up();
      await expectAnswer(await h.get(`hash=${hash}`), seal(hash)); // no clock advance: not cached
    } finally {
      await proxy.close();
    }
  });
});

describe("rows per hash (R5a)", () => {
  const pool = createPool(SEAL_DATABASE_URL, () => {});
  pools.push(pool);

  it("copies of one record in one institution come back as one row, without the GPR", async () => {
    const hash = randomHash();
    for (let i = 0; i < 5; i++) await fx.record({ institutionId: siteInst, hash });
    await fx.record({ institutionId: otherInst, hash });

    const rows = await findRecordRows(pool, hash);
    assert.deepEqual(rows.map((r) => r.institution_id).sort(), [siteInst, otherInst].sort());
    for (const r of rows) {
      assert.equal(r.subject_hash, hash);
      assert.equal("data" in r, false, "the signed GPR is not fetched");
    }
  });

  it("an inconsistent copy is kept apart from the valid one, so it cannot hide it", async () => {
    const hash = randomHash();
    await fx.record({ institutionId: siteInst, hash, subjectHash: randomHash() });
    await fx.record({ institutionId: siteInst, hash });
    assert.equal((await findRecordRows(pool, hash)).length, 2);
    await expectAnswer(await harness().get(`hash=${hash}`), seal(hash));
  });

  it("data that is not JSON, or has no subject.file_hash, is reported, and the lookup still answers", async () => {
    const hash = randomHash();
    const notJson = await fx.record({ institutionId: otherInst, hash, rawData: "{not json" });
    const noSubject = await fx.record({ institutionId: noListInst, hash, rawData: "42" });
    await fx.record({ institutionId: siteInst, hash });

    const byId = new Map((await findRecordRows(pool, hash)).map((r) => [r.id, r.subject_hash]));
    assert.equal(byId.get(notJson), null);
    assert.equal(byId.get(noSubject), "");

    const h = harness();
    await expectAnswer(await h.get(`hash=${hash}`), seal(hash));
    const reported = h.logs.filter((l) => l.level === "warn").map((l) => l.fields.id);
    assert.deepEqual(reported.sort(), [notJson, noSubject].sort());
  });
});

describe("concurrent misses (R20)", () => {
  const burst = (h: Harness, hash: string, n: number) => Promise.all(Array.from({ length: n }, () => h.get(`hash=${hash}`)));

  it("simultaneous misses on one hash run one query and all get the answer", async () => {
    const h = harness();
    const hash = randomHash();
    await fx.record({ institutionId: siteInst, hash });

    for (const res of await burst(h, hash, 20)) await expectAnswer(res, seal(hash));
    assert.equal(h.queries, 1);

    h.advance(CACHE_TTL_MS); // expired: the next burst shares one new query
    for (const res of await burst(h, hash, 20)) await expectAnswer(res, seal(hash));
    assert.equal(h.queries, 2);
  });

  it("a failed shared lookup is a 204 for every waiter and is not kept", async () => {
    const db = new URL(SEAL_DATABASE_URL);
    const proxy = await startTcpProxy(db.hostname, Number(db.port || 5432));
    const h = harness({}, withHostPort(SEAL_DATABASE_URL, "127.0.0.1", proxy.port));
    const hash = randomHash();
    await fx.record({ institutionId: siteInst, hash });
    try {
      await proxy.down();
      for (const res of await burst(h, hash, 5)) await expectAnswer(res, noSeal());
      assert.equal(h.queries, 1);

      await proxy.up();
      await expectAnswer(await h.get(`hash=${hash}`), seal(hash)); // no clock advance: the failure was not kept
      assert.equal(h.queries, 2);
    } finally {
      await proxy.close();
    }
  });
});

describe("rate limit (R17)", () => {
  it("the 121st request in a minute is 429; the next window is open again", async () => {
    const h = harness();
    const hash = randomHash();
    for (let i = 0; i < 120; i++) {
      const res = await h.get(`hash=${hash}`);
      assert.equal(res.status, 204, `request ${i + 1}`);
    }
    await expectAnswer(await h.get(`hash=${hash}`), { status: 429, body: { error: "Too many requests" }, acao: SITE, cache: "no-store" });
    h.advance(60_000);
    assert.equal((await h.get(`hash=${hash}`)).status, 204);
  });
});

describe("indexes (R5)", () => {
  // The planner may legitimately prefer a scan on a tiny table; with scans disabled, a plan that still
  // scans means the index CANNOT serve the query.
  async function plan(hash: string): Promise<string> {
    const q = recordQuery(hash);
    const client = await fx.owner.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL enable_seqscan = off");
      const { rows } = await client.query<{ "QUERY PLAN": string }>(`EXPLAIN ${q.text}`, q.values);
      return rows.map((r) => r["QUERY PLAN"]).join("\n");
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  }

  it("lookup by hash uses gprs_file_hash_idx", async () => {
    assert.match(await plan(randomHash()), /gprs_file_hash_idx/);
  });
});
