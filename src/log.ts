// One JSON object per line on stdout (specs/01-foundation R9). Docker collects it as is.
import type { MiddlewareHandler } from "hono";

export type Level = "info" | "warn" | "error";

export type Logger = (level: Level, msg: string, fields?: Record<string, unknown>) => void;

export const log: Logger = (level, msg, fields = {}) => {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields })}\n`);
};

/** Error fields for a log line: message and stack, nothing from the request. */
export function errorFields(e: unknown): Record<string, unknown> {
  return e instanceof Error ? { error: e.message, stack: e.stack } : { error: String(e) };
}

/**
 * One line per request: method, path (never the query string), status, duration. No headers, cookies
 * or bodies: the query and the Origin say which records a page shows, and that stays out of logs.
 */
export function requestLog(logger: Logger): MiddlewareHandler {
  return async (c, next) => {
    const start = performance.now();
    await next();
    logger("info", "request", {
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Math.round(performance.now() - start),
    });
  };
}
