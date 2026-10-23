// Cache and rate limit, with a fake clock (specs/02-lookup-api R17, R18; validation A23–A25).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TtlCache } from "../../src/lib/cache.js";
import { clientIp, FixedWindowLimiter } from "../../src/lib/rate-limit.js";

function fakeClock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => { t += ms; } };
}

describe("TtlCache", () => {
  it("keeps an entry until exactly the TTL, then drops it", () => {
    const clock = fakeClock();
    const cache = new TtlCache<string | null>(60_000, 10, clock.now);
    cache.set("k", "v");
    clock.advance(59_999);
    assert.equal(cache.get("k"), "v");
    clock.advance(1);
    assert.equal(cache.get("k"), undefined);
    assert.equal(cache.size, 0);
  });

  it("stores negative answers (null) as hits", () => {
    const cache = new TtlCache<string | null>(60_000, 10, fakeClock().now);
    cache.set("k", null);
    assert.equal(cache.get("k"), null);
    assert.equal(cache.get("missing"), undefined);
  });

  it("evicts the oldest entry at the cap", () => {
    const cache = new TtlCache<number>(60_000, 3, fakeClock().now);
    for (const [i, k] of ["a", "b", "c", "d"].entries()) cache.set(k, i);
    assert.equal(cache.size, 3);
    assert.equal(cache.get("a"), undefined);
    assert.equal(cache.get("d"), 3);
  });

  it("delete removes one entry and leaves the rest", () => {
    const cache = new TtlCache<number>(60_000, 10, fakeClock().now);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.delete("a");
    cache.delete("missing");
    assert.equal(cache.get("a"), undefined);
    assert.equal(cache.get("b"), 2);
  });

  it("re-setting a key refreshes its TTL and its place in line", () => {
    const clock = fakeClock();
    const cache = new TtlCache<number>(60_000, 2, clock.now);
    cache.set("a", 1);
    cache.set("b", 2);
    clock.advance(30_000);
    cache.set("a", 3);
    cache.set("c", 4); // evicts b, now the oldest
    assert.equal(cache.get("b"), undefined);
    clock.advance(45_000);
    assert.equal(cache.get("a"), 3, "a's TTL restarted at its re-set");
  });
});

describe("FixedWindowLimiter", () => {
  it("allows 120 in a window and refuses the 121st, per key", () => {
    const limiter = new FixedWindowLimiter(120, 60_000, fakeClock().now);
    for (let i = 0; i < 120; i++) assert.equal(limiter.allow("ip-1"), true, `request ${i + 1}`);
    assert.equal(limiter.allow("ip-1"), false);
    assert.equal(limiter.allow("ip-2"), true, "another client is unaffected");
  });

  it("resets when the window ends", () => {
    const clock = fakeClock();
    const limiter = new FixedWindowLimiter(2, 60_000, clock.now);
    limiter.allow("k");
    limiter.allow("k");
    assert.equal(limiter.allow("k"), false);
    clock.advance(60_000);
    assert.equal(limiter.allow("k"), true);
  });

  it("sweeps expired windows so memory stays bounded", () => {
    const clock = fakeClock();
    const limiter = new FixedWindowLimiter(5, 60_000, clock.now);
    for (let i = 0; i < 1000; i++) limiter.allow(`ip-${i}`);
    assert.equal(limiter.size, 1000);
    clock.advance(60_000);
    limiter.allow("new");
    assert.equal(limiter.size, 1);
  });
});

describe("clientIp", () => {
  const req = (headers: Record<string, string>, remoteAddress?: string) => ({
    remoteAddress,
    header: (n: string) => headers[n.toLowerCase()],
  });

  it("without TRUST_PROXY, ignores forwarded headers and uses the peer", () => {
    assert.equal(clientIp(req({ "x-forwarded-for": "1.1.1.1", "cf-connecting-ip": "2.2.2.2" }, "10.0.0.5"), false), "10.0.0.5");
  });

  it("with TRUST_PROXY, prefers Cloudflare's CF-Connecting-IP", () => {
    assert.equal(clientIp(req({ "cf-connecting-ip": " 203.0.113.9 ", "x-forwarded-for": "6.6.6.6, 172.70.1.1" }, "172.18.0.3"), true), "203.0.113.9");
  });

  it("with TRUST_PROXY and no CF header, uses the rightmost X-Forwarded-For entry", () => {
    assert.equal(clientIp(req({ "x-forwarded-for": "6.6.6.6 , 198.51.100.7" }, "172.18.0.3"), true), "198.51.100.7");
    assert.equal(clientIp(req({ "x-forwarded-for": "198.51.100.7" }), true), "198.51.100.7");
  });

  it("with TRUST_PROXY and no usable header, falls back to the peer, then to one shared bucket", () => {
    assert.equal(clientIp(req({ "x-forwarded-for": " , " }, "172.18.0.3"), true), "172.18.0.3");
    assert.equal(clientIp(req({}), true), "anon");
    assert.equal(clientIp(req({}), false), "anon");
  });
});
