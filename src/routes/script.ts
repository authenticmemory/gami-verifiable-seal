// GET /badge.js (specs/03-badge-delivery R12).
//
// Five-minute browser cache: institutions paste this URL once, so it cannot carry a version, and a fix
// must reach their pages within minutes. The ETag keeps the revalidation after that cheap (304).
import { Hono } from "hono";
import type { BadgeScript } from "../lib/badge-script.js";

export function scriptRoutes(script: BadgeScript): Hono {
  return new Hono().get("/badge.js", (c) => {
    const headers: Record<string, string> = {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "ETag": script.etag,
      "Access-Control-Allow-Origin": "*",
      // Pages that set Cross-Origin-Embedder-Policy may still load it.
      "Cross-Origin-Resource-Policy": "cross-origin",
      "X-Content-Type-Options": "nosniff",
    };
    if (etagMatches(c.req.header("if-none-match"), script.etag)) {
      return c.body(null, 304, headers);
    }
    return c.body(script.body, 200, headers);
  });
}

/** If-None-Match may list several tags, may use weak form, or be "*". */
function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  return header.split(",").some((t) => {
    const tag = t.trim();
    return tag === "*" || tag === etag || tag === `W/${etag}`;
  });
}
