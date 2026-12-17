-- Team feedback form responses (public route /feedback → /admin/feedback).
CREATE TABLE "ProjectFeedback" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL DEFAULT '',
    "answers" TEXT NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectFeedback_pkey" PRIMARY KEY ("id")
);

-- The admin list is newest-first and unfiltered, so this is the only index it needs.
CREATE INDEX "ProjectFeedback_createdAt_idx" ON "ProjectFeedback"("createdAt");
