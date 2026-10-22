// Per-client request limit and client identification (specs/02-lookup-api R17). In process memory, so
// it holds for one instance only; a second instance doubles the effective limit.
import type { Clock } from "./cache.js";

/** Fixed windows per key. Expired windows are swept at most once per window, so memory stays bounded. */
export class FixedWindowLimiter {
  readonly #windows = new Map<string, { count: number; resetAt: number }>();
  #nextSweep = 0;

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: Clock = Date.now,
  ) {}

  /** Counts the request; false when the key has used up its window. */
  allow(key: string): boolean {
    const now = this.now();
    this.#sweep(now);
    const w = this.#windows.get(key);
    if (!w || now >= w.resetAt) {
      this.#windows.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    if (w.count >= this.max) return false;
    w.count++;
    return true;
  }

  get size(): number {
    return this.#windows.size;
  }

  #sweep(now: number): void {
    if (now < this.#nextSweep) return;
    this.#nextSweep = now + this.windowMs;
    for (const [key, w] of this.#windows) if (now >= w.resetAt) this.#windows.delete(key);
  }
}

export interface ClientIpInput {
  /** The TCP peer address, when the server knows it. */
  remoteAddress?: string | undefined;
  header(name: string): string | undefined;
}

/**
 * The client's IP, used only as a rate-limit key.
 *
 * Without TRUST_PROXY: the TCP peer, and forwarded headers are ignored (a client can write anything
 * into them). With TRUST_PROXY (production, behind Cloudflare and Caddy, which only accept Cloudflare
 * on :443): Cloudflare's CF-Connecting-IP, as gami-app does; failing that, the RIGHTMOST
 * X-Forwarded-For entry, the one our own proxy appended (leftmost entries are what the client sent).
 */
export function clientIp(req: ClientIpInput, trustProxy: boolean): string {
  if (trustProxy) {
    const cf = req.header("cf-connecting-ip")?.trim();
    if (cf) return cf;
    const hops = req.header("x-forwarded-for")?.split(",").map((h) => h.trim()).filter(Boolean);
    const last = hops?.[hops.length - 1];
    if (last) return last;
  }
  return req.remoteAddress || "anon";
}
