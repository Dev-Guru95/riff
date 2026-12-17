import type { NextConfig } from "next";

// Security headers (audit: missing CSP/headers). CSP allows self + the DeepSeek
// API; 'unsafe-inline' for styles is needed by the inline <style> blocks used in
// some components — tighten with nonces later.
// Next.js/React dev mode (HMR, error overlay, callstack reconstruction) requires
// eval(), so 'unsafe-eval' is added in development ONLY — production stays strict.
const isDev = process.env.NODE_ENV !== "production";

// Origins allowed to embed Riff in an iframe, space-separated. For example, to
// run inside a Whop hub:
//
//   RIFF_FRAME_ANCESTORS="https://whop.com https://*.whop.com"
//
// Unset or empty — the default, and what production runs today — means no site
// may frame Riff at all. Framing is what makes clickjacking possible, so it is
// granted to named origins or to nobody; there is deliberately no wildcard.
//
// Setting this ALSO switches the session cookie to SameSite=None (see
// src/lib/embedding.ts and src/lib/auth.ts). That is not optional: a Lax cookie
// is not sent inside a cross-site frame, so without it the embed would show a
// login page that could never be got past. Because SameSite=None gives up the
// CSRF protection Lax was providing, src/proxy.ts starts enforcing an Origin
// allow-list on state-changing API requests at the same time.
const frameAncestors = (process.env.RIFF_FRAME_ANCESTORS ?? "").trim();
const allowsFraming = frameAncestors.length > 0;

const securityHeaders = [
  // X-Frame-Options takes no allow-list — it is all-or-nothing — so it is only
  // sent while framing is denied outright. Once specific origins are allowed,
  // CSP frame-ancestors below does the same job but can name them.
  ...(allowsFraming ? [] : [{ key: "X-Frame-Options", value: "DENY" }]),
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "img-src 'self' data: blob: https:",
      `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      `connect-src 'self' https://api.deepseek.com${isDev ? " ws: http://localhost:*" : ""}`,
      `frame-ancestors ${allowsFraming ? frameAncestors : "'none'"}`,
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  // Document parsers use dynamic requires / native-ish entry points — keep them
  // out of the bundle so they load from node_modules at runtime (Node routes only).
  // `bcrypt` is a native addon (a .node binary), so it has to be required from
  // node_modules at runtime rather than bundled.
  serverExternalPackages: ["pdf-parse", "mammoth", "bcrypt"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
