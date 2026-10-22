// GET /api/public/badge?hash=<sha256 hex | sha256:hex>&file_id=<id>   (specs/02-lookup-api)
//
// Answers 200 {"hash":"sha256:<hex>"} only when a published record exists for the keys AND the asking
// page's website is on that record's institutions' list. Everything else is a silent 204: the page
// never learns whether the record is missing, unpublished, refused for its website, or whether we
// failed, because a reason would let anyone probe which hashes exist and which websites are listed.
//
// Never 404 or 500: browsers print both as red console errors on the institution's page.
import { getConnInfo } from "@hono/node-server/conninfo";
import { Hono, type Context } from "hono";
import type { Config } from "../config.js";
import type { Pool } from "../db.js";
import { errorFields, type Logger } from "../log.js";
import { TtlCache, type Clock } from "../lib/cache.js";
import { embedOriginAllowed } from "../lib/origin.js";
import { parseBadgeQuery, type EmbedKeys } from "../lib/query.js";
import { clientIp, FixedWindowLimiter } from "../lib/rate-limit.js";
import { findRecordRows } from "../lib/records.js";
import { decide, type SealAnswer } from "../lib/validity.js";

export const CACHE_TTL_MS = 60_000;
const CACHE_MAX = 5_000;
const RATE_LIMIT = 120;
const RATE_WINDOW_MS = 60_000;

export interface BadgeDeps {
  config: Config;
  pool: Pool;
  logger: Logger;
  clock?: Clock;
}

export function badgeRoutes({ config, pool, logger, clock = Date.now }: BadgeDeps): Hono {
  // Positive and negative answers both live 60 s: no hook from gami-app can clear this cache, so an
  // operator's list change or a record's status change shows within a minute (R18). Negative entries
  // make a flood of invented keys cost one query per key per minute.
  const cache = new TtlCache<SealAnswer | null>(CACHE_TTL_MS, CACHE_MAX, clock);
  const limiter = new FixedWindowLimiter(RATE_LIMIT, RATE_WINDOW_MS, clock);
  const allowLocalhost = config.nodeEnv !== "production" || config.embedAllowLocalhost;

  async function lookup(keys: EmbedKeys): Promise<SealAnswer | null> {
    const key = JSON.stringify([keys.hash ?? "", keys.fileId ?? ""]);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const rows = await findRecordRows(pool, keys);
    const answer = decide(rows, (id, reason) => logger("warn", "inconsistent record row skipped", { id, reason }));
    cache.set(key, answer); // only reached when the lookup succeeded: a failure is never cached (R16)
    return answer;
  }

  const routes = new Hono();

  // Second net: anything thrown outside the lookup's own try is still the silent 204 with CORS,
  // never the app-wide 500 (R14).
  routes.onError((e, c) => {
    logger("error", "seal route failed", errorFields(e));
    return c.body(null, 204, headers(c.req.header("origin") ?? null, "no-store"));
  });

  routes.get("/api/public/badge", async (c) => {
    const origin = c.req.header("origin") ?? null;

    if (!limiter.allow(clientIp({ remoteAddress: remoteAddress(c), header: (n) => c.req.header(n) }, config.trustProxy))) {
      return c.json({ error: "Too many requests" }, 429, headers(origin, "no-store"));
    }

    const keys = parseBadgeQuery(new URL(c.req.url).searchParams);
    if (!keys) {
      // About the request's shape, never about a record; the URL never changes meaning, so it caches.
      return c.json({ error: "Provide a valid hash and/or file_id" }, 400, headers(origin, "public, max-age=3600"));
    }

    let answer: SealAnswer | null;
    try {
      answer = await lookup(keys);
    } catch (e) {
      // Database down or slow, or a bug: not an answer about the record. Silent on the page, loud here.
      logger("error", "seal lookup failed", errorFields(e));
      return c.body(null, 204, headers(origin, "no-store"));
    }

    // The website check runs on every request, cache hit or not: who is asking changes, the record
    // does not. Both decisions are no-store so a browser never keeps a seal a list no longer allows.
    if (!answer || !embedOriginAllowed(origin, answer.embedDomains, { allowLocalhost })) {
      return c.body(null, 204, headers(origin, "no-store"));
    }
    return c.json({ hash: answer.hash }, 200, headers(origin, "no-store"));
  });

  return routes;
}

/**
 * CORS and caching on every answer (R15). The origin is echoed rather than "*" so the grant names the
 * page we decided for, and Vary: Origin stops any cache reusing one website's answer for another.
 */
function headers(origin: string | null, cacheControl: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin && origin !== "null" ? origin : "*",
    "Vary": "Origin",
    "Cache-Control": cacheControl,
  };
}

/** The TCP peer, when running under the Node server (absent in in-process tests). */
function remoteAddress(c: Context): string | undefined {
  try {
    return getConnInfo(c).remote.address;
  } catch {
    return undefined;
  }
}
