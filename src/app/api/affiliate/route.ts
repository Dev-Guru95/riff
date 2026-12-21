import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { ok, fail, parseBody, withRoute } from "@/lib/api";
import {
  getOrCreateAffiliate,
  affiliateStats,
  canEarn,
  COMMISSION_RATE_BPS,
  REFERRAL_DISCOUNT_PERCENT,
} from "@/lib/affiliate";
import { APP_URL } from "@/lib/stripe";

// GET  /api/affiliate — the caller's programme state. Free users get
//                       { eligible: false } rather than a 403, so the page can
//                       explain the offer instead of erroring.
// POST /api/affiliate — join. Pro only, enforced server-side in
//                       getOrCreateAffiliate, not by hiding the button.

export const GET = withRoute(async () => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);

  const eligible = await canEarn(session.id);
  const affiliate = await prisma.affiliate.findUnique({
    where: { userId: session.id },
    select: { id: true, code: true, status: true, createdAt: true },
  });

  if (!affiliate) {
    return ok({
      eligible,
      joined: false,
      commissionPercent: COMMISSION_RATE_BPS / 100,
      referralDiscountPercent: REFERRAL_DISCOUNT_PERCENT,
    });
  }

  const [stats, commissions, payouts] = await Promise.all([
    affiliateStats(affiliate.id),
    prisma.commission.findMany({
      where: { affiliateId: affiliate.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        amountCents: true,
        basisCents: true,
        currency: true,
        status: true,
        createdAt: true,
        note: true,
      },
    }),
    prisma.payout.findMany({
      where: { affiliateId: affiliate.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, amountCents: true, currency: true, status: true, createdAt: true, paidAt: true, reference: true },
    }),
  ]);

  return ok({
    eligible,
    joined: true,
    status: affiliate.status,
    code: affiliate.code,
    // /r/<code> records the click and forwards to signup with ?ref= attached.
    link: `${APP_URL}/r/${affiliate.code}`,
    commissionPercent: COMMISSION_RATE_BPS / 100,
    referralDiscountPercent: REFERRAL_DISCOUNT_PERCENT,
    stats,
    commissions: commissions.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
    payouts: payouts.map((p) => ({
      ...p,
      createdAt: p.createdAt.toISOString(),
      paidAt: p.paidAt?.toISOString() ?? null,
    })),
  });
});

export const POST = withRoute(async (req: Request) => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);

  const body = await parseBody(req, z.object({}).passthrough());
  if (body.error) return body.error;

  const result = await getOrCreateAffiliate(session.id);
  if (!result.ok) {
    return fail("The affiliate programme is for Riff Pro members.", 403, { reason: result.reason });
  }
  return ok({ joined: true, code: result.affiliate.code, link: `${APP_URL}/r/${result.affiliate.code}` }, 201);
});
