import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { execSync } from "node:child_process";

// Exercises the leaderboard's SQL against a real Postgres in a throwaway
// schema. Same harness as achievements.integration.test.ts: point
// TEST_DATABASE_URL at any Postgres and the suite creates a uniquely named
// schema, pushes the Prisma schema into it, and drops it afterwards. Without
// TEST_DATABASE_URL it skips itself.
//
// This is where the set-based scoring in src/lib/leaderboard.ts actually gets
// run. The statements use ON CONFLICT, CROSS JOIN LATERAL, REGEXP_MATCHES and
// window functions, none of which a type-check or a unit test can tell you are
// valid — and the whole point of the change is that they hold up past the
// 32,766-artist ceiling the old implementation hit.

const BASE_URL = process.env.TEST_DATABASE_URL ?? "";
const HAS_DB = /^postgres(ql)?:\/\//.test(BASE_URL);
const SCHEMA = `riff_lb_${process.pid.toString(36)}_${Date.now().toString(36)}`;

function withSchema(url: string, schema: string) {
  const u = new URL(url);
  u.searchParams.set("schema", schema);
  return u.toString();
}

/* eslint-disable @typescript-eslint/no-explicit-any */
let prisma: any;
let lb: typeof import("./leaderboard");

let seq = 0;

async function makeArtist(opts: {
  stageName?: string | null;
  countryCode?: string | null;
  genres?: string[];
  totalXp?: number;
  streak?: number;
  status?: string;
  role?: string;
} = {}) {
  seq++;
  return prisma.user.create({
    data: {
      email: `lb${seq}-${Math.random().toString(36).slice(2)}@t.dev`,
      passwordHash: "x",
      role: opts.role ?? "artist",
      status: opts.status ?? "active",
      countryCode: opts.countryCode ?? null,
      profile: {
        create: {
          stageName: opts.stageName === undefined ? `Artist ${seq}` : opts.stageName,
          genres: JSON.stringify(opts.genres ?? []),
        },
      },
      level: { create: { totalXp: opts.totalXp ?? 0 } },
      streak: { create: { longestLen: opts.streak ?? 0, currentLen: opts.streak ?? 0 } },
    },
  });
}

async function reset() {
  await prisma.leaderboardScoreGenre.deleteMany();
  await prisma.leaderboardScore.deleteMany();
  await prisma.leaderboardStats.deleteMany();
  await prisma.leaderboardSnapshot.deleteMany();
  await prisma.quizAttempt.deleteMany();
  await prisma.submission.deleteMany();
  await prisma.lessonProgress.deleteMany();
  // Notification has no foreign key to User, so it does not cascade.
  await prisma.notification.deleteMany();
  await prisma.user.deleteMany();
  await prisma.course.deleteMany();
}

beforeAll(async () => {
  if (!HAS_DB) return;
  const url = withSchema(BASE_URL, SCHEMA);
  process.env.DATABASE_URL = url;
  execSync("npx prisma db push --skip-generate --accept-data-loss", {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "ignore",
  });
  ({ prisma } = await import("./prisma"));
  lb = await import("./leaderboard");
}, 180_000);

afterAll(async () => {
  if (!HAS_DB) return;
  await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await prisma?.$disconnect();
});

beforeEach(async () => {
  if (!HAS_DB) return;
  await reset();
  // The module caches "when did the cohort last refresh" on globalThis, which
  // would otherwise carry between tests.
  delete (globalThis as { __riffLeaderboard?: unknown }).__riffLeaderboard;
});

