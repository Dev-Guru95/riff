import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, writeAudit } from "@/lib/admin";
import { ok, fail, parseBody, withRoute } from "@/lib/api";

// PATCH /api/admin/commissions/[id] — { action: "approve" | "reject" | "mark_paid" }
//
// The state machine is deliberately narrow:
//   pending  -> approved | rejected
//   approved -> paid (only once it belongs to a payout)
// Anything else is refused, so a reversed commission cannot be resurrected and
// paid, and a pending one cannot skip review.
const schema = z.object({
  action: z.enum(["approve", "reject", "mark_paid"]),
  note: z.string().max(280).optional(),
});

export const PATCH = withRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { session, error } = await requireAdmin("admin");
  if (error) return error;

  const { id } = await params;
  const body = await parseBody(req, schema);
  if (body.error) return body.error;

  const commission = await prisma.commission.findUnique({
    where: { id },
    select: { id: true, status: true, payoutId: true, amountCents: true, affiliateId: true },
  });
  if (!commission) return fail("Commission not found", 404);

  const { action, note } = body.data;

  if (action === "approve" || action === "reject") {
    if (commission.status !== "pending") {
      return fail(`Only a pending commission can be ${action}d (this one is ${commission.status}).`, 409);
    }
    const status = action === "approve" ? "approved" : "rejected";
    await prisma.commission.update({
      where: { id },
      data: {
        status,
        note: note ?? "",
        ...(action === "approve" ? { approvedAt: new Date() } : { rejectedAt: new Date() }),
      },
    });
    await writeAudit(session.id, `commission.${status}`, "commission", id, { amountCents: commission.amountCents });
    return ok({ id, status });
  }

  // mark_paid
  if (commission.status !== "approved") {
    return fail(`Only an approved commission can be marked paid (this one is ${commission.status}).`, 409);
  }
  if (!commission.payoutId) {
    return fail("Add this commission to a payout before marking it paid.", 409);
  }
  await prisma.$transaction([
    prisma.commission.update({ where: { id }, data: { status: "paid", note: note ?? "" } }),
    prisma.payout.update({ where: { id: commission.payoutId }, data: { status: "paid", paidAt: new Date() } }),
  ]);
  await writeAudit(session.id, "commission.paid", "commission", id, { amountCents: commission.amountCents });
  return ok({ id, status: "paid" });
});
