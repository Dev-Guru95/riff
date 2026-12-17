import { describe, it, expect, afterEach } from "vitest";
import { rateLimit, clientIp } from "./ratelimit";

describe("rateLimit", () => {
  it("allows up to the limit then blocks", () => {
    const key = "test:block";
    for (let i = 0; i < 3; i++) {
      expect(rateLimit(key, 3, 60_000).ok).toBe(true);
    }
    const blocked = rateLimit(key, 3, 60_000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });

  it("tracks separate keys independently", () => {
    expect(rateLimit("test:a", 1, 60_000).ok).toBe(true);
    expect(rateLimit("test:b", 1, 60_000).ok).toBe(true); // different key, not blocked
    expect(rateLimit("test:a", 1, 60_000).ok).toBe(false);
  });

  it("resets after the window elapses", () => {
    const key = "test:reset";
    expect(rateLimit(key, 1, 1).ok).toBe(true); // 1ms window
    // window expired by next tick
    return new Promise((r) => setTimeout(r, 5)).then(() => {
      expect(rateLimit(key, 1, 1).ok).toBe(true);
    });
  });
});

function reqWith(headers: Record<string, string>): Request {
  return new Request("https://riff.test/api/auth/login", { method: "POST", headers });
}

describe("clientIp", () => {
  const saved = { header: process.env.CLIENT_IP_HEADER, hops: process.env.TRUSTED_PROXY_HOPS };
  afterEach(() => {
    if (saved.header === undefined) delete process.env.CLIENT_IP_HEADER;
    else process.env.CLIENT_IP_HEADER = saved.header;
    if (saved.hops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = saved.hops;
  });

  it("ignores a client-supplied X-Forwarded-For entry", () => {
    delete process.env.CLIENT_IP_HEADER;
    delete process.env.TRUSTED_PROXY_HOPS;
    // The attacker sent "9.9.9.9"; nginx appended the address it actually saw.
    // The old code returned 9.9.9.9 and gave every request its own bucket.
    expect(clientIp(reqWith({ "x-forwarded-for": "9.9.9.9, 203.0.113.7" }))).toBe("203.0.113.7");
  });

  it("gives a spoofing client one bucket, not one per request", () => {
    delete process.env.CLIENT_IP_HEADER;
    delete process.env.TRUSTED_PROXY_HOPS;
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      seen.add(clientIp(reqWith({ "x-forwarded-for": `10.0.0.${i}, 203.0.113.7` })));
    }
    expect([...seen]).toEqual(["203.0.113.7"]);
  });

  it("skips the configured number of proxy hops", () => {
    delete process.env.CLIENT_IP_HEADER;
    process.env.TRUSTED_PROXY_HOPS = "2";
    // Cloudflare set the client, nginx appended Cloudflare's edge.
    expect(clientIp(reqWith({ "x-forwarded-for": "9.9.9.9, 198.51.100.4, 172.70.1.1" }))).toBe(
      "198.51.100.4",
    );
  });

  it("falls back to the oldest proxy-written entry when the chain is short", () => {
    delete process.env.CLIENT_IP_HEADER;
    process.env.TRUSTED_PROXY_HOPS = "2";
    expect(clientIp(reqWith({ "x-forwarded-for": "203.0.113.7" }))).toBe("203.0.113.7");
  });

  it("prefers the configured single-value header", () => {
    process.env.CLIENT_IP_HEADER = "cf-connecting-ip";
    delete process.env.TRUSTED_PROXY_HOPS;
    expect(
      clientIp(reqWith({ "cf-connecting-ip": "198.51.100.9", "x-forwarded-for": "9.9.9.9, 1.1.1.1" })),
    ).toBe("198.51.100.9");
  });

  it("normalises ports, brackets and IPv4-mapped addresses to one bucket", () => {
    delete process.env.CLIENT_IP_HEADER;
    delete process.env.TRUSTED_PROXY_HOPS;
    expect(clientIp(reqWith({ "x-forwarded-for": "203.0.113.7:51234" }))).toBe("203.0.113.7");
    expect(clientIp(reqWith({ "x-forwarded-for": "[2001:db8::1]:443" }))).toBe("2001:db8::1");
    expect(clientIp(reqWith({ "x-forwarded-for": "::ffff:203.0.113.7" }))).toBe("203.0.113.7");
  });

  it("rejects a junk value rather than keying on it", () => {
    delete process.env.CLIENT_IP_HEADER;
    delete process.env.TRUSTED_PROXY_HOPS;
    expect(clientIp(reqWith({ "x-forwarded-for": "not-an-ip" }))).toBe("unknown");
    expect(clientIp(reqWith({ "x-forwarded-for": "not-an-ip", "x-real-ip": "203.0.113.7" }))).toBe(
      "203.0.113.7",
    );
  });

  it("is 'unknown' with no proxy headers at all", () => {
    delete process.env.CLIENT_IP_HEADER;
    delete process.env.TRUSTED_PROXY_HOPS;
    expect(clientIp(reqWith({}))).toBe("unknown");
  });
});