describe.skipIf(!HAS_DB)("leaderboard scoring", () => {
  it("ranks by composite, then XP, then userId", async () => {
    await makeArtist({ stageName: "Low", totalXp: 10 });
    await makeArtist({ stageName: "High", totalXp: 1000 });
    await makeArtist({ stageName: "Mid", totalXp: 500 });

    await lb.refreshLeaderboard();
    const { rows, total } = await lb.getLeaderboardPage({ scope: "global" });

    expect(total).toBe(3);
    expect(rows.map((r) => r.stageName)).toEqual(["High", "Mid", "Low"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
  });

  it("breaks an exact tie deterministically and gives each artist a distinct rank", async () => {
    const a = await makeArtist({ stageName: "A", totalXp: 100 });
    const b = await makeArtist({ stageName: "B", totalXp: 100 });
    await lb.refreshLeaderboard();

    const expectedFirst = a.id < b.id ? a.id : b.id;
    const { rows } = await lb.getLeaderboardPage({ scope: "global" });
    expect(rows[0].userId).toBe(expectedFirst);

    const ranks = await Promise.all([lb.getUserRanks(a.id), lb.getUserRanks(b.id)]);
    expect(ranks.map((r) => r!.globalRank).sort()).toEqual([1, 2]);
  });

  it("agrees between the page's rank and getUserRanks", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) ids.push((await makeArtist({ totalXp: i * 37 })).id);
    await lb.refreshLeaderboard();

    const { rows } = await lb.getLeaderboardPage({ scope: "global", pageSize: 50 });
    for (const row of rows) {
      const ranks = await lb.getUserRanks(row.userId);
      expect(ranks!.globalRank).toBe(row.rank);
    }
    expect(rows).toHaveLength(12);
  });

  it("scores the components the way the old JavaScript did", async () => {
    // 0.40*xp + 0.20*quiz + 0.20*assignment + 0.10*speed + 0.10*streak, each
    // min-max normalised against the cohort. One artist alone IS the cohort, so
    // every normalised term is 1 and the quiz/assignment terms are score/100.
    const user = await makeArtist({ totalXp: 500, streak: 9 });
    const quiz = await prisma.quiz.create({
      data: {
        lesson: {
          create: {
            title: "L",
            orderIndex: 0,
            module: {
              create: {
                title: "M",
                orderIndex: 0,
                course: { create: { slug: `c-${seq}-${Math.random().toString(36).slice(2)}`, title: "C", description: "d" } },
              },
            },
          },
        },
      },
    });
    await prisma.quizAttempt.create({ data: { userId: user.id, quizId: quiz.id, score: 80, passed: true, answers: "[]" } });
    await prisma.quizAttempt.create({ data: { userId: user.id, quizId: quiz.id, score: 90, passed: true, answers: "[]" } });
    // A failed attempt must not count.
    await prisma.quizAttempt.create({ data: { userId: user.id, quizId: quiz.id, score: 10, passed: false, answers: "[]" } });

    await lb.refreshLeaderboard();
    const me = await lb.getMyRow(user.id);

    expect(me!.avgQuiz).toBe(85);
    expect(me!.totalXp).toBe(500);
    expect(me!.streak).toBe(9);
    // xp, speed and streak all normalise to 1 (or 0 where the raw value is 0).
    const expected = 0.4 * 1 + 0.2 * 0.85 + 0.2 * 0 + 0.1 * 0 + 0.1 * 1;
    expect(me!.composite).toBeCloseTo(expected, 6);
  });

  it("falls back to the email prefix when there is no stage name", async () => {
    const blank = await makeArtist({ stageName: "   ", totalXp: 5 });
    await lb.refreshLeaderboard();
    const me = await lb.getMyRow(blank.id);
    expect(me!.stageName).toBe(blank.email.split("@")[0]);
  });

  it("ranks within a country and within every genre the artist lists", async () => {
    const me = await makeArtist({ countryCode: "GB", genres: ["drill", "grime"], totalXp: 100 });
    // Above me globally, but in another country and another genre.
    await makeArtist({ countryCode: "US", genres: ["pop"], totalXp: 900 });
    // Above me in GB and in drill.
    await makeArtist({ countryCode: "GB", genres: ["drill"], totalXp: 500 });
    // Above me in grime only.
    await makeArtist({ countryCode: "US", genres: ["grime"], totalXp: 600 });

    await lb.refreshLeaderboard();
    const ranks = await lb.getUserRanks(me.id);

    expect(ranks!.globalRank).toBe(4);
    expect(ranks!.countryRank).toBe(2);
    // The dashboard shows the rank for the first genre, among everyone who
    // lists it — the cohort the board has always used.
    expect(ranks!.genreRank).toBe(2);
    expect(ranks!.hasCountry).toBe(true);
    expect(ranks!.hasGenre).toBe(true);
  });

  it("reports no country or genre rank when the artist set neither", async () => {
    const me = await makeArtist({ countryCode: null, genres: [], totalXp: 100 });
    await lb.refreshLeaderboard();
    const ranks = await lb.getUserRanks(me.id);
    expect(ranks!.countryRank).toBeNull();
    expect(ranks!.genreRank).toBeNull();
    expect(ranks!.hasCountry).toBe(false);
    expect(ranks!.hasGenre).toBe(false);
  });

  it("drops a genre the artist stops listing", async () => {
    const me = await makeArtist({ genres: ["drill", "grime"], totalXp: 100 });
    await lb.refreshLeaderboard();
    expect(await prisma.leaderboardScoreGenre.count({ where: { userId: me.id } })).toBe(2);

    await prisma.artistProfile.update({ where: { userId: me.id }, data: { genres: JSON.stringify(["drill"]) } });
    await lb.refreshUserScore(me.id);

    const genres = await prisma.leaderboardScoreGenre.findMany({ where: { userId: me.id } });
    expect(genres.map((g: { genre: string }) => g.genre)).toEqual(["drill"]);
  });

  it("survives a malformed genres value instead of failing the whole refresh", async () => {
    const broken = await makeArtist({ totalXp: 50 });
    await prisma.artistProfile.update({ where: { userId: broken.id }, data: { genres: "not json at all" } });
    const fine = await makeArtist({ genres: ["pop"], totalXp: 60 });

    await lb.refreshLeaderboard();

    expect(await prisma.leaderboardScore.count()).toBe(2);
    expect(await prisma.leaderboardScoreGenre.count({ where: { userId: broken.id } })).toBe(0);
    expect(await prisma.leaderboardScoreGenre.count({ where: { userId: fine.id } })).toBe(1);
  });

  it("leaves staff and suspended accounts off the board", async () => {
    const artist = await makeArtist({ totalXp: 10 });
    const admin = await makeArtist({ role: "admin", totalXp: 999 });
    const suspended = await makeArtist({ status: "suspended", totalXp: 999 });

    await lb.refreshLeaderboard();

    expect(await prisma.leaderboardScore.count()).toBe(1);
    expect(await lb.getUserRanks(admin.id)).toBeNull();
    expect(await lb.getUserRanks(suspended.id)).toBeNull();
    expect((await lb.getMyRow(artist.id))!.rank).toBe(1);
  });

  it("removes an artist who leaves the cohort after being scored", async () => {
    const leaving = await makeArtist({ totalXp: 100 });
    await makeArtist({ totalXp: 50 });
    await lb.refreshLeaderboard();
    expect(await prisma.leaderboardScore.count()).toBe(2);

    await prisma.user.update({ where: { id: leaving.id }, data: { status: "suspended" } });
    await lb.refreshLeaderboard();

    expect(await prisma.leaderboardScore.count()).toBe(1);
    // The genre rows go with it, by cascade.
    expect(await prisma.leaderboardScoreGenre.count({ where: { userId: leaving.id } })).toBe(0);
  });

  it("adds and updates one artist without touching the rest", async () => {
    const a = await makeArtist({ totalXp: 100 });
    const b = await makeArtist({ totalXp: 900 });
    await lb.refreshLeaderboard();
    const before = await prisma.leaderboardScore.findUnique({ where: { userId: b.id } });

    await prisma.userLevel.update({ where: { userId: a.id }, data: { totalXp: 400 } });
    await lb.refreshUserScore(a.id);

    const after = await prisma.leaderboardScore.findUnique({ where: { userId: b.id } });
    expect(after.composite).toBe(before.composite);
    expect((await prisma.leaderboardScore.findUnique({ where: { userId: a.id } })).totalXp).toBe(400);
  });

  it("collapses concurrent refreshes of the same artist onto one run", async () => {
    const me = await makeArtist({ totalXp: 100 });
    await lb.refreshLeaderboard();
    await prisma.userLevel.update({ where: { userId: me.id }, data: { totalXp: 250 } });

    await Promise.all([lb.refreshUserScore(me.id), lb.refreshUserScore(me.id), lb.refreshUserScore(me.id)]);

    expect((await prisma.leaderboardScore.findUnique({ where: { userId: me.id } })).totalXp).toBe(250);
  });

  it("builds the board on first read when the table was never backfilled", async () => {
    await makeArtist({ totalXp: 100 });
    expect(await prisma.leaderboardScore.count()).toBe(0);

    // No explicit refresh: the read has to notice and build it.
    const { total } = await lb.getLeaderboardPage({ scope: "global" });
    expect(total).toBe(1);
  });

  it("pages without overlapping or skipping a row", async () => {
    for (let i = 0; i < 7; i++) await makeArtist({ totalXp: i * 10 });
    await lb.refreshLeaderboard();

    const p1 = await lb.getLeaderboardPage({ scope: "global", page: 1, pageSize: 3 });
    const p2 = await lb.getLeaderboardPage({ scope: "global", page: 2, pageSize: 3 });
    const p3 = await lb.getLeaderboardPage({ scope: "global", page: 3, pageSize: 3 });

    expect(p1.total).toBe(7);
    expect(p1.rows.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(p2.rows.map((r) => r.rank)).toEqual([4, 5, 6]);
    expect(p3.rows.map((r) => r.rank)).toEqual([7]);
    const ids = [...p1.rows, ...p2.rows, ...p3.rows].map((r) => r.userId);
    expect(new Set(ids).size).toBe(7);
  });

  it("returns the top N in order", async () => {
    for (let i = 0; i < 5; i++) await makeArtist({ totalXp: i * 100 });
    await lb.refreshLeaderboard();

    const top = await lb.getLeaderboardTop(3);
    expect(top.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(top[0].totalXp).toBeGreaterThan(top[2].totalXp);
  });
});

describe.skipIf(!HAS_DB)("leaderboard rewards", () => {
  it("snapshots the whole board and notifies the top N once per period", async () => {
    const { issueLeaderboardRewards } = await import("./rewards");
    for (let i = 0; i < 5; i++) await makeArtist({ totalXp: i * 100 });
    await lb.refreshLeaderboard();

    const first = await issueLeaderboardRewards(3, "NOPE");
    expect(first.ranked).toBe(5);
    expect(first.rewarded).toBe(3);
    expect(first.notified).toBe(3);

    const snapshots = await prisma.leaderboardSnapshot.findMany({ orderBy: { rank: "asc" } });
    expect(snapshots).toHaveLength(5);
    expect(snapshots.map((s: { rank: number }) => s.rank)).toEqual([1, 2, 3, 4, 5]);

    // Re-running the same period must not snapshot or notify again.
    const second = await issueLeaderboardRewards(3, "NOPE");
    expect(second.notified).toBe(0);
    expect(await prisma.leaderboardSnapshot.count()).toBe(5);
  });
});
