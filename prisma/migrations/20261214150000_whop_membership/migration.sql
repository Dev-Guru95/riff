-- Whop membership: a second, independent route to the gated features, for members
-- who arrive through the Whop hub rather than Skool.
--
-- Nothing here is set by hand. Unlike "skoolMember", which an admin ticks, these
-- columns cache what Whop itself said about the user, so a cancelled, refunded or
-- lapsed Whop subscription stops granting access once the cache goes stale.
ALTER TABLE "User" ADD COLUMN     "whopUserId" TEXT,
ADD COLUMN     "whopAccessLevel" TEXT,
ADD COLUMN     "whopCheckedAt" TIMESTAMP(3);

-- One Riff account per Whop account. Without this, two Riff users could claim the
-- same Whop membership and share one subscription between them.
CREATE UNIQUE INDEX "User_whopUserId_key" ON "User"("whopUserId");
