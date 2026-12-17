-- Pre-computed leaderboard scores, plus the two per-user indexes the scoring
-- query needs.
--
-- Why: the 3 December 2026 load test found the leaderboard was derived on every
-- read by loading every active artist, with all of their quiz attempts,
-- submissions and lesson progress, into memory. That cost 2.8 s / 1.1 GB at
-- 10,000 artists and failed outright from 32,766 (Postgres allows at most
-- 32,767 bind variables in one statement), so /dashboard and /leaderboard
-- returned 500 to every user, web and mobile, even with no traffic.
--
-- Additive: three new tables and three new indexes. No existing column or
-- constraint is altered, so rolling back is DROP TABLE plus DROP INDEX.
--
-- The CREATE INDEX statements take a brief write lock on QuizAttempt and
-- Submission. At riff's current size that is milliseconds. On a much larger
-- table, run them by hand as CREATE INDEX CONCURRENTLY first (that cannot run
-- inside the transaction Prisma wraps a migration in) and then mark this
-- migration applied.

-- CreateIndex
-- Every per-artist lookup filtered on userId with no index to use.
CREATE INDEX "QuizAttempt_userId_idx" ON "QuizAttempt"("userId");

-- CreateIndex
CREATE INDEX "Submission_userId_idx" ON "Submission"("userId");

-- CreateIndex
-- Covers "this artist's reviewed submissions", which scoring and the
-- milestones both ask for.
CREATE INDEX "Submission_userId_status_idx" ON "Submission"("userId", "status");

-- CreateTable
CREATE TABLE "LeaderboardScore" (
    "userId" TEXT NOT NULL,
    "stageName" TEXT NOT NULL DEFAULT '',
    "countryCode" TEXT,
    "genres" TEXT NOT NULL DEFAULT '[]',
    "totalXp" INTEGER NOT NULL DEFAULT 0,
    "avgQuiz" INTEGER NOT NULL DEFAULT 0,
    "avgAssignment" INTEGER NOT NULL DEFAULT 0,
    "streak" INTEGER NOT NULL DEFAULT 0,
    "completedLessons" INTEGER NOT NULL DEFAULT 0,
    "composite" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaderboardScore_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "LeaderboardScoreGenre" (
    "userId" TEXT NOT NULL,
    "genre" TEXT NOT NULL,
    "composite" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalXp" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "LeaderboardScoreGenre_pkey" PRIMARY KEY ("userId", "genre")
);

-- CreateTable
CREATE TABLE "LeaderboardStats" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "maxXp" INTEGER NOT NULL DEFAULT 1,
    "maxSpeed" INTEGER NOT NULL DEFAULT 1,
    "maxStreak" INTEGER NOT NULL DEFAULT 1,
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaderboardStats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
-- The ranking order in full: composite desc, XP desc, userId asc. Carrying all
-- three makes both "how many artists are above me" and "the next 50 rows"
-- index-only.
CREATE INDEX "LeaderboardScore_composite_totalXp_userId_idx" ON "LeaderboardScore"("composite" DESC, "totalXp" DESC, "userId");

-- CreateIndex
CREATE INDEX "LeaderboardScore_countryCode_composite_totalXp_userId_idx" ON "LeaderboardScore"("countryCode", "composite" DESC, "totalXp" DESC, "userId");

-- CreateIndex
CREATE INDEX "LeaderboardScoreGenre_genre_composite_totalXp_userId_idx" ON "LeaderboardScoreGenre"("genre", "composite" DESC, "totalXp" DESC, "userId");

-- AddForeignKey
ALTER TABLE "LeaderboardScore" ADD CONSTRAINT "LeaderboardScore_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaderboardScoreGenre" ADD CONSTRAINT "LeaderboardScoreGenre_userId_fkey" FOREIGN KEY ("userId") REFERENCES "LeaderboardScore"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill, so the board is correct the moment this deploys instead of filling
-- in as artists next earn XP. These are the same four statements
-- refreshLeaderboard() runs in src/lib/leaderboard.ts; keep them in step.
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
WHERE u."role" = 'artist' AND u."status" = 'active';

-- Cohort maxima for the min-max normalisation. GREATEST(..., 1) keeps the
-- divisor positive, exactly as Math.max(1, ...) did.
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
    "updatedAt" = EXCLUDED."updatedAt";

-- composite = 0.40*xp + 0.20*quiz + 0.20*assignment + 0.10*speed + 0.10*streak,
-- each term min-max normalised. Same weights and same LEAST(1, x) clamp the
-- JavaScript used.
UPDATE "LeaderboardScore" ls SET "composite" =
    0.40 * LEAST(1, ls."totalXp"::double precision / st."maxXp")
  + 0.20 * (ls."avgQuiz"::double precision / 100)
  + 0.20 * (ls."avgAssignment"::double precision / 100)
  + 0.10 * LEAST(1, ls."completedLessons"::double precision / st."maxSpeed")
  + 0.10 * LEAST(1, ls."streak"::double precision / st."maxStreak")
FROM "LeaderboardStats" st WHERE st."id" = 'global';

-- One row per (artist, genre). The genres column holds a JSON array of slugs
-- from a fixed list (src/lib/profile-options.ts), so the quoted tokens are the
-- elements. Pulling them with a regex rather than a ::jsonb cast means a
-- malformed value yields no genres instead of failing the whole statement.
INSERT INTO "LeaderboardScoreGenre" ("userId", "genre", "composite", "totalXp")
SELECT ls."userId", g."genre", ls."composite", ls."totalXp"
FROM "LeaderboardScore" ls
CROSS JOIN LATERAL (
    SELECT DISTINCT m."parts"[1] AS "genre"
    FROM REGEXP_MATCHES(ls."genres", '"([^"]+)"', 'g') AS m("parts")
) g
ON CONFLICT ("userId", "genre") DO UPDATE SET
    "composite" = EXCLUDED."composite",
    "totalXp" = EXCLUDED."totalXp";
