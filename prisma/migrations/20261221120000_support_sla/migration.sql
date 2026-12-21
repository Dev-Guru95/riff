-- Support SLA: record when staff first answered a ticket.
--
-- Nullable and with no default, so every existing row keeps a NULL and is
-- judged by the same rule as a new one. No existing data is rewritten.
ALTER TABLE "SupportTicket" ADD COLUMN "firstRespondedAt" TIMESTAMP(3);

-- Overdue queue: unanswered tickets, oldest first.
CREATE INDEX "SupportTicket_firstRespondedAt_createdAt_idx"
  ON "SupportTicket"("firstRespondedAt", "createdAt");
