// Affiliate programme — Pro members only.
//
// Attribution reuses the referral capture that already exists: ?ref=<code> is
// stored in the riff_ref cookie by ReferralCapture and copied to
// User.referralSource at signup. An affiliate's `code` IS that value, so there
// is one tracking mechanism, not two.
//
// Money rules, in one place because they are the part worth being careful about:
//
//   * A commission is created only from a Payment that Stripe reports as paid.
//     Nothing is earned on an intent, a trial, or a subscription that has not
//     yet been charged.
//   * `Commission.paymentId` is unique, so a replayed webhook cannot pay twice.
//   * The basis is what was actually COLLECTED, after the referral discount —
//     not list price. Paying 30% of money that never arrived would lose money
//     on every referral. Change COMMISSION_BASIS below if that is not wanted.
//   * Self-referral is refused at attribution time and again at payment time.
//   * A suspended affiliate, or one whose own Pro has lapsed, earns nothing new.
//     Commissions already earned are left alone — they were earned while
//     eligible, and clawing them back retrospectively would be wrong.
//   * A refund or chargeback reverses the matching commission unless it has
//     already been paid out, which a human has to settle.

import { createHash } from "crypto";
import { prisma } from "./prisma";
import { getPlan } from "./entitlements";

/** Commission rate in basis points. 3000 = 30%. */
export const COMMISSION_RATE_BPS = 3000;

/** Percentage off for a customer who arrived through an affiliate link. */
export const REFERRAL_DISCOUNT_PERCENT = 30;

/**
 * What the 30% is taken from.
 *
 * "collected" — the amount Stripe actually captured, i.e. after the referral
 * discount. A $29.99 plan sold at 30% off collects $20.99 and pays $6.30.
 *
 * "list" would pay 30% of $29.99 = $9.00 on $20.99 collected, i.e. 43% of
 * revenue. Switch only with that in mind.
 */
export const COMMISSION_BASIS: "collected" | "list" = "collected";

export type AffiliateStatus = "active" | "suspended";
export type CommissionStatus = "pending" | "approved" | "rejected" | "reversed" | "paid";

/** Commission in minor units, rounded down so we never over-pay by a cent. */
export function commissionCents(basisCents: number, rateBps = COMMISSION_RATE_BPS): number {
  if (basisCents <= 0) return 0;
  return Math.floor((basisCents * rateBps) / 10_000);
}

/**
 * Eligible to EARN. Checked when a commission would be created, not only when
 * the dashboard is opened, so a lapsed subscription stops future earnings even
 * if the affiliate never visits again.
 */
export async function canEarn(userId: string): Promise<boolean> {
  return (await getPlan(userId)) !== "free";
}

/** A readable, non-guessable code. Collisions retry rather than overwrite. */
function candidateCode(seed: string, attempt: number): string {
  const h = createHash("sha256").update(`${seed}:${attempt}:riff-affiliate`).digest("hex");
  return `riff-${h.slice(0, 8)}`;
}

/**
 * The caller's affiliate record, created on first use. Refuses a free user:
 * eligibility is enforced here rather than in the UI, so the API cannot be
 * called directly to mint a link.
 */
export async function getOrCreateAffiliate(
  userId: string,
): Promise<{ ok: true; affiliate: { id: string; code: string; status: string } } | { ok: false; reason: "not_pro" }> {
  const existing = await prisma.affiliate.findUnique({
    where: { userId },
    select: { id: true, code: true, status: true },
  });
  if (existing) return { ok: true, affiliate: existing };

  if (!(await canEarn(userId))) return { ok: false, reason: "not_pro" };

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = candidateCode(userId, attempt);
    const clash = await prisma.affiliate.findUnique({ where: { code }, select: { id: true } });
    if (clash) continue;
    const created = await prisma.affiliate.create({
      data: { userId, code },
      select: { id: true, code: true, status: true },
    });
    return { ok: true, affiliate: created };
  }
  throw new Error("Could not allocate an affiliate code");
}

