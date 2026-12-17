import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isEmbeddable, isTrustedOrigin, requestSelfOrigins } from "@/lib/embedding";

/**
 * Riff's session cookie is normally SameSite=Lax, and that is most of what stops
 * a hostile page from making a logged-in user POST to our API: the browser
 * simply does not attach the cookie to a cross-site request.
 *
 * Embedding Riff in another site (see RIFF_FRAME_ANCESTORS in next.config.ts)
 * forces that cookie to SameSite=None, because a Lax cookie is not sent inside a
 * cross-site frame at all. That buys a working embed and gives up the CSRF
 * cover, so this takes its place: while embedding is configured, a
 * state-changing API request that arrives with a browser Origin we do not
 * recognise is refused.
 *
 * Requests with NO Origin header pass through. Browsers always send Origin on
 * POST/PUT/PATCH/DELETE, so a cross-site forgery is always caught; the
 * header-less callers are non-browsers — Stripe's webhook, the Expo app's
 * Bearer-token requests, cron — which carry no ambient cookie to abuse.
 *
 * With RIFF_FRAME_ANCESTORS unset, which is how production runs today, this is
 * a no-op and every request is passed straight through.
 */

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function proxy(request: NextRequest) {
  if (!isEmbeddable) return NextResponse.next();
  if (!MUTATING.has(request.method)) return NextResponse.next();

  const origin = request.headers.get("origin");
  if (!origin) return NextResponse.next();

  // Behind the reverse proxy, nextUrl.origin is the internal address, so the
  // public identity has to come from APP_URL / X-Forwarded-* instead.
  const selves = requestSelfOrigins(request.headers, request.nextUrl.origin);
  if (isTrustedOrigin(origin, selves)) return NextResponse.next();

  return NextResponse.json(
    { error: "Cross-origin request refused" },
    { status: 403 },
  );
}

export const config = {
  matcher: "/api/:path*",
};
