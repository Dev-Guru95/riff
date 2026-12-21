import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/admin";
import { PageHeader, EmptyState } from "@/components/ui";
import { AffiliatesClient, type AffiliateRow, type CommissionRow } from "./AffiliatesClient";

export const dynamic = "force-dynamic";

export default async function AdminAffiliates() {
  // The admin layout admits reviewers and moderators; money management is
  // admin-only, matching requireAdmin("admin") on every route behind this page.
  const session = await getAdminSession();
  if (!session || session.role !== "admin") redirect("/admin");

  const affiliates = await prisma.affiliate.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true, code: true, status: true, createdAt: true,
      user: { select: { email: true } },
      _count: { select: { clicks: true, referrals: true } },
    },
  });

  const totals = await prisma.commission.groupBy({
    by: ["affiliateId", "status"],
    _sum: { amountCents: true },
  });

  const pending = await prisma.commission.findMany({
    where: { status: { in: ["pending", "approved"] } },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true, amountCents: true, basisCents: true, currency: true, status: true,
      createdAt: true, payoutId: true,
      affiliate: { select: { id: true, code: true, user: { select: { email: true } } } },
    },
  });

  const rows: AffiliateRow[] = affiliates.map((a) => {
    const mine = totals.filter((t) => t.affiliateId === a.id);
    const sum = (s: string) => mine.find((t) => t.status === s)?._sum.amountCents ?? 0;
    return {
      id: a.id,
      code: a.code,
      status: a.status,
      email: a.user.email,
      createdAt: a.createdAt.toISOString(),
      clicks: a._count.clicks,
      referrals: a._count.referrals,
      pendingCents: sum("pending"),
      approvedCents: sum("approved"),
      paidCents: sum("paid"),
    };
  });

  const commissionRows: CommissionRow[] = pending.map((c) => ({
    id: c.id,
    amountCents: c.amountCents,
    basisCents: c.basisCents,
    currency: c.currency,
    status: c.status,
    createdAt: c.createdAt.toISOString(),
    hasPayout: !!c.payoutId,
    affiliateCode: c.affiliate.code,
    affiliateEmail: c.affiliate.user.email,
  }));

  return (
    <main className="max-w-6xl mx-auto px-4 py-8">
      <PageHeader title="Affiliates" subtitle="Performance, commission review and payouts." />
      {rows.length === 0 ? (
        <EmptyState icon="dollar" title="No affiliates yet" hint="Pro members can join from /affiliate." />
      ) : (
        <AffiliatesClient affiliates={rows} commissions={commissionRows} />
      )}
    </main>
  );
}