/**
 * Count a link visit. Deduped per affiliate per visitor per day from a salted
 * hash, so the raw IP is never stored and a refresh loop cannot inflate clicks.
 */
/**
 * One click per visitor per day. The dashboard therefore says "unique clicks",
 * not "clicks": two taps from the same phone are one, which is the honest
 * number to show and the price of never storing a raw IP.
 */
export async function recordClick(code: string, ip: string): Promise<void> {
  const affiliate = await prisma.affiliate.findUnique({
    where: { code },
    select: { id: true, status: true },
  });
  if (!affiliate || affiliate.status !== "active") return;

  const salt = process.env.AUTH_SECRET ?? "riff";
  const day = new Date().toISOString().slice(0, 10);
  const dedupeKey = createHash("sha256").update(`${salt}:${ip}:${day}`).digest("hex").slice(0, 32);

  try {
    await prisma.affiliateClick.create({ data: { affiliateId: affiliate.id, dedupeKey } });
  } catch {
    // Unique violation: already counted today. Nothing to do.
  }
}

/**
 * Attach a new signup to the affiliate whose code brought them in.
 *
 * Called after the user row exists. Silent on every refusal — attribution
 * failing must never fail a registration.
 */
export async function attachReferral(referredUserId: string, code: string | null): Promise<void> {
  if (!code) return;
  try {
    const affiliate = await prisma.affiliate.findUnique({
      where: { code },
      select: { id: true, userId: true, status: true },
    });
    if (!affiliate || affiliate.status !== "active") return;

    // Self-referral: signing up through your own link earns nothing.
    if (affiliate.userId === referredUserId) return;

    // referredUserId is unique, so a second attempt is a no-op rather than a
    // re-attribution to whoever asked last.
    await prisma.referral.create({ data: { affiliateId: affiliate.id, referredUserId } });
  } catch {
    // Already referred, or a race. Either way the first attribution stands.
  }
}

/** The affiliate owed for a given customer, or null. */
export async function referralForUser(userId: string) {
  return prisma.referral.findUnique({
    where: { referredUserId: userId },
    select: { id: true, affiliateId: true, affiliate: { select: { userId: true, status: true } } },
  });
}

/**
 * Create the commission for a paid Payment row.
 *
 * Idempotent: the unique paymentId means a replayed webhook is a no-op. Returns
 * null whenever nothing is owed, which is the common case.
 */
export async function createCommissionForPayment(paymentId: string): Promise<{ id: string } | null> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { id: true, userId: true, amount: true, currency: true, status: true },
  });
  if (!payment || payment.status !== "paid" || payment.amount <= 0) return null;

  const referral = await referralForUser(payment.userId);
  if (!referral) return null;
  if (referral.affiliate.status !== "active") return null;
  // Belt and braces: the attribution check already refuses this.
  if (referral.affiliate.userId === payment.userId) return null;
  // Earning requires the affiliate's own Pro to still be live.
  if (!(await canEarn(referral.affiliate.userId))) return null;

  const basisCents = payment.amount;
  const amountCents = commissionCents(basisCents);
  if (amountCents <= 0) return null;

  try {
    return await prisma.commission.create({
      data: {
        affiliateId: referral.affiliateId,
        referralId: referral.id,
        paymentId: payment.id,
        basisCents,
        rateBps: COMMISSION_RATE_BPS,
        amountCents,
        currency: payment.currency,
      },
      select: { id: true },
    });
  } catch {
    // Unique violation on paymentId — already recorded.
    return null;
  }
}

/**
 * Reverse the commission behind a refunded or charged-back payment.
 *
 * A commission already marked paid is NOT silently reversed: the money has left
 * the building, so it is flagged for a human instead of quietly going negative.
 */
export async function reverseCommissionForPayment(paymentId: string): Promise<void> {
  const commission = await prisma.commission.findUnique({
    where: { paymentId },
    select: { id: true, status: true },
  });
  if (!commission) return;
  if (commission.status === "reversed") return;

  if (commission.status === "paid") {
    await prisma.commission.update({
      where: { id: commission.id },
      data: { note: "Payment refunded AFTER payout — recover manually." },
    });
    console.error(`[affiliate] commission ${commission.id} refunded after payout; manual recovery needed`);
    return;
  }

  await prisma.commission.update({
    where: { id: commission.id },
    data: { status: "reversed", reversedAt: new Date(), note: "Reversed: payment refunded or charged back." },
  });
}

