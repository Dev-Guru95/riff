import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * Composite leaderboard score.
 *
 * composite = 0.40*xp + 0.20*quiz + 0.20*assignment + 0.10*speed + 0.10*consistency
 *
 * How this used to work, and why it changed
 * -----------------------------------------
 * Until the 3 December 2026 load test, every read derived the whole board: one
 * `prisma.user.findMany` over every active artist, pulling in each one's
 * profile, level, streak, passed quiz attempts, reviewed submissions and
 * completed lessons, then scoring and sorting them in JavaScript behind a
 * 15-second in-memory cache.
 *
 * That cost 2.8 s and 1.1 GB of heap at 10,000 artists, 11 s and 1.8 GB at
 * 32,765, and it blocked the event loop for the whole recompute — profile and
 * community p95 went from 7 ms to about a second while it ran. From 32,766
 * artists it stopped working altogether: Prisma passed every artist id as its
 * own bind variable and Postgres refuses more than 32,767 in one statement, so
 * /dashboard and /leaderboard returned 500 to everyone, web and mobile, with no
 * traffic at all. The cache did not help as much as it looked, either: Next.js
 * bundles the API routes and the pages separately, so each had its own copy of
 * the module variable, and nothing made concurrent requests share one recompute.
 *
 * Scores now live in the database (`LeaderboardScore`), maintained set-based:
 * {@link refreshUserScore} for one artist on a scoring event, and
 * {@link refreshLeaderboard} for the whole cohort in four statements. Reads are
 * an indexed `count(*)` for a rank and an indexed 50-row page for the board, so
 * nothing on the read path grows with the number of artists and nothing holds
 * the cohort in memory.
 */
export const WEIGHTS = { xp: 0.4, quiz: 0.2, assignment: 0.2, speed: 0.1, consistency: 0.1 };

export type LeaderRow = {
  userId: string;
  stageName: string;
  countryCode: string | null;
  genres: string[];
  totalXp: number;
  avgQuiz: number;
  avgAssignment: number;
  streak: number;
  composite: number;
  rank: number;
};

export type LeaderboardScope = "global" | "country" | "genre";

/**
 * How stale the cohort-wide refresh may get before a read triggers one.
 *
 * The per-artist refresh keeps an artist's own numbers current the moment they
 * earn anything. What it cannot keep current is the cohort maxima the scores are
 * normalised against (`LeaderboardStats`): when the top XP total rises, every
 * other artist's xp term should shrink a little. That drift is what this
 * interval bounds. The old code recomputed the maxima every 15 seconds and paid
 * a full scan for it; here a refresh is four set-based statements, so a few
 * minutes is both cheaper and more accurate than what it replaces.
 */
const FULL_REFRESH_INTERVAL_MS = 5 * 60_000;

/** Cohort maxima are read on every incremental score write, so cache them briefly. */
const STATS_TTL_MS = 30_000;

type Stats = { maxXp: number; maxSpeed: number; maxStreak: number; rowCount: number };

type LeaderboardState = {
  /** The in-flight full refresh, shared so concurrent callers do one recompute. */
  refresh?: Promise<void>;
  refreshedAt?: number;
  stats?: { at: number; value: Stats };
  /** In-flight per-artist refreshes, keyed by user id. */
  userRefresh?: Map<string, Promise<void>>;
};

/**
 * Held on `globalThis`, not in a module variable, deliberately. Next.js builds
 * the route handlers and the server components as separate bundles, so a module
 * variable exists once per bundle: the load test watched the mobile API and the
 * web page each run their own recompute and each hold their own copy of the
 * board (1.3 GB, then 1.8 GB). Anything that is meant to be shared per process
 * has to hang off `globalThis`.
 */
/**
 * Resolved on every access rather than captured once. Capturing it in a module
 * constant pins the object that existed at import time, so clearing the global
 * — which a test does between cases, and an operator can do to force a rebuild
 * — leaves this module still writing to the old one. The sharing is the same
 * either way; being able to clear it is not.
 */
