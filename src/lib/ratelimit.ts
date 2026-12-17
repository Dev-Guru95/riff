// In-memory sliding-window rate limiter. Suitable for a single-node deployment
// (which matches the SQLite setup). For multi-node, back this with Redis — the
// interface stays the same. Mitigates audit C3 (brute force + AI cost abuse).

type Bucket = { count: number; resetAt: number };
const store = new Map<string, Bucket>();

// Opportunistic cleanup so the map can't grow unbounded.
let lastSweep = 0;
function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [k, b] of store) if (b.resetAt <= now) store.delete(k);
}

export type RateLimitResult = { ok: boolean; remaining: number; retryAfterSec: number };

/** Returns ok=false when the key has exceeded `limit` requests in `windowMs`. */
export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  sweep(now);
  const b = store.get(key);
  if (!b || b.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1, retryAfterSec: 0 };
  }
  if (b.count >= limit) {
    return { ok: false, remaining: 0, retryAfterSec: Math.ceil((b.resetAt - now) / 1000) };
  }
  b.count++;
  return { ok: true, remaining: limit - b.count, retryAfterSec: 0 };
}

/**
 * The client's IP, taken only from a value a trusted proxy wrote.
 *
 * This used to return the FIRST `X-Forwarded-For` entry. That entry is whatever
 * the client sent: nginx and Cloudflare only *append* to the header, they do not
 * replace it. The 3 December 2026 load test confirmed the consequence — sending
 * a random `X-Forwarded-For` on each request walked straight past the 10
 * logins-per-IP-per-minute limit: 450 logins, none blocked. The same key guards
 * signup, forgot-password, password reset and account deletion, so the limiter
 * was effectively off for all of them.
 *
 * Configuration (set these to match what actually sits in front of riff):
 *
 * - `CLIENT_IP_HEADER` — a single-value header a trusted proxy sets and
 *   overwrites, which is the safest option when one exists. Behind Cloudflare
 *   that is `cf-connecting-ip`; with nginx's `real_ip_header` configured from
 *   Cloudflare's published ranges it is `x-real-ip`. Unset, the X-Forwarded-For
 *   chain is used instead.
 * - `TRUSTED_PROXY_HOPS` — how many proxies sit between riff and the client
 *   (default 1: nginx only). Each appends one entry, so the client's address is
 *   that many entries from the END of the chain. nginx behind Cloudflare is 2.
 *
 * Note that a header named in `CLIENT_IP_HEADER` must be one the proxy always
 * sets. If riff can be reached without going through that proxy, a client can
 * send the header itself — which is the bug this replaces, in a new costume.
 */
export function clientIp(req: Request): string {
  const h = req.headers;

  const named = (process.env.CLIENT_IP_HEADER ?? "").toLowerCase().trim();
  if (named && named !== "x-forwarded-for") {
    const ip = normalizeIp(h.get(named));
    if (ip) return ip;
  }

  const chain = (h.get("x-forwarded-for") ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (chain.length > 0) {
    // Count back from the end: the last entry was appended by the nearest
    // proxy and is the only one riff did not take on the client's word.
    // Clamped at 0, so a shorter-than-expected chain reads the oldest entry
    // that is still proxy-written rather than one the client supplied.
    const ip = normalizeIp(chain[Math.max(0, chain.length - trustedProxyHops())]);
    if (ip) return ip;
  }

  // Set by nginx itself, so it is not client-controlled where it is configured.
  return normalizeIp(h.get("x-real-ip")) ?? "unknown";
}

/** How many proxies append to X-Forwarded-For before riff sees it. */
function trustedProxyHops(): number {
  const n = Number.parseInt(process.env.TRUSTED_PROXY_HOPS ?? "", 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/**
 * Tidy one address into a stable bucket key: no port, no IPv6 brackets, no
 * IPv4-mapped prefix, lowercased. Without this the same client can occupy
 * several buckets ("1.2.3.4:5678", "[::ffff:1.2.3.4]" and "1.2.3.4" are one
 * address), which is a bypass in its own right.
 */
function normalizeIp(raw: string | null | undefined): string | null {
  let v = (raw ?? "").trim().toLowerCase();
  if (!v) return null;
  // "[::1]:443" or "[::1]"
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(v);
  if (bracketed) v = bracketed[1];
  // "1.2.3.4:5678" — only strip a port when what is left is not itself IPv6.
  else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(v)) v = v.slice(0, v.lastIndexOf(":"));
  if (v.startsWith("::ffff:")) v = v.slice(7);
  // Obvious junk, including anything long enough to be a memory-growth attempt
  // against the limiter's key map.
  if (v.length > 45 || !/^[0-9a-f.:]+$/.test(v)) return null;
  return v;
}

// Common presets.
export const LIMITS = {
  auth: { limit: 10, windowMs: 60_000 }, // 10 login/signup attempts per IP/min
  ai: { limit: 20, windowMs: 60_000 }, // 20 AI calls per user/min
  write: { limit: 60, windowMs: 60_000 }, // general mutations
} as const;