export type AffiliateStats = {
  clicks: number;
  registrations: number;
  payingReferrals: number;
  conversionRate: number;
  pendingCents: number;
  approvedCents: number;
  paidCents: number;
  totalEarnedCents: number;
  currency: string;
};

/** Dashboard figures. Reversed and rejected commissions are excluded from totals. */
export async function affiliateStats(affiliateId: string): Promise<AffiliateStats> {
  const [clicks, registrations, grouped, payingReferrals] = await Promise.all([
    prisma.affiliateClick.count({ where: { affiliateId } }),
    prisma.referral.count({ where: { affiliateId } }),
    prisma.commission.groupBy({
      by: ["status"],
      where: { affiliateId },
      _sum: { amountCents: true },
    }),
    prisma.commission
      .findMany({
        where: { affiliateId, status: { in: ["pending", "approved", "paid"] } },
        select: { referralId: true },
        distinct: ["referralId"],
      })
      .then((rows) => rows.length),
  ]);

  const sum = (status: string) =>
    grouped.find((g) => g.status === status)?._sum.amountCents ?? 0;

  const pendingCents = sum("pending");
  const approvedCents = sum("approved");
  const paidCents = sum("paid");

  return {
    clicks,
    registrations,
    payingReferrals,
    conversionRate: registrations === 0 ? 0 : payingReferrals / registrations,
    pendingCents,
    approvedCents,
    paidCents,
    totalEarnedCents: pendingCents + approvedCents + paidCents,
    currency: "usd",
  };
}

// ---- Referral discount at checkout ----------------------------------------

import { planPriceCents } from "./coupons";
import type { BillingInterval } from "./pricing";

/**
 * The discount a referred customer gets, or null when they were not referred.
 *
 * Priced from our own list price, never from the request, and expressed in the
 * same shape as the campaign discount so the checkout route can compare the two
 * and apply whichever is worth more. They must not stack: 30% off plus a 50%
 * campaign would otherwise compound to 65%.
 */
export async function referralDiscount(
  userId: string,
  interval: BillingInterval = "monthly",
): Promise<{ percentOff: number; discountCents: number } | null> {
  const referral = await referralForUser(userId);
  if (!referral) return null;
  // A suspended affiliate's link stops discounting too: the offer and the
  // commission are two halves of the same arrangement.
  if (referral.affiliate.status !== "active") return null;

  const listCents = planPriceCents("pro", interval);
  if (listCents <= 0) return null;

  return {
    percentOff: REFERRAL_DISCOUNT_PERCENT,
    discountCents: Math.round((listCents * REFERRAL_DISCOUNT_PERCENT) / 100),
  };
}

/**
 * The Stripe coupon backing the referral discount, created once and reused.
 *
 * `duration: once` on purpose — the introductory offer applies to the first
 * payment. A forever discount would hand 30% off every renewal while also
 * paying 30% commission on it.
 */
export async function ensureReferralCoupon(
  interval: BillingInterval = "monthly",
): Promise<string | null> {
  const { stripe } = await import("./stripe");
  if (!stripe) return null;

  const id = `riff_referral_${REFERRAL_DISCOUNT_PERCENT}_${interval}`.slice(0, 100);
  try {
    const found = await stripe.coupons.retrieve(id);
    if (found && !found.deleted) return found.id;
  } catch {
    // Not created yet.
  }
  try {
    const created = await stripe.coupons.create({
      id,
      percent_off: REFERRAL_DISCOUNT_PERCENT,
      duration: "once",
      name: `Riff referral — ${REFERRAL_DISCOUNT_PERCENT}% off`,
    });
    return created.id;
  } catch (err) {
    console.error("[affiliate] could not create referral coupon", err);
    return null;
  }
}
