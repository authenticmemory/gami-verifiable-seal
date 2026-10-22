// GET /healthz (specs/01-foundation R6): whether the service can do its job, which needs the database.
// The body never carries error text, hosts or versions; the reason is in our logs, not on the wire.
import { Hono } from "hono";
import { databaseReachable, type Pool } from "../db.js";

export function healthRoutes(pool: Pool): Hono {
  return new Hono().get("/healthz", async (c) => {
    c.header("Cache-Control", "no-store");
    return (await databaseReachable(pool))
      ? c.json({ status: "ok" }, 200)
      : c.json({ status: "unavailable" }, 503);
  });
}
