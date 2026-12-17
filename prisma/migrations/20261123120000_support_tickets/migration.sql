-- Support requests raised from /support (web) or the mobile Support screen,
-- read and worked by staff in /admin/support.
--
-- Purely additive: one new table plus its indexes. No existing table, column or
-- constraint is touched, so deploying this cannot affect anything already live
-- and rolling it back is a single DROP TABLE.
CREATE TABLE "SupportTicket" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'other',
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "staffNotes" TEXT NOT NULL DEFAULT '',
    "meta" TEXT NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- The reference is quoted back to the artist and used in the email subject, so
-- it has to be unique before it can be used to find the row.
CREATE UNIQUE INDEX "SupportTicket_reference_key" ON "SupportTicket"("reference");

-- /admin/support is "open tickets, newest first", which is this index exactly.
CREATE INDEX "SupportTicket_status_createdAt_idx" ON "SupportTicket"("status", "createdAt");

-- "my tickets" on /support, and the per-user lookup when staff open a ticket.
CREATE INDEX "SupportTicket_userId_idx" ON "SupportTicket"("userId");

-- The unfiltered newest-first admin list.
CREATE INDEX "SupportTicket_createdAt_idx" ON "SupportTicket"("createdAt");

-- SET NULL, not CASCADE: an artist may delete their account while a ticket is
-- still open and the team still needs the thread. The name and email are copied
-- onto the row at submit time so it stays readable once the user is gone.
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
