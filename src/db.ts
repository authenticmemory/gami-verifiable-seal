// The database pool (specs/01-foundation R4, R5).
//
// Read-only by construction: every connection starts with default_transaction_read_only=on, so a
// write through this pool fails in Postgres (SQLSTATE 25006) whatever the code does. Production adds
// a second layer, a role with SELECT on named columns only (specs/reference/gami-app-contract.md).
import pg from "pg";
import { errorFields, type Logger } from "./log.js";

export type Pool = pg.Pool;

export function createPool(databaseUrl: string, logger: Logger): Pool {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 2_000,
    idleTimeoutMillis: 30_000,
    // Server-side limit, plus a client-side one slightly above it for a network that stops answering.
    statement_timeout: 2_000,
    query_timeout: 2_500,
    options: "-c default_transaction_read_only=on",
    application_name: "gami-verifiable-seal",
  });
  // An idle client losing its connection (database restart) emits here. Without a listener Node
  // treats it as an unhandled error and exits; the next query simply opens a new connection.
  pool.on("error", (e) => logger("warn", "idle database client failed", errorFields(e)));
  return pool;
}

/** Can the service reach its database right now? Never throws. */
export async function databaseReachable(pool: Pool): Promise<boolean> {
  try {
    await pool.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}
