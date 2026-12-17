import { createRemoteJWKSet, jwtVerify } from "jose";

/**
 * Whop membership, as a second way into the gated parts of Riff.
 *
 * How Whop identifies the member
 * ------------------------------
 * When Riff is registered as a Whop app, Whop renders it in an iframe and
 * attaches a short-lived ES256 JWT, `x-whop-user-token`, to every same-origin
 * request. We verify that token against Whop's public JWKS — so a forged or
 * replayed token cannot pass — and it gives us Whop's id for the member. We then
 * ask Whop what that member is entitled to.
 *
 * Note the token is only attached to requests that stay on Riff's own origin, so
 * this works for page loads and relative fetches inside the frame and for
 * nothing else. A request arriving without the header is simply not a Whop one,
 * which is the normal case for riffartists.com.
 *
 * Why entitlement is asked for and not stored
 * -------------------------------------------
 * The answer is cached on the User row with a timestamp rather than written once.
 * A membership that is cancelled, refunded, charged back or allowed to lapse
 * stops being valid without anyone telling Riff, so a cached "yes" is only
 * trusted for WHOP_CACHE_TTL_MS and then has to be re-earned.
 *
 * Everything here fails closed: a missing key, an unreachable Whop, a malformed
 * answer or any thrown error all mean "no access", never "allow".
 *
 * With the env vars unset — which is how production runs — every function here
 * short-circuits and Riff behaves exactly as it did before Whop existed.
 */

const JWKS_URL = "https://api.whop.com/.well-known/jwks.json";
const WHOP_ISSUER = "urn:whopcom:exp-proxy";
const API_BASE = "https://api.whop.com/api/v1";

/** Access levels Whop can report. Only the first two mean "let them in". */
export type WhopAccessLevel = "admin" | "customer" | "no_access";
const ENTITLED: ReadonlySet<string> = new Set(["admin", "customer"]);

/** How long Whop's answer is trusted before it must be asked again. */
export const WHOP_CACHE_TTL_MS = Number(process.env.WHOP_CACHE_TTL_MS ?? 15 * 60 * 1000);

export const WHOP_APP_ID = process.env.WHOP_APP_ID ?? "";
/** The product/experience id that means "Pro". Access is checked against this. */
export const WHOP_PRO_RESOURCE_ID = process.env.WHOP_PRO_RESOURCE_ID ?? "";
// Read lazily and never exported — the key must not leave the server.
const apiKey = () => process.env.WHOP_API_KEY ?? "";

/**
 * Is the Whop integration switched on at all?
 *
 * Only the app id and the API key are required. WHOP_PRO_RESOURCE_ID is just the
 * fallback resource for call sites that do not have one of their own — the
 * /experiences/[experienceId] route checks against the experience in its URL, so
 * it works before any Pro product exists, and demanding one here would have kept
 * the whole integration switched off for no reason.
 */
export function isWhopConfigured(): boolean {
  return Boolean(WHOP_APP_ID && apiKey());
}

// createRemoteJWKSet caches the key set and refetches on an unknown `kid`, so
// this is built once rather than per request.
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
function keyStore() {
  if (!jwks) jwks = createRemoteJWKSet(new URL(JWKS_URL));
  return jwks;
}

/** The header Whop attaches to same-origin requests inside its iframe. */
export const WHOP_USER_TOKEN_HEADER = "x-whop-user-token";

/**
 * Verify the iframe token and return Whop's id for the member, or null.
 *
 * Null covers every failure deliberately: no header (an ordinary visitor), a bad
 * signature, the wrong issuer, a token minted for a different app, or an expired
 * one. The caller cannot tell these apart, and should not — all of them mean
 * "this is not a verified Whop member".
 */
export async function verifyWhopUserToken(
  headers: Headers | { get(name: string): string | null },
): Promise<string | null> {
  if (!WHOP_APP_ID) return null;

  const token = headers.get(WHOP_USER_TOKEN_HEADER);
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, keyStore(), {
      issuer: WHOP_ISSUER,
      // Pinning the audience is what stops a token issued for somebody else's
      // Whop app being replayed against Riff.
      audience: WHOP_APP_ID,
    });
    const userId = payload.sub ?? (payload as { userId?: unknown }).userId;
    return typeof userId === "string" && userId.length > 0 ? userId : null;
  } catch {
    return null;
  }
}

/**
 * Ask Whop what a member is entitled to for a given resource.
 * Returns "no_access" for any failure, so an outage denies rather than grants.
 */
export async function checkWhopAccess(
  whopUserId: string,
  resourceId: string = WHOP_PRO_RESOURCE_ID,
): Promise<WhopAccessLevel> {
  const key = apiKey();
  if (!key || !resourceId || !whopUserId) return "no_access";

  try {
    const res = await fetch(
      `${API_BASE}/users/${encodeURIComponent(whopUserId)}/access/${encodeURIComponent(resourceId)}`,
      {
        headers: { Authorization: `Bearer ${key}` },
        // Entitlement must never be served from a cache layer.
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) return "no_access";

    const body: unknown = await res.json();
    const level = (body as { access_level?: unknown })?.access_level;
    const hasAccess = (body as { has_access?: unknown })?.has_access;

    // Trust the explicit level, but never return entitled when Whop also said
    // has_access is false.
    if (hasAccess === false) return "no_access";
    return typeof level === "string" && ENTITLED.has(level)
      ? (level as WhopAccessLevel)
      : "no_access";
  } catch {
    return "no_access";
  }
}

/** Does this access level let the member through? */
export function isEntitled(level: string | null | undefined): boolean {
  return typeof level === "string" && ENTITLED.has(level);
}

/** Has a cached answer gone stale and need asking again? */
export function isStale(checkedAt: Date | null | undefined, now = Date.now()): boolean {
  if (!checkedAt) return true;
  return now - checkedAt.getTime() >= WHOP_CACHE_TTL_MS;
}
