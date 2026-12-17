import { prisma } from "./prisma";
import { isSkoolMember } from "./community";
import { getPlan } from "./entitlements";
import {
  verifyWhopUserToken,
  checkWhopAccess,
  isWhopConfigured,
  isEntitled,
  isStale,
} from "./whop";

/**
 * Who may use the AI Coach.
 *
 * There are two independent routes in, and either is enough:
 *
 *   Skool  — the original one. An admin verifies a member by hand and the
 *            `skoolMember` flag is set. Unchanged by any of this.
 *   Whop   — for members who arrive inside the Whop hub. Their entitlement comes
 *            from Whop itself, so it follows their subscription: cancel, refund,
 *            charge back or lapse and the next check denies them.
 *
 * `reason` exists so the UI can say something useful rather than one blanket
 * "locked" message. A Whop visitor without Pro should be told to upgrade on
 * Whop; everyone else is told about the community.
 */
export type CoachAccessReason = "ok" | "needs-community" | "needs-pro";

export type CoachAccess = {
  allowed: boolean;
  /** Which route granted it, for logging and for the UI's wording. */
  via: "skool" | "pro" | "whop" | null;
  reason: CoachAccessReason;
  /** True when the request came from inside the Whop iframe at all. */
  fromWhop: boolean;
};

const DENY_COMMUNITY: CoachAccess = {
  allowed: false,
  via: null,
  reason: "needs-community",
  fromWhop: false,
};

/**
 * Resolve Coach access for a signed-in Riff user.
 *
 * `headers` is the incoming request's headers — Whop's token rides on those, and
 * is absent for an ordinary visit to riffartists.com.
 */
export async function resolveCoachAccess(
  userId: string,
  headers: Headers | { get(name: string): string | null },
  // Which Whop resource to check entitlement against. Whop renders the app at
  // /experiences/[experienceId], and that experience is the thing the member
  // does or does not have access to, so that route passes its own id here.
  // Everywhere else falls back to the configured Pro product.
  resourceId?: string,
): Promise<CoachAccess> {
  // The existing route in. Checked first: it costs one indexed read and never
  // touches the network.
  if (await isSkoolMember(userId)) {
    return { allowed: true, via: "skool", reason: "ok", fromWhop: false };
  }

  // A paying Riff artist. This is the plain answer to "who gets the Coach":
  // anyone on a paid plan. getPlan already resolves cancellation, expiry,
  // promo-code plans and the billing-retry grace period, so a lapsed subscriber
  // falls back to free here without any extra bookkeeping.
  if ((await getPlan(userId)) !== "free") {
    return { allowed: true, via: "pro", reason: "ok", fromWhop: false };
  }

  // Not paid and not in Skool: free. Say so rather than talking about the
  // community, which is a different route and not the one being sold.
  const DENY_PRO: CoachAccess = {
    allowed: false,
    via: null,
    reason: "needs-pro",
    fromWhop: false,
  };

  if (!isWhopConfigured()) return DENY_PRO;

  const whopUserId = await verifyWhopUserToken(headers);
  if (!whopUserId) return DENY_PRO;

  // From here on we know the request genuinely came from Whop's iframe, because
  // the token's signature, issuer and audience all checked out.
  const denyPro: CoachAccess = {
    allowed: false,
    via: null,
    reason: "needs-pro",
    fromWhop: true,
  };

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { whopUserId: true, whopAccessLevel: true, whopCheckedAt: true },
  });
  if (!user) return denyPro;

  // A Riff account is tied to one Whop account. If this Riff user is already
  // linked to a different Whop id, something is wrong — refuse rather than
  // quietly move the link, which would let one subscription cover two accounts.
  if (user.whopUserId && user.whopUserId !== whopUserId) return denyPro;

  // A fresh, entitled answer is reused; anything else is re-asked.
  if (user.whopUserId === whopUserId && !isStale(user.whopCheckedAt) && isEntitled(user.whopAccessLevel)) {
    return { allowed: true, via: "whop", reason: "ok", fromWhop: true };
  }

  const level = await checkWhopAccess(whopUserId, resourceId || undefined);

  try {
    await prisma.user.update({
      where: { id: userId },
      data: { whopUserId, whopAccessLevel: level, whopCheckedAt: new Date() },
    });
  } catch {
    // The unique index on whopUserId rejected this: that Whop account is already
    // linked to someone else's Riff account. Deny, and leave both rows alone.
    return denyPro;
  }

  return isEntitled(level)
    ? { allowed: true, via: "whop", reason: "ok", fromWhop: true }
    : denyPro;
}

/** Convenience for call sites that only need a yes/no. */
export async function canUseCoach(
  userId: string,
  headers: Headers | { get(name: string): string | null },
): Promise<boolean> {
  return (await resolveCoachAccess(userId, headers)).allowed;
}

/**
 * The wording and machine-readable reason to hand back on a refusal.
 *
 * Kept here so the API routes, the web page and the Expo app all say the same
 * thing. A member who came in through Whop without Pro is told to upgrade on
 * Whop — telling them to join Skool instead would be useless, and telling them
 * to buy Riff Pro separately would charge them twice for the same thing.
 */
export function coachDenial(access: CoachAccess): { message: string; reason: string } {
  if (access.reason !== "needs-pro") {
    return {
      message: "Join the Skool community to unlock the AI Coach.",
      reason: "community_required",
    };
  }
  // Same refusal, two different places to go. Sending a Whop member to Riff's
  // own checkout would charge them twice for what their membership covers.
  return access.fromWhop
    ? {
        message: "RIFF AI is a Pro member benefit. Upgrade your membership to unlock it.",
        reason: "pro_required",
      }
    : {
        message: "RIFF AI is a Pro feature. Upgrade your plan to unlock it.",
        reason: "pro_required",
      };
}