function lbState(): LeaderboardState {
  const g = globalThis as { __riffLeaderboard?: LeaderboardState };
  return (g.__riffLeaderboard ??= {});
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/**
 * The component scores for one artist, or for every artist when `userId` is
 * omitted, computed in a single SQL statement.
 *
 * This is the statement that replaces the old full-cohort `findMany`. The
 * per-artist aggregates are grouped in Postgres, so the cohort never enters
 * Node's heap and no artist id is ever sent as a bind variable.
 */
function upsertScores(userId?: string) {
  const one = userId ? Prisma.sql`AND u."id" = ${userId}` : Prisma.empty;
  return prisma.$executeRaw`
    INSERT INTO "LeaderboardScore" (
      "userId", "stageName", "countryCode", "genres",
      "totalXp", "avgQuiz", "avgAssignment", "streak", "completedLessons",
      "composite", "updatedAt"
    )
    SELECT
      u."id",
      COALESCE(NULLIF(BTRIM(p."stageName"), ''), SPLIT_PART(u."email", '@', 1)),
      u."countryCode",
      COALESCE(p."genres", '[]'),
      COALESCE(l."totalXp", 0),
      COALESCE(q."avgQuiz", 0),
      COALESCE(s."avgAssignment", 0),
      COALESCE(st."longestLen", 0),
      COALESCE(lp."completedLessons", 0),
      0,
      CURRENT_TIMESTAMP
    FROM "User" u
    LEFT JOIN "ArtistProfile" p ON p."userId" = u."id"
    LEFT JOIN "UserLevel" l ON l."userId" = u."id"
    LEFT JOIN "Streak" st ON st."userId" = u."id"
    LEFT JOIN (
      SELECT "userId", ROUND(AVG("score"))::int AS "avgQuiz"
      FROM "QuizAttempt" WHERE "passed" GROUP BY "userId"
    ) q ON q."userId" = u."id"
    LEFT JOIN (
      SELECT "userId", ROUND(AVG(COALESCE("aiScore", 0)))::int AS "avgAssignment"
      FROM "Submission" WHERE "status" = 'reviewed' GROUP BY "userId"
    ) s ON s."userId" = u."id"
    LEFT JOIN (
      SELECT "userId", COUNT(*)::int AS "completedLessons"
      FROM "LessonProgress" WHERE "status" = 'completed' GROUP BY "userId"
    ) lp ON lp."userId" = u."id"
    WHERE u."role" = 'artist' AND u."status" = 'active' ${one}
    ON CONFLICT ("userId") DO UPDATE SET
      "stageName" = EXCLUDED."stageName",
      "countryCode" = EXCLUDED."countryCode",
      "genres" = EXCLUDED."genres",
      "totalXp" = EXCLUDED."totalXp",
      "avgQuiz" = EXCLUDED."avgQuiz",
      "avgAssignment" = EXCLUDED."avgAssignment",
      "streak" = EXCLUDED."streak",
      "completedLessons" = EXCLUDED."completedLessons",
      "updatedAt" = EXCLUDED."updatedAt"
  `;
}

/**
 * Apply the composite formula to one row, or to every row, against the current
 * cohort maxima.
 *
 * `LEAST(1, x)` is the same clamp the JavaScript `norm()` applied, and the
 * divisors are kept at 1 or above by {@link refreshStats}, so this matches the
 * scores the old code produced for the same inputs.
 */
function applyComposite(userId?: string) {
  const one = userId ? Prisma.sql`AND ls."userId" = ${userId}` : Prisma.empty;
  // The weights go in as literals, not bind parameters: a bare `$1 * ...` leaves
  // Postgres to infer the parameter's type, and they are our own constants.
  const w = (n: number) => Prisma.raw(n.toFixed(4));
  return prisma.$executeRaw`
    UPDATE "LeaderboardScore" ls SET "composite" =
        ${w(WEIGHTS.xp)} * LEAST(1, ls."totalXp"::double precision / st."maxXp")
      + ${w(WEIGHTS.quiz)} * (ls."avgQuiz"::double precision / 100)
      + ${w(WEIGHTS.assignment)} * (ls."avgAssignment"::double precision / 100)
      + ${w(WEIGHTS.speed)} * LEAST(1, ls."completedLessons"::double precision / st."maxSpeed")
      + ${w(WEIGHTS.consistency)} * LEAST(1, ls."streak"::double precision / st."maxStreak")
    FROM "LeaderboardStats" st
    WHERE st."id" = 'global' ${one}
  `;
}

/** Recompute the cohort maxima the normalisation divides by. */
async function refreshStats(): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "LeaderboardStats" ("id", "maxXp", "maxSpeed", "maxStreak", "rowCount", "updatedAt")
    SELECT
      'global',
      GREATEST(1, COALESCE(MAX("totalXp"), 0)),
      GREATEST(1, COALESCE(MAX("completedLessons"), 0)),
      GREATEST(1, COALESCE(MAX("streak"), 0)),
      COUNT(*)::int,
      CURRENT_TIMESTAMP
    FROM "LeaderboardScore"
    ON CONFLICT ("id") DO UPDATE SET
      "maxXp" = EXCLUDED."maxXp",
      "maxSpeed" = EXCLUDED."maxSpeed",
      "maxStreak" = EXCLUDED."maxStreak",
      "rowCount" = EXCLUDED."rowCount",
      "updatedAt" = EXCLUDED."updatedAt"
  `;
  lbState().stats = undefined;
}

/**
 * Mirror each artist's genres into one row per (artist, genre).
 *
 * A genre rank is then an indexed count instead of a scan with a `LIKE` over
 * the JSON `genres` column. The genres are slugs from a fixed list
 * (src/lib/profile-options.ts), so the quoted tokens in the JSON array *are*
 * the elements; pulling them with a regex rather than a `::jsonb` cast means one
 * malformed value yields no genres for that artist instead of failing the
 * statement for everyone.
 */
function syncGenres(userId?: string) {
  const one = userId ? Prisma.sql`WHERE ls."userId" = ${userId}` : Prisma.empty;
  return prisma.$executeRaw`
    INSERT INTO "LeaderboardScoreGenre" ("userId", "genre", "composite", "totalXp")
    SELECT ls."userId", g."genre", ls."composite", ls."totalXp"
    FROM "LeaderboardScore" ls
    CROSS JOIN LATERAL (
      SELECT DISTINCT m."parts"[1] AS "genre"
      FROM REGEXP_MATCHES(ls."genres", '"([^"]+)"', 'g') AS m("parts")
    ) g
    ${one}
    ON CONFLICT ("userId", "genre") DO UPDATE SET
      "composite" = EXCLUDED."composite",
      "totalXp" = EXCLUDED."totalXp"
  `;
}

/** Drop (artist, genre) rows for genres an artist no longer lists. */
function pruneGenres(userId?: string) {
  const one = userId ? Prisma.sql`AND lg."userId" = ${userId}` : Prisma.empty;
  return prisma.$executeRaw`
    DELETE FROM "LeaderboardScoreGenre" lg
    WHERE NOT EXISTS (
      SELECT 1 FROM "LeaderboardScore" ls
      CROSS JOIN LATERAL (
        SELECT DISTINCT m."parts"[1] AS "genre"
        FROM REGEXP_MATCHES(ls."genres", '"([^"]+)"', 'g') AS m("parts")
      ) g
      WHERE ls."userId" = lg."userId" AND g."genre" = lg."genre"
    ) ${one}
  `;
}

/**
 * Bring one artist's score up to date. Cheap enough to call inline on a scoring
 * event: a handful of indexed statements, none of which touch another artist.
 *
 * Best-effort on purpose — a scoring event (earning XP, a reviewed submission,
 * editing a profile) must not fail because the board could not be updated. The
 * periodic full refresh repairs anything missed.
 */
export async function refreshUserScore(userId: string): Promise<void> {
  // Two awards can land for the same artist at once (completing a lesson awards
  // lesson XP and touches the streak). Collapse those onto one refresh instead
  // of having them queue behind each other on the same row.
  const state = lbState();
  const inFlight = state.userRefresh ?? (state.userRefresh = new Map());
  const running = inFlight.get(userId);
  if (running) return running;
  const run = (async () => {
    try {
      await upsertScores(userId);
      await applyComposite(userId);
      await syncGenres(userId);
      await pruneGenres(userId);
    } catch (e) {
      console.error("[leaderboard] refreshUserScore failed", userId, e);
    } finally {
      inFlight.delete(userId);
    }
  })();
  inFlight.set(userId, run);
  return run;
}

/**
 * Recompute the whole cohort: scores, maxima, composites and genre rows.
 *
 * Four set-based statements and a delete. Nothing is loaded into Node, and no
 * statement carries a per-artist parameter, so this is flat in the number of
 * artists rather than failing at 32,766 of them.
 *
 * Concurrent callers share one run: without that, an expiring interval under
 * load starts a refresh per request, which is how the old 15-second cache
 * behaved.
 */
export function refreshLeaderboard(): Promise<void> {
  const state = lbState();
  if (state.refresh) return state.refresh;
  const run = (async () => {
    try {
      // Artists who were suspended, deleted or made staff since the last run
      // must leave the board; the genre rows follow by cascade.
      await prisma.$executeRaw`
        DELETE FROM "LeaderboardScore" ls
        WHERE NOT EXISTS (
          SELECT 1 FROM "User" u
          WHERE u."id" = ls."userId" AND u."role" = 'artist' AND u."status" = 'active'
        )
      `;
      await upsertScores();
      await refreshStats();
      await applyComposite();
      await syncGenres();
      await pruneGenres();
      state.refreshedAt = Date.now();
    } finally {
      state.refresh = undefined;
    }
  })();
  state.refresh = run;
  return run;
}

/**
 * Refresh the cohort if the maxima have gone stale, or if the board is empty
 * while artists exist (a database the migration's backfill never ran against —
 * tests, a `prisma db push` environment, a restored dump).
 *
 * Reads call this and do not await it unless the board is actually empty: a
 * dashboard load should never wait on a cohort-wide recompute, which is the
 * mistake the old code made on every cache miss.
 */
async function ensureFresh(): Promise<void> {
  const state = lbState();
  const stale = !state.refreshedAt || Date.now() - state.refreshedAt > FULL_REFRESH_INTERVAL_MS;
  if (!stale || state.refresh) return;
  const stats = await getStats();
  if (stats.rowCount === 0) {
    const artists = await prisma.user.count({ where: { role: "artist", status: "active" } });
    // Nothing to rank, or a board that has never been built: this one is worth
    // waiting for, because otherwise the first reader sees an empty board. An
    // empty board is still survivable, though, so a failure here renders one
    // rather than turning the dashboard into a 500 — which is the failure this
    // whole change exists to remove.
    if (artists > 0) {
      await refreshLeaderboard().catch((e) => console.error("[leaderboard] first build failed", e));
    } else {
      state.refreshedAt = Date.now();
    }
    return;
  }
  void refreshLeaderboard().catch((e) => console.error("[leaderboard] refresh failed", e));
}

async function getStats(): Promise<Stats> {
  const state = lbState();
  if (state.stats && Date.now() - state.stats.at < STATS_TTL_MS) return state.stats.value;
  const row = await prisma.leaderboardStats.findUnique({ where: { id: "global" } });
  const value: Stats = {
    maxXp: Math.max(1, row?.maxXp ?? 1),
    maxSpeed: Math.max(1, row?.maxSpeed ?? 1),
    maxStreak: Math.max(1, row?.maxStreak ?? 1),
    rowCount: row?.rowCount ?? 0,
  };
  state.stats = { at: Date.now(), value };
  return value;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/**
 * An already-validated integer as a SQL literal. LIMIT and OFFSET want a
 * bigint, and a bind parameter sent as a double would be rejected — so these
 * two go in as text. Every caller clamps its value first.
 */
function lit(n: number) {
  return Prisma.raw(String(Math.trunc(n)));
}

type ScoreRow = {
  userId: string;
  stageName: string;
  countryCode: string | null;
  genres: string;
  totalXp: number;
  avgQuiz: number;
  avgAssignment: number;
  streak: number;
  composite: number;
};

function toLeaderRow(r: ScoreRow, rank: number): LeaderRow {
  return {
    userId: r.userId,
    stageName: r.stageName,
    countryCode: r.countryCode,
    genres: safeArr(r.genres),
    totalXp: r.totalXp,
    avgQuiz: r.avgQuiz,
    avgAssignment: r.avgAssignment,
    streak: r.streak,
    composite: r.composite,
    rank,
  };
}

/**
 * One page of the board, plus the size of the ranked set.
 *
 * `rank` is derived from the offset: the ORDER BY is the total order the index
 * is built on (composite desc, XP desc, userId asc), so row *n* of the ordering
 * is rank *n+1* without a window function.
 */
export async function getLeaderboardPage(opts?: {
  scope?: LeaderboardScope;
  value?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ rows: LeaderRow[]; total: number }> {
  await ensureFresh();
  const pageSize = Math.max(1, Math.min(200, opts?.pageSize ?? 50));
  const page = Math.max(1, opts?.page ?? 1);
  const offset = (page - 1) * pageSize;
  const scope = opts?.scope ?? "global";
  const value = opts?.value;

  if (scope === "genre" && value) {
    const [rows, total] = await Promise.all([
      prisma.$queryRaw<ScoreRow[]>`
        SELECT ls."userId", ls."stageName", ls."countryCode", ls."genres",
               ls."totalXp", ls."avgQuiz", ls."avgAssignment", ls."streak", ls."composite"
        FROM "LeaderboardScoreGenre" lg
        JOIN "LeaderboardScore" ls ON ls."userId" = lg."userId"
        WHERE lg."genre" = ${value}
        ORDER BY lg."composite" DESC, lg."totalXp" DESC, lg."userId" ASC
        LIMIT ${lit(pageSize)} OFFSET ${lit(offset)}
      `,
      countScope(scope, value),
    ]);
    return { rows: rows.map((r, i) => toLeaderRow(r, offset + i + 1)), total };
  }

  const where =
    scope === "country" && value ? Prisma.sql`WHERE "countryCode" = ${value}` : Prisma.empty;
  const [rows, total] = await Promise.all([
    prisma.$queryRaw<ScoreRow[]>`
      SELECT "userId", "stageName", "countryCode", "genres",
             "totalXp", "avgQuiz", "avgAssignment", "streak", "composite"
      FROM "LeaderboardScore"
      ${where}
      ORDER BY "composite" DESC, "totalXp" DESC, "userId" ASC
      LIMIT ${lit(pageSize)} OFFSET ${lit(offset)}
    `,
    countScope(scope, value),
  ]);
  return { rows: rows.map((r, i) => toLeaderRow(r, offset + i + 1)), total };
}

async function countScope(scope: LeaderboardScope, value?: string): Promise<number> {
  if (scope === "genre" && value) {
    const [r] = await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM "LeaderboardScoreGenre" WHERE "genre" = ${value}
    `;
    return r?.n ?? 0;
  }
  if (scope === "country" && value) {
    const [r] = await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM "LeaderboardScore" WHERE "countryCode" = ${value}
    `;
    return r?.n ?? 0;
  }
  const [r] = await prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "LeaderboardScore"`;
  return r?.n ?? 0;
}

