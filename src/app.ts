// Builds the HTTP app from its dependencies, so tests can build one against their own pool.
import { Hono } from "hono";
import type { Config } from "./config.js";
import type { Pool } from "./db.js";
import { errorFields, requestLog, type Logger } from "./log.js";
import type { BadgeScript } from "./lib/badge-script.js";
import type { Clock } from "./lib/cache.js";
import { badgeRoutes } from "./routes/badge.js";
import { healthRoutes } from "./routes/health.js";
import { scriptRoutes } from "./routes/script.js";

export interface AppDeps {
  config: Config;
  pool: Pool;
  logger: Logger;
  /** public/badge.js as served, built once at startup (loadBadgeScript). */
  badgeScript: BadgeScript;
  /** Time source for the seal cache and rate limiter; tests pass a fake one. */
  clock?: Clock;
}

export function createApp({ config, pool, logger, badgeScript, clock }: AppDeps): Hono {
  const app = new Hono();
  app.use(requestLog(logger));
  app.route("/", healthRoutes(pool));
  app.route("/", scriptRoutes(badgeScript));
  app.route("/", badgeRoutes({ config, pool, logger, ...(clock ? { clock } : {}) }));

  // Unknown paths: an empty 404, no framework page.
  app.notFound((c) => c.body(null, 404));
  app.onError((e, c) => {
    logger("error", "unhandled error", errorFields(e));
    return c.body(null, 500);
  });
  return app;
}
