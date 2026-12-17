import { getSession } from "@/lib/auth";
import { ok, fail, withRoute } from "@/lib/api";
import { refreshLeaderboard } from "@/lib/leaderboard";
import { prisma } from "@/lib/prisma";

/**
 * Rebuild every artist's leaderboard score.
 *
 * Scores are kept up to date per artist as they earn things, so this is not
 * needed to keep the board correct for one person. What it refreshes is the
 * cohort maxima every score is normalised against, and any row that drifted
 * (an artist suspended outside the app, a restored dump, a direct database
 * edit). Reads trigger it at most every five minutes on their own; this route
 * exists so it can also be scheduled, and so it can be run on demand right
 * after a deploy or a bulk import.
 *
 * Auth is the same as /api/cron/due-soon (any of):
 *  - `Authorization: Bearer <CRON_SECRET>`
 *  - `x-cron-secret: <CRON_SECRET>`
 *  - an admin session (manual run from the app)
 */
async function run(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const headerSecret = req.headers.get("x-cron-secret");
  let authorized = false;
  if (secret && (headerSecret === secret || auth === `Bearer ${secret}`)) {
    authorized = true;
  } else {
    const session = await getSession();
    if (session && session.role === "admin") authorized = true;
  }
  if (!authorized) return fail("Not authorized", 401);

  const startedAt = Date.now();
  await refreshLeaderboard();
  const [ranked, stats] = await Promise.all([
    prisma.leaderboardScore.count(),
    prisma.leaderboardStats.findUnique({ where: { id: "global" } }),
  ]);
  return ok({
    ranked,
    ms: Date.now() - startedAt,
    maxXp: stats?.maxXp ?? null,
    maxSpeed: stats?.maxSpeed ?? null,
    maxStreak: stats?.maxStreak ?? null,
  });
}

export const GET = withRoute(run);
export const POST = withRoute(run);
