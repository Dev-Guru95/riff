import Link from "next/link";
import { headers } from "next/headers";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCommunityStatus } from "@/lib/community";
import { resolveCoachAccess } from "@/lib/coach-access";
import { CoachChat } from "./CoachChat";

// AI Coach is a community-gated Pro feature: available once the artist joins the
// Skool community. Non-members see a locked state here rather than being
// redirected — a redirect to /community lit up the wrong sidebar item and read
// as a broken link.
export default async function CoachPage() {
  const session = await requirePageSession();
  // Either route in is enough: verified Skool membership, or an active Whop Pro
  // entitlement for someone who came in through the Whop hub. This is the same
  // check the API routes make — the page never decides access on its own.
  const access = await resolveCoachAccess(session.id, await headers());
  if (!access.allowed) {
    // A Whop member without Pro gets told to upgrade on Whop. Sending them to
    // Skool would be useless, and selling them Riff Pro would charge twice.
    if (access.reason === "needs-pro") return <CoachNeedsPro fromWhop={access.fromWhop} />;
    const status = await getCommunityStatus(session.id);
    return <CoachLocked pending={status === "pending"} />;
  }

  // Use the most recent thread, or create one.
  let thread = await prisma.coachThread.findFirst({
    where: { userId: session.id },
    orderBy: { createdAt: "desc" },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!thread) {
    const created = await prisma.coachThread.create({ data: { userId: session.id } });
    thread = { ...created, messages: [] };
  }

  const profile = await prisma.artistProfile.findUnique({ where: { userId: session.id } });

  return (
    <main className="max-w-2xl mx-auto px-4 py-8 flex flex-col h-[calc(100vh-3.5rem)]">
      <header className="mb-4">
        <h1 className="text-2xl font-bold flex items-center gap-2">🤖 AI Artist Coach</h1>
        <p className="text-sm text-[var(--muted)]">
          Personalized to {profile?.stageName ?? "you"} — knows your goals, genre, progress, and audit scores.
        </p>
      </header>
      <CoachChat
        threadId={thread.id}
        initialMessages={thread.messages.map((m) => ({ id: m.id, role: m.role, content: m.content }))}
      />
    </main>
  );
}

function CoachLocked({ pending }: { pending: boolean }) {
  return (
    <main className="max-w-xl mx-auto px-4 py-16 text-center">
      <div className="text-5xl mb-3">🔒</div>
      <h1 className="text-2xl font-bold">AI Artist Coach</h1>
      {/* Wording matches /community exactly: joining Skool is step one, and an
          admin verifying you is what actually unlocks this. The two pages used
          to describe the same gate differently, which read as a bug. */}
      <p className="text-[var(--muted)] mt-2">
        A coach that knows your goals, genre, progress and audit scores. It unlocks once you join the
        SoundRig community on Skool and our team verifies your membership.
      </p>
      {pending ? (
        <p className="text-sm mt-6">
          ⏳ <strong>Pending verification.</strong> We&apos;re checking your Skool membership — usually within
          24 hours. Your coach unlocks automatically once you&apos;re approved, and we&apos;ll notify you.
        </p>
      ) : (
        <>
          <Link href="/community" className="btn btn-primary mt-6 inline-block">
            Join the community to unlock
          </Link>
          <p className="text-xs text-[var(--muted)] mt-3">
            Already a Skool member? <Link href="/community" className="text-[var(--accent)] underline">Request verification</Link>.
          </p>
        </>
      )}
    </main>
  );
}

function CoachNeedsPro({ fromWhop }: { fromWhop: boolean }) {
  // Two audiences, two destinations. A Whop member's subscription already covers
  // this, so they upgrade on Whop; sending them to Riff's checkout would charge
  // them twice. Everyone else upgrades on Riff.
  const href = fromWhop ? process.env.WHOP_UPGRADE_URL : "/pricing";
  return (
    <main className="max-w-xl mx-auto px-4 py-16 text-center">
      <div className="text-5xl mb-3">⭐</div>
      <h1 className="text-2xl font-bold">RIFF AI is a Pro feature</h1>
      <p className="text-[var(--muted)] mt-2">
        A coach that knows your goals, genre, progress and audit scores, and answers as if it has
        read every one of them. It unlocks on Pro.
      </p>
      {href ? (
        <Link href={href} className="btn btn-primary mt-6 inline-block">
          {fromWhop ? "Upgrade to Pro" : "See plans"}
        </Link>
      ) : (
        <p className="text-sm mt-6">Upgrade to Pro and this unlocks automatically.</p>
      )}
      <p className="text-xs text-[var(--muted)] mt-3">
        Already in the SoundRig community on Skool?{" "}
        <Link href="/community" className="text-[var(--accent)] underline">
          Get verified
        </Link>{" "}
        to unlock it that way instead.
      </p>
    </main>
  );
}
