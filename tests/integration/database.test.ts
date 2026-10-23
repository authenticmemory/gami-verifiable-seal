// The two read-only layers (specs/01-foundation R4; validation A6, A7).
import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { createPool, type Pool } from "../../src/db.js";
import { SEAL_DATABASE_URL, TEST_DATABASE_URL } from "../support/env.js";

const quiet = () => {};
const pools: Pool[] = [];
after(async () => { await Promise.all(pools.map((p) => p.end())); });

function pool(url: string): Pool {
  const p = createPool(url, quiet);
  pools.push(p);
  return p;
}

async function sqlState(p: Pool, sql: string): Promise<string | undefined> {
  try {
    await p.query(sql);
    return undefined;
  } catch (e) {
    return (e as { code?: string }).code;
  }
}

const READ_ONLY_TRANSACTION = "25006";
const INSUFFICIENT_PRIVILEGE = "42501";

describe("the connection is read-only whatever the role", () => {
  // The owner role could write; the pool's session setting must stop it anyway.
  for (const [name, url] of [["owner role", TEST_DATABASE_URL], ["read-only role", SEAL_DATABASE_URL]] as const) {
    it(`refuses writes through the pool (${name})`, async () => {
      const p = pool(url);
      assert.equal(await sqlState(p, "CREATE TEMP TABLE seal_write_probe (x int)"), READ_ONLY_TRANSACTION);
      assert.equal(
        await sqlState(p, "INSERT INTO institutions (name) VALUES ('seal write probe')"),
        READ_ONLY_TRANSACTION,
      );
      assert.equal(await sqlState(p, "UPDATE gprs SET status = status WHERE false"), READ_ONLY_TRANSACTION);
    });
  }

  it("an explicit READ WRITE transaction is still stopped by the role's grants", async () => {
    // A transaction can still ask for READ WRITE explicitly; the production role's grants are the
    // layer that holds then. Checked here so the reliance on both layers is visible.
    const p = pool(SEAL_DATABASE_URL);
    const client = await p.connect();
    try {
      await client.query("BEGIN READ WRITE");
      const code = await client.query("INSERT INTO institutions (name) VALUES ('seal write probe')")
        .then(() => undefined, (e: { code?: string }) => e.code);
      assert.equal(code, INSUFFICIENT_PRIVILEGE);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});

describe("the read-only role sees only the contract's columns", () => {
  it("can read every contract column", async () => {
    const p = pool(SEAL_DATABASE_URL);
    await p.query("SELECT id, institution_id, data, status, file_hash FROM gprs LIMIT 1");
    await p.query("SELECT id, embed_domains FROM institutions LIMIT 1");
  });

  for (const sql of [
    "SELECT * FROM gprs LIMIT 1",
    "SELECT filename FROM gprs LIMIT 1",
    "SELECT created_at FROM gprs LIMIT 1",
    "SELECT name FROM institutions LIMIT 1",
    "SELECT preview_hosts FROM institutions LIMIT 1",
  ]) {
    it(`refuses: ${sql}`, async () => {
      assert.equal(await sqlState(pool(SEAL_DATABASE_URL), sql), INSUFFICIENT_PRIVILEGE);
    });
  }
});
