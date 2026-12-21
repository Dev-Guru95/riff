import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin";
import { ok, withRoute } from "@/lib/api";

// GET /api/admin/affiliates — every affiliate with their performance.
export const GET = withRoute(async () => {
  const { error } = await requireAdmin("admin");
  if (error) return error;

  const affiliates = await prisma.affiliate.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      code: true,
      status: true,
      createdAt: true,
      user: { select: { id: true, email: true } },
      _count: { select: { clicks: true, referrals: true } },
    },
  });

  const totals = await prisma.commission.groupBy({
    by: ["affiliateId", "status"],
    _sum: { amountCents: true },
  });

  return ok({
    affiliates: affiliates.map((a) => {
      const mine = totals.filter((t) => t.affiliateId === a.id);
      const sum = (s: string) => mine.find((t) => t.status === s)?._sum.amountCents ?? 0;
      return {
        id: a.id,
        code: a.code,
        status: a.status,
        createdAt: a.createdAt.toISOString(),
        email: a.user.email,
        userId: a.user.id,
        clicks: a._count.clicks,
        referrals: a._count.referrals,
        pendingCents: sum("pending"),
        approvedCents: sum("approved"),
        paidCents: sum("paid"),
      };
    }),
  });
});
