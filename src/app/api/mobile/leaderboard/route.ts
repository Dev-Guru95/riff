import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { ok, fail, withRoute } from "@/lib/api";
import { getLeaderboardPage, getMyRow, type LeaderRow } from "@/lib/leaderboard";
import { buildShare } from "@/lib/share";
import { pageParam } from "@/lib/mobile/server";
import type { LeaderboardResponse, LeaderboardRow } from "@/lib/mobile/types";

const PAGE_SIZE = 50;

// GET /api/mobile/leaderboard?page=N — src/app/(app)/leaderboard/page.tsx.
// The web page only has the global board with ?page= pagination (50/page).
// Country/genre ranks for the current artist are on /api/mobile/dashboard (ranks).
export const GET = withRoute(async (req: Request) => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);
  const page = pageParam(new URL(req.url).searchParams.get("page"));

  // Same indexed page + count the web board uses.
  const [{ rows, total }, meRow] = await Promise.all([
    getLeaderboardPage({ scope: "global", page, pageSize: PAGE_SIZE }),
    getMyRow(session.id),
  ]);
  const toRow = (r: LeaderRow): LeaderboardRow => ({
    userId: r.userId,
    rank: r.rank,
    stageName: r.stageName,
    countryCode: r.countryCode,
    genres: r.genres,
    totalXp: r.totalXp,
    avgQuiz: r.avgQuiz,
    avgAssignment: r.avgAssignment,
    streak: r.streak,
    composite: r.composite,
    isMe: r.userId === session.id,
  });

  // The board falls back to the email prefix when there is no stage name, which
  // is what made a small early board look like a list of test accounts.
  const profile = await prisma.artistProfile.findUnique({
    where: { userId: session.id },
    select: { stageName: true },
  });

  const body: LeaderboardResponse = {
    page,
    pageSize: PAGE_SIZE,
    hasNext: total > page * PAGE_SIZE,
    total,
    rows: rows.map(toRow),
    me: meRow ? toRow(meRow) : null,
    share: meRow
      ? buildShare({
          kind: "leaderboard",
          value: meRow.rank,
          stageName: meRow.stageName,
          detail: "Climbing the Riff ranks.",
        })
      : null,
    needsStageName: !profile?.stageName?.trim(),
  };
  return ok(body);
});
