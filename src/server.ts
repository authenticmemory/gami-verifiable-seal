// Entry point: load config, connect, listen, and stop cleanly (specs/01-foundation R2, R7, R8).
import { serve } from "@hono/node-server";
import type { Server } from "node:http";
import { createApp } from "./app.js";
import { BadgeScriptError, loadBadgeScript, type BadgeScript } from "./lib/badge-script.js";
import { ConfigError, loadConfig, redactedConfig, type Config } from "./config.js";
import { createPool } from "./db.js";
import { errorFields, log } from "./log.js";

const SHUTDOWN_DEADLINE_MS = 10_000;

let config: Config;
try {
  config = loadConfig();
} catch (e) {
  if (!(e instanceof ConfigError)) throw e;
  // One line naming the variable, then a non-zero exit: a misconfigured seal must not start.
  log("error", `invalid configuration: ${e.message}`);
  process.exit(1);
}

// The script is built once, with the verifier base written in; a missing or altered placeholder stops
// the start rather than serving a seal whose link goes nowhere.
let badgeScript: BadgeScript;
try {
  badgeScript = loadBadgeScript(config.verifierBaseUrl);
} catch (e) {
  log("error", `cannot serve badge.js: ${e instanceof BadgeScriptError ? e.message : String(e)}`);
  process.exit(1);
}

// No connection is opened here: the service starts even while the database is down (R7), and
// /healthz reports 503 until it is back.
const pool = createPool(config.databaseUrl, log);
const app = createApp({ config, pool, logger: log, badgeScript });

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  log("info", "listening", { port: info.port, config: redactedConfig(config) });
}) as Server;

let stopping = false;
function shutdown(signal: string): void {
  if (stopping) return;
  stopping = true;
  log("info", "shutting down", { signal });

  const deadline = setTimeout(() => {
    log("error", "shutdown deadline passed, forcing exit");
    process.exit(1);
  }, SHUTDOWN_DEADLINE_MS);
  deadline.unref();

  // Stop accepting, let in-flight requests finish, drop idle keep-alive sockets, then the pool.
  server.close(async () => {
    try {
      await pool.end();
      log("info", "database pool closed");
      process.exit(0);
    } catch (e) {
      log("error", "closing the database pool failed", errorFields(e));
      process.exit(1);
    }
  });
  server.closeIdleConnections();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
