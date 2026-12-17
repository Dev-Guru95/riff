import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { headers } from "next/headers";
import { resolveCoachAccess, coachDenial } from "@/lib/coach-access";
import { ok, fail, withRoute } from "@/lib/api";

export const POST = withRoute(async () => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);
  // Access gate: the Coach needs either verified Skool membership or an active
  // Whop Pro entitlement. Enforced here, on the server, so hiding the link or
  // the embed is never what keeps anyone out.
  const access = await resolveCoachAccess(session.id, await headers());
  if (!access.allowed) {
    const denial = coachDenial(access);
    return fail(denial.message, 403, { reason: denial.reason });
  }
  const thread = await prisma.coachThread.create({ data: { userId: session.id } });
  return ok({ id: thread.id }, 201);
});

export const GET = withRoute(async () => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);
  const threads = await prisma.coachThread.findMany({
    where: { userId: session.id },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return ok({ threads });
});