/** The top `limit` artists. Used by the weekly reward run. */
export async function getLeaderboardTop(limit: number): Promise<LeaderRow[]> {
  await ensureFresh();
  const rows = await prisma.$queryRaw<ScoreRow[]>`
    SELECT "userId", "stageName", "countryCode", "genres",
           "totalXp", "avgQuiz", "avgAssignment", "streak", "composite"
    FROM "LeaderboardScore"
    ORDER BY "composite" DESC, "totalXp" DESC, "userId" ASC
    LIMIT ${lit(Math.max(0, Math.trunc(limit) || 0))}
  `;
  return rows.map((r, i) => toLeaderRow(r, i + 1));
}

/** The signed-in artist's own row, with their global rank. */
export async function getMyRow(userId: string): Promise<LeaderRow | null> {
  await ensureFresh();
  const row = await prisma.leaderboardScore.findUnique({ where: { userId } });
  if (!row) return null;
  const rank = await rankWithin("global", userId);
  // Null only if the row went away between the two statements (the artist was
  // suspended mid-request). Reporting no row is truer than inventing a rank.
  if (rank === null) return null;
  return toLeaderRow(
    {
      userId: row.userId,
      stageName: row.stageName,
      countryCode: row.countryCode,
      genres: row.genres,
      totalXp: row.totalXp,
      avgQuiz: row.avgQuiz,
      avgAssignment: row.avgAssignment,
      streak: row.streak,
      composite: row.composite,
    },
    rank,
  );
}

