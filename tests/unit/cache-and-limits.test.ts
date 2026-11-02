// Cache and rate limit, with a fake clock (specs/02-lookup-api R17, R18; validation A23–A25, A30).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TtlCache } from "../../src/lib/cache.js";
import { clientIp, FixedWindowLimiter, OVERFLOW_KEY, rateLimitKey } from "../../src/lib/rate-limit.js";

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

  it("past the key cap, newcomers share one overflow window and the map stops growing", () => {
    const clock = fakeClock();
    const limiter = new FixedWindowLimiter(3, 60_000, clock.now, 100);
    for (let i = 0; i < 100; i++) assert.equal(limiter.allow(`ip-${i}`), true);
    for (let i = 100; i < 103; i++) assert.equal(limiter.allow(`ip-${i}`), true, "overflow window has room");
    for (let i = 103; i < 10_000; i++) assert.equal(limiter.allow(`ip-${i}`), false, "overflow window used up");
    assert.equal(limiter.size, 101, "the tracked clients plus the overflow window");
    assert.equal(limiter.allow("ip-0"), true, "a tracked client keeps its own window");
    clock.advance(60_000);
    assert.equal(limiter.allow("ip-5000"), true, "the sweep frees the table");
    assert.equal(limiter.size, 1);
  });

  it("the overflow key cannot be an IP key", () => {
    assert.equal(rateLimitKey(OVERFLOW_KEY), OVERFLOW_KEY);
    assert.notEqual(rateLimitKey("::1"), OVERFLOW_KEY);
  });
});

describe("rateLimitKey", () => {
  it("keeps IPv4 addresses and non-IP keys as they are", () => {
    assert.equal(rateLimitKey("203.0.113.9"), "203.0.113.9");
    assert.equal(rateLimitKey("anon"), "anon");
    assert.equal(rateLimitKey("not an ip"), "not an ip");
  });

  it("puts every IPv6 address of one /64 in one key, and another /64 in another", () => {
    const key = rateLimitKey("2001:db8:85a3:12::1");
    assert.equal(key, "2001:db8:85a3:12::/64");
    for (const ip of ["2001:db8:85a3:12:ffff:ffff:ffff:ffff", "2001:0DB8:85A3:0012:abcd::9", "2001:db8:85a3:12::"]) {
      assert.equal(rateLimitKey(ip), key, ip);
    }
    assert.equal(rateLimitKey("2001:db8:85a3:13::1"), "2001:db8:85a3:13::/64");
  });

  it("expands :: wherever it sits, and drops a zone id", () => {
    assert.equal(rateLimitKey("::1"), "0:0:0:0::/64");
    assert.equal(rateLimitKey("2001:db8::"), "2001:db8:0:0::/64");
    assert.equal(rateLimitKey("fe80::1%eth0"), "fe80:0:0:0::/64");
    assert.equal(rateLimitKey("1:2:3:4:5:6:7:8"), "1:2:3:4::/64");
    assert.equal(rateLimitKey("64:ff9b::192.0.2.1"), "64:ff9b:0:0::/64");
  });

  it("keys an IPv4-mapped address as the IPv4 client", () => {
    assert.equal(rateLimitKey("::ffff:203.0.113.9"), "203.0.113.9");
    assert.equal(rateLimitKey("::ffff:cb00:7109"), "203.0.113.9");
  });

  it("clientIp returns the /64 for an IPv6 visitor, from every source", () => {
    const req = (headers: Record<string, string>, remoteAddress?: string) => ({
      remoteAddress,
      header: (n: string) => headers[n.toLowerCase()],
    });
    assert.equal(clientIp(req({ "cf-connecting-ip": "2001:db8:1:2:3:4:5:6" }), true), "2001:db8:1:2::/64");
    assert.equal(clientIp(req({ "x-forwarded-for": "6.6.6.6, 2001:db8:1:2::9" }), true), "2001:db8:1:2::/64");
    assert.equal(clientIp(req({}, "::ffff:10.0.0.5"), false), "10.0.0.5");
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
