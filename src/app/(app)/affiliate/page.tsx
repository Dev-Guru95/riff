import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canEarn, affiliateStats, COMMISSION_RATE_BPS, REFERRAL_DISCOUNT_PERCENT } from "@/lib/affiliate";
import { APP_URL } from "@/lib/stripe";
import { PageHeader } from "@/components/ui";
import { AffiliateClient } from "./AffiliateClient";

export const dynamic = "force-dynamic";

export default async function AffiliatePage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/affiliate");

  const eligible = await canEarn(session.id);
  const affiliate = await prisma.affiliate.findUnique({
    where: { userId: session.id },
    select: { id: true, code: true, status: true },
  });

  // A free member sees the offer, not an error — but cannot join: enrolment is
  // refused server-side in getOrCreateAffiliate, not merely hidden here.
  if (!eligible && !affiliate) {
    return (
      <main className="max-w-2xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold mb-3">The affiliate programme is for Pro members</h1>
        <p className="text-sm text-[var(--muted)] mb-8">
          Pro members earn {COMMISSION_RATE_BPS / 100}% on every subscription they refer, and the
          artist they refer gets {REFERRAL_DISCOUNT_PERCENT}% off.
        </p>
        <Link href="/pricing" className="btn btn-primary">See plans</Link>
      </main>
    );
  }

  const stats = affiliate ? await affiliateStats(affiliate.id) : null;
  const commissions = affiliate
    ? await prisma.commission.findMany({
        where: { affiliateId: affiliate.id },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, amountCents: true, currency: true, status: true, createdAt: true, note: true },
      })
    : [];
  const payouts = affiliate
    ? await prisma.payout.findMany({
        where: { affiliateId: affiliate.id },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: { id: true, amountCents: true, currency: true, status: true, createdAt: true, paidAt: true },
      })
    : [];

  return (
    <main className="max-w-4xl mx-auto px-4 py-8">
      <PageHeader
        title="Affiliate"
        subtitle={`Earn ${COMMISSION_RATE_BPS / 100}% on every subscription you refer. They get ${REFERRAL_DISCOUNT_PERCENT}% off.`}
      />
      <AffiliateClient
        joined={!!affiliate}
        status={affiliate?.status ?? null}
        link={affiliate ? `${APP_URL}/r/${affiliate.code}` : null}
        eligible={eligible}
        stats={stats}
        commissions={commissions.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() }))}
        payouts={payouts.map((p) => ({
          ...p,
          createdAt: p.createdAt.toISOString(),
          paidAt: p.paidAt?.toISOString() ?? null,
        }))}
      />
    </main>
  );
}
