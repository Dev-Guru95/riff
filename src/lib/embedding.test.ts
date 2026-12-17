import { describe, it, expect, afterEach } from "vitest";
import { isAllowedEmbedOrigin } from "./embedding";

// The Whop configuration these tests stand in for:
const WHOP = ["https://whop.com", "https://*.whop.com"];

describe("isAllowedEmbedOrigin", () => {
  it("allows an exactly listed origin", () => {
    expect(isAllowedEmbedOrigin("https://whop.com", WHOP)).toBe(true);
  });

  it("allows a subdomain via the *. wildcard, at any depth", () => {
    expect(isAllowedEmbedOrigin("https://app.whop.com", WHOP)).toBe(true);
    expect(isAllowedEmbedOrigin("https://a.b.whop.com", WHOP)).toBe(true);
  });

  it("refuses a lookalike that merely ends in the same letters", () => {
    // The bug this guards: endsWith("whop.com") without the dot would pass these.
    expect(isAllowedEmbedOrigin("https://evilwhop.com", WHOP)).toBe(false);
    expect(isAllowedEmbedOrigin("https://notwhop.com", WHOP)).toBe(false);
  });

  it("refuses an attacker domain that only contains the host", () => {
    expect(isAllowedEmbedOrigin("https://whop.com.evil.net", WHOP)).toBe(false);
  });

  it("refuses a scheme downgrade", () => {
    expect(isAllowedEmbedOrigin("http://whop.com", WHOP)).toBe(false);
  });

  it("refuses a different port on an allowed host", () => {
    expect(isAllowedEmbedOrigin("https://whop.com:8443", WHOP)).toBe(false);
  });

  it("refuses everything when nothing is configured", () => {
    expect(isAllowedEmbedOrigin("https://whop.com", [])).toBe(false);
  });

  it("refuses null, empty and unparseable origins", () => {
    expect(isAllowedEmbedOrigin(null, WHOP)).toBe(false);
    expect(isAllowedEmbedOrigin("", WHOP)).toBe(false);
    expect(isAllowedEmbedOrigin("not a url", WHOP)).toBe(false);
    // "null" is what a sandboxed iframe sends as its Origin.
    expect(isAllowedEmbedOrigin("null", WHOP)).toBe(false);
  });

  it("does not let the bare host in through the wildcard entry alone", () => {
    expect(isAllowedEmbedOrigin("https://whop.com", ["https://*.whop.com"])).toBe(false);
  });
});

describe("requestSelfOrigins / isTrustedOrigin behind a reverse proxy", () => {
  const ORIGINAL = process.env.APP_URL;
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = ORIGINAL;
  });

  function headersOf(h: Record<string, string>) {
    return { get: (n: string) => h[n.toLowerCase()] ?? null };
  }

  it("THE REGRESSION: trusts the public origin when the app is served internally", async () => {
    // This is exactly what broke the live site: the browser sends
    // riffartists.com, but the app only ever saw localhost:4003.
    process.env.APP_URL = "https://riffartists.com";
    const { requestSelfOrigins, isTrustedOrigin } = await import("./embedding");
    const selves = requestSelfOrigins(
      headersOf({ "x-forwarded-host": "riffartists.com", "x-forwarded-proto": "https", host: "localhost:4003" }),
      "http://localhost:4003",
    );
    expect(isTrustedOrigin("https://riffartists.com", selves, WHOP)).toBe(true);
  });

  it("still refuses a hostile origin behind the same proxy", async () => {
    process.env.APP_URL = "https://riffartists.com";
    const { requestSelfOrigins, isTrustedOrigin } = await import("./embedding");
    const selves = requestSelfOrigins(
      headersOf({ "x-forwarded-host": "riffartists.com", "x-forwarded-proto": "https" }),
      "http://localhost:4003",
    );
    expect(isTrustedOrigin("https://evil.com", selves, WHOP)).toBe(false);
    expect(isTrustedOrigin("https://evilwhop.com", selves, WHOP)).toBe(false);
  });

  it("still lets the permitted embedder through", async () => {
    process.env.APP_URL = "https://riffartists.com";
    const { requestSelfOrigins, isTrustedOrigin } = await import("./embedding");
    const selves = requestSelfOrigins(headersOf({ host: "localhost:4003" }), "http://localhost:4003");
    expect(isTrustedOrigin("https://whop.com", selves, WHOP)).toBe(true);
    expect(isTrustedOrigin("https://app.whop.com", selves, WHOP)).toBe(true);
  });

  it("takes the first hop when several proxies are chained", async () => {
    delete process.env.APP_URL;
    const { requestSelfOrigins, isTrustedOrigin } = await import("./embedding");
    const selves = requestSelfOrigins(
      headersOf({ "x-forwarded-host": "riffartists.com, inner.local", "x-forwarded-proto": "https, http" }),
      "http://localhost:4003",
    );
    expect(isTrustedOrigin("https://riffartists.com", selves, WHOP)).toBe(true);
  });

  it("works with no proxy headers at all (direct access)", async () => {
    delete process.env.APP_URL;
    const { requestSelfOrigins, isTrustedOrigin } = await import("./embedding");
    const selves = requestSelfOrigins(headersOf({}), "http://localhost:4004");
    expect(isTrustedOrigin("http://localhost:4004", selves, WHOP)).toBe(true);
    expect(isTrustedOrigin("https://evil.com", selves, WHOP)).toBe(false);
  });
})