/**
 * "How many artists are above me, plus one." Null when the artist has no row
 * in that scope at all.
 *
 * The composite deliberately never leaves the database. Reading it into JS and
 * sending it back as a parameter does not round-trip exactly — the value
 * Postgres compares against can land just below the one it stored, the artist's
 * own row then satisfies `composite > $1`, and the rank comes back one too
 * high. The staging run caught exactly that: `getUserRanks` said 3 where the
 * page's own ordering said 2. So the comparison is row-to-row inside one
 * statement, against the same stored bits the ORDER BY sorts on.
 *
 * The tie-break is the same total order the page sorts by — composite desc,
 * then XP desc, then userId ascending — so a page position and this count
 * cannot disagree. (`userId <` uses the database collation where the old code
 * used `localeCompare`; for cuids, which are lowercase alphanumerics, the two
 * agree.)
 */
const ABOVE_ME = Prisma.sql`
  ls."composite" > me."composite"
    OR (ls."composite" = me."composite" AND ls."totalXp" > me."totalXp")
    OR (ls."composite" = me."composite" AND ls."totalXp" = me."totalXp" AND ls."userId" < me."userId")
`;

async function rankWithin(
  scope: LeaderboardScope,
  userId: string,
  value?: string,
): Promise<number | null> {
  // Each of these selects from the "me" row, so it returns no row at all when
  // the artist is not in that scope — which is a different answer from rank 1.
  if (scope === "genre") {
    const [r] = await prisma.$queryRaw<{ n: number }[]>`
      SELECT ((
        SELECT COUNT(*) FROM "LeaderboardScoreGenre" ls
        WHERE ls."genre" = me."genre" AND (${ABOVE_ME})
      ) + 1)::int AS n
      FROM "LeaderboardScoreGenre" me
      WHERE me."userId" = ${userId} AND me."genre" = ${value}
    `;
    return r?.n ?? null;
  }
  if (scope === "country") {
    const [r] = await prisma.$queryRaw<{ n: number }[]>`
      SELECT ((
        SELECT COUNT(*) FROM "LeaderboardScore" ls
        WHERE ls."countryCode" = me."countryCode" AND (${ABOVE_ME})
      ) + 1)::int AS n
      FROM "LeaderboardScore" me
      WHERE me."userId" = ${userId} AND me."countryCode" IS NOT NULL
    `;
    return r?.n ?? null;
  }
  const [r] = await prisma.$queryRaw<{ n: number }[]>`
    SELECT ((
      SELECT COUNT(*) FROM "LeaderboardScore" ls WHERE ${ABOVE_ME}
    ) + 1)::int AS n
    FROM "LeaderboardScore" me
    WHERE me."userId" = ${userId}
  `;
  return r?.n ?? null;
}

