import { headers } from "next/headers";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { ok, fail, withRoute } from "@/lib/api";
import { getCommunityStatus } from "@/lib/community";
import { resolveCoachAccess } from "@/lib/coach-access";
import type { CoachResponse } from "@/lib/mobile/types";

// GET /api/mobile/coach — src/app/(app)/coach/page.tsx.
// Non-members get the locked state (200, locked:true) like the page.
// SIDE EFFECT for members (same as the page): if the artist has no coach thread
// yet, one is created. Send messages with POST /api/coach/threads/[id]/messages.
export const GET = withRoute(async () => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);

  // Any route in is enough: verified Skool membership, a paid Riff plan, or a
  // Whop Pro entitlement. This used to call getCommunityStatus directly, which
  // meant Skool membership was the ONLY way in — so a Pro artist who had not
  // joined Skool saw the locked screen here while POST
  // /api/coach/threads/[id]/messages (which has always used resolveCoachAccess)
  // would have accepted their messages. The two halves of the same feature
  // disagreed, and the paying artist lost. The page and both API routes now
  // make one check.
  const access = await resolveCoachAccess(session.id, await headers());
  if (!access.allowed) {
    // getCommunityStatus only picks the wording now, never the verdict: it says
    // whether to show "request access" or "an admin is verifying you".
    const status = await getCommunityStatus(session.id);
    const locked: CoachResponse = {
      locked: true,
      status: status === "member" ? "none" : status,
      pending: status === "pending",
    };
    return ok(locked);
  }

  // Most recent thread, or create one.
  let thread = await prisma.coachThread.findFirst({
    where: { userId: session.id },
    orderBy: { createdAt: "desc" },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!thread) {
    const created = await prisma.coachThread.create({ data: { userId: session.id } });
    thread = { ...created, messages: [] };
  }

  const profile = await prisma.artistProfile.findUnique({
    where: { userId: session.id },
    select: { stageName: true },
  });

  const body: CoachResponse = {
    locked: false,
    // "member" is the unlocked discriminant in CoachResponse, not a claim about
    // Skool: it is what every shipped client reads to mean "Coach is open".
    // Narrowing it to the grant route would break 2.1.0, which is live.
    status: "member",
    thread: { id: thread.id, title: thread.title, createdAt: thread.createdAt.toISOString() },
    messages: thread.messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      feedback: m.feedback,
      createdAt: m.createdAt.toISOString(),
    })),
    stageName: profile?.stageName ?? null,
  };
  return ok(body);
});
