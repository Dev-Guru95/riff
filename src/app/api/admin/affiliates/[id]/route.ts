import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, writeAudit } from "@/lib/admin";
import { ok, fail, parseBody, withRoute } from "@/lib/api";

// PATCH /api/admin/affiliates/[id]
//   { action: "suspend" | "activate" }        — stop or restart future earning
//   { action: "create_payout" }               — batch every APPROVED commission
//                                               into one pending payout
//
// Suspension is forward-looking only: commissions already earned are left
// exactly as they are, because they were earned while the affiliate was in
// good standing.
const schema = z.object({
  action: z.enum(["suspend", "activate", "create_payout"]),
  reference: z.string().max(140).optional(),
});

export const PATCH = withRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { session, error } = await requireAdmin("admin");
  if (error) return error;

  const { id } = await params;
  const body = await parseBody(req, schema);
  if (body.error) return body.error;

  const affiliate = await prisma.affiliate.findUnique({
    where: { id },
    select: { id: true, status: true, code: true },
  });
  if (!affiliate) return fail("Affiliate not found", 404);

  if (body.data.action === "suspend" || body.data.action === "activate") {
    const status = body.data.action === "suspend" ? "suspended" : "active";
    await prisma.affiliate.update({ where: { id }, data: { status } });
    await writeAudit(session.id, "affiliate.status", "affiliate", id, { code: affiliate.code, status });
    return ok({ id, status });
  }

  // create_payout — only approved commissions are payable. Pending ones have
  // not been reviewed and reversed ones are not owed.
  const approved = await prisma.commission.findMany({
    where: { affiliateId: id, status: "approved", payoutId: null },
    select: { id: true, amountCents: true, currency: true },
  });
  if (approved.length === 0) return fail("No approved commissions to pay out", 409);

  const amountCents = approved.reduce((n, c) => n + c.amountCents, 0);
  const currency = approved[0].currency;

  const payout = await prisma.$transaction(async (tx) => {
    const created = await tx.payout.create({
      data: { affiliateId: id, amountCents, currency, reference: body.data.reference ?? "" },
      select: { id: true, amountCents: true, currency: true, status: true },
    });
    await tx.commission.updateMany({
      where: { id: { in: approved.map((c) => c.id) } },
      data: { payoutId: created.id },
    });
    return created;
  });

  await writeAudit(session.id, "affiliate.payout_created", "affiliate", id, {
    payoutId: payout.id,
    amountCents,
    commissions: approved.length,
  });
  return ok({ payout, commissions: approved.length }, 201);
});
