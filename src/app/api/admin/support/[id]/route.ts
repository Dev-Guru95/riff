import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, writeAudit } from "@/lib/admin";
import { parseBody, ok, fail, withRoute } from "@/lib/api";
import { STAFF_NOTES_MAX, STATUS_VALUES, isStatus } from "@/lib/support";

// PATCH /api/admin/support/[id] — move a ticket through the queue, and keep
// working notes against it. This is the only write staff make to a ticket; the
// artist's own fields are never editable, so the record of what they asked for
// stays exactly as they wrote it.
const schema = z
  .object({
    status: z.string().trim().optional(),
    staffNotes: z.string().max(STAFF_NOTES_MAX).optional(),
  })
  .refine((v) => v.status !== undefined || v.staffNotes !== undefined, {
    message: "Nothing to update",
  });

export const PATCH = withRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  // "reviewer" is the floor: the whole staff can answer support, the same way
  // they can work the submission queue. Nothing here is admin-only.
  const { session, error } = await requireAdmin("reviewer");
  if (error) return error;

  const { id } = await params;
  const body = await parseBody(req, schema);
  if (body.error) return body.error;

  const { status, staffNotes } = body.data;
  if (status !== undefined && !isStatus(status)) {
    return fail(`Status must be one of: ${STATUS_VALUES.join(", ")}`, 422);
  }

  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    select: { id: true, status: true, reference: true, firstRespondedAt: true },
  });
  if (!ticket) return fail("Ticket not found", 404);

  // resolvedAt is derived from the status rather than sent by the client, so
  // "resolved" and "has a resolved date" can never disagree. Re-opening a
  // resolved ticket clears it again.
  const data: {
    status?: string;
    staffNotes?: string;
    resolvedAt?: Date | null;
    firstRespondedAt?: Date;
  } = {};

  // First staff touch of any kind stops the 12-hour response clock. Set once
  // and never moved, so a later edit cannot make a late ticket look punctual.
  if (!ticket.firstRespondedAt) data.firstRespondedAt = new Date();
  if (status !== undefined) {
    data.status = status;
    if (status === "resolved") data.resolvedAt = new Date();
    else if (ticket.status === "resolved") data.resolvedAt = null;
  }
  if (staffNotes !== undefined) data.staffNotes = staffNotes;

  const updated = await prisma.supportTicket.update({
    where: { id },
    data,
    select: {
      id: true,
      status: true,
      staffNotes: true,
      resolvedAt: true,
      updatedAt: true,
      firstRespondedAt: true,
    },
  });

  // Who moved which ticket, on the same append-only trail as every other
  // privileged action. Only log a status change — a notes keystroke is not an
  // event worth a row.
  if (status !== undefined && status !== ticket.status) {
    await writeAudit(session.id, `support.${status}`, "support_ticket", id, {
      reference: ticket.reference,
      from: ticket.status,
    });
  }

  return ok(updated);
});
