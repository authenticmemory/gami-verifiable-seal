// Per-client request limit and client identification (specs/02-lookup-api R17). In process memory, so
// it holds for one instance only; a second instance doubles the effective limit.
import { isIPv4, isIPv6 } from "node:net";
import type { Clock } from "./cache.js";

/** Key used once the limiter holds `maxKeys` clients: every newcomer shares this one window. */
export const OVERFLOW_KEY = "overflow";

/**
 * Fixed windows per key. Expired windows are swept at most once per window, and at most `maxKeys`
 * clients are tracked at once, so memory stays bounded however many addresses a client cycles through.
 */
export class FixedWindowLimiter {
  readonly #windows = new Map<string, { count: number; resetAt: number }>();
  #nextSweep = 0;

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: Clock = Date.now,
    private readonly maxKeys = 10_000,
  ) {}

  /** Counts the request; false when the key has used up its window. */
  allow(key: string): boolean {
    const now = this.now();
    this.#sweep(now);
    // A full table means a flood of new clients. They share one window until the next sweep instead of
    // growing the map, or evicting someone and resetting their count, which would lift the limit.
    if (!this.#windows.has(key) && this.#windows.size >= this.maxKeys) key = OVERFLOW_KEY;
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
 * The client's rate-limit key: its IP, with IPv6 cut to its /64 (see `rateLimitKey`).
 *
 * Without TRUST_PROXY: the TCP peer, and forwarded headers are ignored (a client can write anything
 * into them). With TRUST_PROXY (production, behind Cloudflare and Caddy, which only accept Cloudflare
 * on :443): Cloudflare's CF-Connecting-IP, as gami-app does; failing that, the RIGHTMOST
 * X-Forwarded-For entry, the one our own proxy appended (leftmost entries are what the client sent).
 */
export function clientIp(req: ClientIpInput, trustProxy: boolean): string {
  if (trustProxy) {
    const cf = req.header("cf-connecting-ip")?.trim();
    if (cf) return rateLimitKey(cf);
    const hops = req.header("x-forwarded-for")?.split(",").map((h) => h.trim()).filter(Boolean);
    const last = hops?.[hops.length - 1];
    if (last) return rateLimitKey(last);
  }
  return req.remoteAddress ? rateLimitKey(req.remoteAddress) : "anon";
}

/**
 * One key per client. A single IPv6 subscriber usually holds a whole /64, so keying on the full address
 * would give them 2^64 fresh windows; the /64 is the client. An IPv4-mapped address (::ffff:1.2.3.4)
 * is the IPv4 client it maps. Anything that is not an IP is kept as it is.
 */
export function rateLimitKey(ip: string): string {
  const addr = ip.replace(/%.*$/, ""); // zone id, e.g. fe80::1%eth0
  if (isIPv4(addr) || !isIPv6(addr)) return ip;
  const groups = expandIPv6(addr);
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return [groups[6]! >> 8, groups[6]! & 0xff, groups[7]! >> 8, groups[7]! & 0xff].join(".");
  }
  return `${groups.slice(0, 4).map((g) => g.toString(16)).join(":")}::/64`;
}

/** The eight 16-bit groups of a valid IPv6 address. */
function expandIPv6(addr: string): number[] {
  const [head = "", tail] = addr.toLowerCase().split("::");
  const parse = (part: string): number[] =>
    part === ""
      ? []
      : part.split(":").flatMap((g) => {
          if (!g.includes(".")) return [parseInt(g, 16)];
          const [a = 0, b = 0, c = 0, d = 0] = g.split(".").map(Number); // trailing embedded IPv4
          return [(a << 8) | b, (c << 8) | d];
        });
  const left = parse(head);
  if (tail === undefined) return left;
  const right = parse(tail);
  return [...left, ...new Array<number>(8 - left.length - right.length).fill(0), ...right];
}