/**
 * The three ranks the dashboard shows. Three indexed counts, independent of how
 * many artists exist — this is the call that used to drag in the entire cohort
 * (and, from 32,766 artists, returned 500 instead).
 */
export async function getUserRanks(userId: string) {
  await ensureFresh();
  const me = await prisma.leaderboardScore.findUnique({ where: { userId } });
  if (!me) return null;
  const genres = safeArr(me.genres);
  const primaryGenre = genres[0];

  const [globalRank, countryRank, genreRank] = await Promise.all([
    rankWithin("global", userId),
    me.countryCode ? rankWithin("country", userId, me.countryCode) : Promise.resolve(null),
    primaryGenre ? rankWithin("genre", userId, primaryGenre) : Promise.resolve(null),
  ]);

  // Null here means the row went away between the two statements, the same race
  // getMyRow handles: no ranks at all, rather than a made-up global rank with
  // real country and genre ones beside it.
  if (globalRank === null) return null;

  return {
    globalRank,
    countryRank,
    genreRank,
    composite: me.composite,
    // A null rank means one of two very different things: the artist never set
    // a country/genre, or they set one and aren't placed yet. The dashboard
    // showed "—" for both, so nobody knew there was anything to do.
    hasCountry: !!me.countryCode,
    hasGenre: !!primaryGenre,
  };
}

function safeArr(s?: string | null): string[] {
  try {
    const parsed = s ? JSON.parse(s) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}
