/**
 * Whether Riff may run inside someone else's page — a Whop hub, for example —
 * and which origins are allowed to do the framing.
 *
 * One environment variable drives three separate things, because they are only
 * safe together and only useful together:
 *
 *   next.config.ts   CSP `frame-ancestors`, and whether X-Frame-Options is sent
 *   src/lib/auth.ts  the session cookie's SameSite attribute
 *   src/proxy.ts     the Origin allow-list that stands in for SameSite=Lax
 *
 * Unset or empty means "no site may frame Riff", which is how production runs
 * today. Turning it on is a deliberate, named-origin decision.
 */
export const FRAME_ANCESTORS: string[] = (process.env.RIFF_FRAME_ANCESTORS ?? "")
  .trim()
  .split(/\s+/)
  .filter(Boolean);

/** True once at least one origin is allowed to embed Riff. */
export const isEmbeddable = FRAME_ANCESTORS.length > 0;

/**
 * Does `origin` (an `https://host[:port]` string, as the Origin header carries)
 * match one of the configured frame ancestors?
 *
 * A leading `*.` label works the way CSP's host wildcard does: `https://*.whop.com`
 * matches `https://app.whop.com` and `https://a.b.whop.com`, but NOT the bare
 * `https://whop.com` — list that separately if you want it, as the Whop example
 * in next.config.ts does.
 */
export function isAllowedEmbedOrigin(
  origin: string | null | undefined,
  ancestors: string[] = FRAME_ANCESTORS,
): boolean {
  if (!origin) return false;

  let candidate: URL;
  try {
    candidate = new URL(origin);
  } catch {
    return false;
  }

  return ancestors.some((entry) => {
    const wildcard = entry.includes("://*.");
    let pattern: URL;
    try {
      pattern = new URL(wildcard ? entry.replace("://*.", "://") : entry);
    } catch {
      return false;
    }

    if (candidate.protocol !== pattern.protocol) return false;
    if (candidate.port !== pattern.port) return false;

    return wildcard
      ? candidate.hostname.endsWith(`.${pattern.hostname}`)
      : candidate.hostname === pattern.hostname;
  });
}

/** Normalise an origin-ish string to `scheme://host[:port]`, or null if unparseable. */
function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Every origin that counts as "this site itself" for a given request.
 *
 * Riff runs behind a reverse proxy, so `request.nextUrl.origin` is the internal
 * address the proxy forwards to (localhost:4003), not the address the browser
 * used. Comparing a browser's `Origin: https://riffartists.com` against that
 * internal value never matches — which is exactly the bug that refused every
 * logged-in action on the live site the first time this shipped.
 *
 * So the public identity is taken from, in order: APP_URL, the proxy's
 * X-Forwarded-* headers, the Host header, and only then the internal origin.
 */
export function requestSelfOrigins(
  headers: { get(name: string): string | null },
  fallbackOrigin?: string | null,
): string[] {
  const out = new Set<string>();

  // The configured public address. The authoritative answer when it is set.
  const appUrl = normalizeOrigin(process.env.APP_URL);
  if (appUrl) out.add(appUrl);

  // A comma-joined list can arrive when several proxies are chained; the first
  // entry is the original client-facing value.
  const first = (v: string | null) => v?.split(",")[0]?.trim() || null;
  const proto = first(headers.get("x-forwarded-proto")) ?? "https";

  const fwdHost = first(headers.get("x-forwarded-host"));
  if (fwdHost) {
    const o = normalizeOrigin(`${proto}://${fwdHost}`);
    if (o) out.add(o);
  }

  const host = first(headers.get("host"));
  if (host) {
    const o = normalizeOrigin(`${proto}://${host}`);
    if (o) out.add(o);
  }

  const fallback = normalizeOrigin(fallbackOrigin);
  if (fallback) out.add(fallback);

  return [...out];
}

/** Is this request's Origin either the site itself or a permitted embedder? */
export function isTrustedOrigin(
  origin: string | null | undefined,
  selfOrigins: string[],
  ancestors: string[] = FRAME_ANCESTORS,
): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (selfOrigins.includes(normalized)) return true;
  return isAllowedEmbedOrigin(normalized, ancestors);
}
