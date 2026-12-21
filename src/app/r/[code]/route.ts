import { NextResponse } from "next/server";
import { recordClick } from "@/lib/affiliate";
import { clientIp } from "@/lib/ratelimit";
import { REFERRAL_PARAM } from "@/lib/referral";
import { APP_URL } from "@/lib/stripe";

// GET /r/<code> — an affiliate link. Counts the visit, then forwards to signup
// with ?ref=<code> so the existing capture stores it exactly as a hand-typed
// link would. Always redirects, even for an unknown code: a dead link should
// land on the signup page, not an error.
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const clean = code.trim().slice(0, 64);

  try {
    await recordClick(clean, clientIp(req));
  } catch (err) {
    console.error("[affiliate] click not recorded", err);
  }

  const target = new URL("/signup", APP_URL);
  if (clean) target.searchParams.set(REFERRAL_PARAM, clean);
  return NextResponse.redirect(target, 302);
}
