// GET /api/public/badge?hash=<sha256 hex | sha256:hex>   (specs/02-lookup-api)
//
// Answers 200 {"hash":"sha256:<hex>"} only when a published record exists for the hash AND the asking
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
import { parseBadgeQuery } from "../lib/query.js";
import { clientIp, FixedWindowLimiter } from "../lib/rate-limit.js";
import { findRecordRows } from "../lib/records.js";
import { decide, type SealAnswer } from "../lib/validity.js";

export const CACHE_TTL_MS = 30_000;
/** Least time between two database re-reads of one record forced by websites it does not list. */
export const RECHECK_MS = 10_000;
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
  // Positive and negative answers both live CACHE_TTL_MS (30 s): no hook from gami-app can clear this
  // cache, so an operator's list change or a record's status change shows within 30 s (R18). Negative entries
  // make a flood of invented hashes cost one query per hash per TTL.
  const cache = new TtlCache<{ answer: SealAnswer | null; fetchedAt: number }>(CACHE_TTL_MS, CACHE_MAX, clock);
  const limiter = new FixedWindowLimiter(RATE_LIMIT, RATE_WINDOW_MS, clock);

  // Lookups running now, by hash. Concurrent misses on one hash (a busy page just after its entry
  // expired) share one query instead of each queueing for the pool (R20).
  const inFlight = new Map<string, Promise<SealAnswer | null>>();

  function fetchAnswer(hash: string): Promise<SealAnswer | null> {
    let pending = inFlight.get(hash);
    if (!pending) {
      pending = readAnswer(hash).finally(() => inFlight.delete(hash));
      inFlight.set(hash, pending);
    }
    return pending;
  }

  async function readAnswer(hash: string): Promise<SealAnswer | null> {
    const rows = await findRecordRows(pool, hash);
    const answer = decide(rows, (id, reason) => logger("warn", "inconsistent record row skipped", { id, reason }));
    // Only reached when the lookup succeeded: a failure is never cached (R16).
    cache.set(hash, { answer, fetchedAt: clock() });
    return answer;
  }

  /**
   * The seal answer for this page, or null for "show nothing". The website check runs on every request,
   * cache hit or not: who is asking changes, the record does not.
   */
  async function sealFor(hash: string, origin: string | null): Promise<SealAnswer | null> {
    const allowed = (a: SealAnswer | null): a is SealAnswer =>
      a !== null && embedOriginAllowed(origin, a.embedDomains);

    const hit = cache.get(hash);
    if (hit === undefined) {
      const answer = await fetchAnswer(hash);
      return allowed(answer) ? answer : null;
    }
    if (allowed(hit.answer)) return hit.answer;

    // A cached record whose websites do not include this page. The list may have changed since it was
    // read (an operator just added this site), so drop the entry and read again, but at most once per
    // RECHECK_MS per record: otherwise a copied tag on a busy site, or forged origins, would turn every
    // request into a query and keep emptying the listed site's cache. A cached "no record" is not about
    // websites and keeps its full TTL.
    if (hit.answer === null || clock() - hit.fetchedAt < RECHECK_MS) return null;
    cache.delete(hash);
    const fresh = await fetchAnswer(hash);
    return allowed(fresh) ? fresh : null;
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
    
    const hash = parseBadgeQuery(new URL(c.req.url).searchParams);
    if (!hash) {
      // About the request's shape, never about a record; the URL never changes meaning, so it caches.
      return c.json({ error: "Provide a valid hash" }, 400, headers(origin, "public, max-age=3600"));
    }
    
    let answer: SealAnswer | null;
    try {
      answer = await sealFor(hash, origin);
    } catch (e) {
      // Database down or slow, or a bug: not an answer about the record. Silent on the page, loud here.
      logger("error", "seal lookup failed", errorFields(e));
      return c.body(null, 204, headers(origin, "no-store"));
    }

    // Both decisions are no-store so a browser never keeps a seal a list no longer allows.
    if (!answer) return c.body(null, 204, headers(origin, "no-store"));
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
    // Phase 03 R14: usable from pages that set Cross-Origin-Embedder-Policy; never content-sniffed.
    "Cross-Origin-Resource-Policy": "cross-origin",
    "X-Content-Type-Options": "nosniff",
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
