import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseBody, ok, fail, tooMany, withRoute } from "@/lib/api";
import { rateLimit, clientIp } from "@/lib/ratelimit";
import { getSession } from "@/lib/auth";
import { isNativeClient } from "@/lib/auth";
import { sendMail, isMailConfigured } from "@/lib/mailer";
import {
  CATEGORY_VALUES,
  MESSAGE_MAX,
  MESSAGE_MIN,
  SUBJECT_MAX,
  SUBJECT_MIN,
  isCategory,
  makeReference,
  supportRecipients,
  supportTicketEmail,
} from "@/lib/support";
import { notifyAdminsOfTicket } from "@/lib/admin-notify";

// /api/support — the artist side of the support feature. Serves both surfaces:
// the web form at /support (session cookie) and the mobile Support screen
// (`Authorization: Bearer`), because getSession() accepts either.
//
// Authenticated on purpose. Every field we can read from the account is read
// from the account rather than asked for, so the form is three inputs, and a
// ticket always resolves to a real user we can answer.

const schema = z.object({
  category: z.string().trim().min(1),
  subject: z.string().trim().min(SUBJECT_MIN).max(SUBJECT_MAX),
  message: z.string().trim().min(MESSAGE_MIN).max(MESSAGE_MAX),
});

// 5 tickets per user per hour. A real person raising a genuine burst of issues
// stays well under it; a stuck retry loop or a double-tapped button does not
// fill the team's inbox. Keyed by user first so one office NAT cannot lock
// everyone out, with the IP as the fallback key.
const SUPPORT_LIMIT = { limit: 5, windowMs: 60 * 60_000 };

/**
 * Create the row, retrying once if the random reference happens to collide.
 * The unique index is what actually guarantees uniqueness — makeReference()
 * only makes a collision unlikely.
 */
async function createTicket(data: Omit<Prisma.SupportTicketUncheckedCreateInput, "reference">) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.supportTicket.create({
        data: { ...data, reference: makeReference() },
      });
    } catch (err) {
      const isDuplicateReference =
        err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
      if (!isDuplicateReference || attempt === 2) throw err;
    }
  }
  // Unreachable: the loop either returns or throws.
  throw new Error("Could not allocate a support reference");
}

export const POST = withRoute(async (req: Request) => {
  const session = await getSession();
  if (!session) return fail("Please sign in to contact support.", 401);

  const body = await parseBody(req, schema);
  if (body.error) return body.error;

  const { category, subject, message } = body.data;
  if (!isCategory(category)) {
    return fail(`Category must be one of: ${CATEGORY_VALUES.join(", ")}`, 422);
  }

  // Checked after validation so a user who trips the validator a few times does
  // not burn their own quota — what the limit protects is the row and the email.
  const rl = rateLimit(`support:${session.id}:${clientIp(req)}`, SUPPORT_LIMIT.limit, SUPPORT_LIMIT.windowMs);
  if (!rl.ok) {
    return tooMany(rl.retryAfterSec);
  }

  // Name and plan come from the account, never from the client: the artist is
  // already signed in, so asking them to retype either would only let the two
  // disagree. Explicit select — this must never widen into passwordHash.
  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: {
      email: true,
      createdAt: true,
      profile: { select: { stageName: true } },
      subscription: { select: { plan: true, status: true } },
    },
  });
  if (!user) return fail("Please sign in to contact support.", 401);

  // Triage context the team would otherwise have to ask for. Not user input:
  // every value is either server-known or a header we only record.
  const meta = {
    platform: isNativeClient(req) ? "mobile app" : "web",
    plan: user.subscription?.plan ?? "free",
    planStatus: user.subscription?.status ?? "none",
    memberSince: user.createdAt.toISOString().slice(0, 10),
    userAgent: (req.headers.get("user-agent") ?? "").slice(0, 200),
  };

  const ticket = await createTicket({
    userId: session.id,
    name: user.profile?.stageName ?? "",
    email: user.email,
    category,
    subject,
    message,
    meta: JSON.stringify(meta),
  });

  // Best effort, and deliberately after the row exists. Riff only has SMTP in
  // production, so on staging this is a no-op and the ticket is still worked
  // from /admin/support. A send failure is logged, never shown to the artist —
  // their request did go through.
  if (isMailConfigured()) {
    const mail = supportTicketEmail({
      reference: ticket.reference,
      name: ticket.name,
      email: ticket.email,
      userId: ticket.userId,
      category: ticket.category,
      subject: ticket.subject,
      message: ticket.message,
      createdAt: ticket.createdAt,
      meta,
    });
    const sent = await sendMail(supportRecipients().join(", "), mail.subject, mail.text, mail.html, {
      replyTo: ticket.email,
    });
    if (!sent.ok) {
      console.error(`[support] ${ticket.reference} stored but not emailed: ${sent.reason}`);
    }
  }

  // In-app bell for staff, alongside the email above. Separate channel so a
  // missing SMTP config still leaves a visible trace in the admin UI.
  await notifyAdminsOfTicket({
    id: ticket.id,
    reference: ticket.reference,
    subject: ticket.subject,
    name: ticket.name,
    email: ticket.email,
  });

  return ok({ id: ticket.id, reference: ticket.reference, status: ticket.status }, 201);
});

// GET /api/support — the artist's own tickets, newest first. This is where the
// reference number lives after the confirmation screen is gone, so a ticket is
// never something they can only find in their email.
export const GET = withRoute(async () => {
  const session = await getSession();
  if (!session) return fail("Please sign in to contact support.", 401);

  const tickets = await prisma.supportTicket.findMany({
    where: { userId: session.id },
    orderBy: { createdAt: "desc" },
    take: 20,
    // staffNotes is internal and must never reach the artist.
    select: {
      id: true,
      reference: true,
      category: true,
      subject: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
    },
  });

  return ok({ tickets });
});
