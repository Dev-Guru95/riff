import { prisma } from "./prisma";
import { getLeaderboardTop } from "./leaderboard";
import { notify } from "./notifications";

function weekKey(d: Date): string {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/**
 * Snapshot the current global leaderboard and grant the reward coupon to the top
 * N artists (default 1000). Idempotent per period — re-running the same week
 * won't double-notify. Closes audit gap: "Top-1000 qualification & rewards".
 */
export async function issueLeaderboardRewards(topN = 1000, rewardCode = "TOP1000") {
  const period = weekKey(new Date());
  // Only the artists being rewarded are read into memory. This used to load the
  // entire board — the same full-cohort scan that made /dashboard fail past
  // 32,765 artists (see src/lib/leaderboard.ts).
  const top = await getLeaderboardTop(topN);
  const ranked = await prisma.leaderboardScore.count();

  // Persist a historical snapshot of the whole board (audit: historical rankings).
  // Skip if this period was already snapshotted.
  const already = await prisma.leaderboardSnapshot.count({ where: { scope: "global", periodKey: period } });
  if (already === 0) {
    // One statement for the whole board, not one INSERT per artist: the old loop
    // was 100,000 round-trips on a 100,000-artist board. The ranking order is
    // the same one the board is read in.
    await prisma.$executeRaw`
      INSERT INTO "LeaderboardSnapshot" ("id", "userId", "scope", "rank", "composite", "periodKey", "capturedAt")
      SELECT
        -- Prisma generates cuids in the client, so a set-based insert has to
        -- supply the key itself. gen_random_uuid() is core in Postgres 13+.
        GEN_RANDOM_UUID()::text,
        "userId",
        'global',
        (ROW_NUMBER() OVER (ORDER BY "composite" DESC, "totalXp" DESC, "userId" ASC))::int,
        "composite",
        ${period},
        CURRENT_TIMESTAMP
      FROM "LeaderboardScore"
    `;
  }

  const coupon = await prisma.coupon.findUnique({ where: { code: rewardCode } });

  // Which of the top artists were already told about this period. Read in
  // chunks, in bulk: one query per 500 artists rather than one per artist, and
  // small enough that the bind-variable ceiling is never in sight.
  const alreadyNotified = new Set<string>();
  for (let i = 0; i < top.length; i += 500) {
    const ids = top.slice(i, i + 500).map((r) => r.userId);
    const rows = await prisma.notification.findMany({
      where: { userId: { in: ids }, type: "reward", body: { contains: period } },
      select: { userId: true },
      distinct: ["userId"],
    });
    for (const r of rows) alreadyNotified.add(r.userId);
  }

  let notified = 0;
  for (const row of top) {
    // One reward notification per user per period.
    if (alreadyNotified.has(row.userId)) continue;
    await notify(row.userId, {
      type: "reward",
      title: `🎁 You ranked #${row.rank} — reward unlocked!`,
      body: coupon ? `Use code ${coupon.code} for ${coupon.value}% off (period ${period})` : `Top-${topN} reward (period ${period})`,
      link: "/leaderboard",
    });
    notified++;
  }

  return { period, ranked, rewarded: top.length, notified };
}
