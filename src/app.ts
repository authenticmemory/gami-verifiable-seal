// Builds the HTTP app from its dependencies, so tests can build one against their own pool.
import { Hono } from "hono";
import type { Config } from "./config.js";
import type { Pool } from "./db.js";
import { errorFields, requestLog, type Logger } from "./log.js";
import { healthRoutes } from "./routes/health.js";

export interface AppDeps {
  config: Config;
  pool: Pool;
  logger: Logger;
}

export function createApp({ pool, logger }: AppDeps): Hono {
  const app = new Hono();
  app.use(requestLog(logger));
  app.route("/", healthRoutes(pool));

  // Unknown paths: an empty 404, no framework page.
  app.notFound((c) => c.body(null, 404));
  app.onError((e, c) => {
    logger("error", "unhandled error", errorFields(e));
    return c.body(null, 500);
  });
  return app;
}
