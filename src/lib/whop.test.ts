import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { isEntitled, isStale, WHOP_CACHE_TTL_MS } from "./whop";

describe("isEntitled", () => {
  it("lets admins and customers through", () => {
    expect(isEntitled("admin")).toBe(true);
    expect(isEntitled("customer")).toBe(true);
  });

  it("refuses no_access and anything unrecognised", () => {
    expect(isEntitled("no_access")).toBe(false);
    expect(isEntitled("")).toBe(false);
    expect(isEntitled(null)).toBe(false);
    expect(isEntitled(undefined)).toBe(false);
    // A level Whop might add later must not be treated as a yes by default.
    expect(isEntitled("trialing")).toBe(false);
    expect(isEntitled("ADMIN")).toBe(false);
  });
});

describe("isStale", () => {
  const now = 1_000_000_000_000;

  it("treats a never-checked user as stale", () => {
    expect(isStale(null, now)).toBe(true);
    expect(isStale(undefined, now)).toBe(true);
  });

  it("keeps a fresh answer", () => {
    expect(isStale(new Date(now - 1000), now)).toBe(false);
  });

  it("expires an answer once the TTL is reached", () => {
    expect(isStale(new Date(now - WHOP_CACHE_TTL_MS), now)).toBe(true);
    expect(isStale(new Date(now - WHOP_CACHE_TTL_MS - 1), now)).toBe(true);
  });

  it("does not trust a cached yes indefinitely — a cancelled plan expires", () => {
    const aWeek = 7 * 24 * 60 * 60 * 1000;
    expect(isStale(new Date(now - aWeek), now)).toBe(true);
  });
});

describe("checkWhopAccess fails closed", () => {
  const ORIGINAL = { ...process.env };

  beforeEach(() => {
    process.env.WHOP_API_KEY = "test-key";
    process.env.WHOP_PRO_RESOURCE_ID = "prod_test";
    vi.resetModules();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL };
    vi.unstubAllGlobals();
  });

  async function freshModule() {
    return await import("./whop");
  }

  it("denies when Whop returns an error status", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    const { checkWhopAccess } = await freshModule();
    expect(await checkWhopAccess("user_1", "prod_test")).toBe("no_access");
  });

  it("denies when the network throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const { checkWhopAccess } = await freshModule();
    expect(await checkWhopAccess("user_1", "prod_test")).toBe("no_access");
  });

  it("denies on a malformed body", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ unexpected: true })));
    const { checkWhopAccess } = await freshModule();
    expect(await checkWhopAccess("user_1", "prod_test")).toBe("no_access");
  });

  it("denies when has_access is false even if a level is present", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      Response.json({ has_access: false, access_level: "customer" })));
    const { checkWhopAccess } = await freshModule();
    expect(await checkWhopAccess("user_1", "prod_test")).toBe("no_access");
  });

  it("denies with no user id or no resource id", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      Response.json({ has_access: true, access_level: "customer" })));
    const { checkWhopAccess } = await freshModule();
    expect(await checkWhopAccess("", "prod_test")).toBe("no_access");
    expect(await checkWhopAccess("user_1", "")).toBe("no_access");
  });

  it("allows only on an explicit entitled answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      Response.json({ has_access: true, access_level: "customer" })));
    const { checkWhopAccess } = await freshModule();
    expect(await checkWhopAccess("user_1", "prod_test")).toBe("customer");
  });
});

describe("verifyWhopUserToken", () => {
  it("returns null when no token header is present", async () => {
    process.env.WHOP_APP_ID = "app_test";
    vi.resetModules();
    const { verifyWhopUserToken } = await import("./whop");
    const headers = new Headers();
    expect(await verifyWhopUserToken(headers)).toBeNull();
  });

  it("rejects a garbage token rather than throwing", async () => {
    process.env.WHOP_APP_ID = "app_test";
    vi.resetModules();
    const { verifyWhopUserToken } = await import("./whop");
    const headers = new Headers({ "x-whop-user-token": "not.a.jwt" });
    expect(await verifyWhopUserToken(headers)).toBeNull();
  });
});
