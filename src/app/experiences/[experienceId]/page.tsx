import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import { resolveCoachAccess } from "@/lib/coach-access";

/**
 * The entry point Whop renders.
 *
 * A Whop app is loaded in an iframe at `{Base URL}/experiences/{experienceId}`,
 * and Whop attaches its signed `x-whop-user-token` to that request. This route
 * exists so the member lands somewhere that knows how to read it.
 *
 * Access is checked against the experience itself rather than the configured Pro
 * product, because the experience is what the member either bought or did not.
 *
 * Whop knows who the member is; Riff does not. The Coach is personal — it reads
 * the artist's goals, genre and audit scores — so a Riff account is still needed,
 * and an unauthenticated visitor is sent to log in. Logging in once links the two
 * accounts, after which this route is a straight pass-through.
 */
export default async function WhopExperiencePage({
  params,
}: {
  params: Promise<{ experienceId: string }>;
}) {
  const { experienceId } = await params;
  const session = await getSession();

  if (!session) {
    // Come back here after logging in, so the member is not dumped on a
    // dashboard with no idea why.
    redirect(`/login?next=${encodeURIComponent(`/experiences/${experienceId}`)}`);
  }

  const access = await resolveCoachAccess(session.id, await headers(), experienceId);

  // Entitled: hand them to the Coach itself. /coach re-runs this same check, so
  // this redirect is a convenience and never the thing granting access.
  if (access.allowed) redirect("/coach");

  return <ExperienceLocked reason={access.reason} />;
}

function ExperienceLocked({ reason }: { reason: string }) {
  const needsPro = reason === "needs-pro";
  const upgradeUrl = process.env.WHOP_UPGRADE_URL;

  return (
    <main className="max-w-xl mx-auto px-4 py-16 text-center">
      <div className="text-5xl mb-3">{needsPro ? "⭐" : "🔒"}</div>
      <h1 className="text-2xl font-bold">
        {needsPro ? "RIFF AI is a Pro benefit" : "RIFF AI is locked"}
      </h1>
      <p className="text-[var(--muted)] mt-2">
        {needsPro
          ? "Your coach knows your goals, genre, progress and audit scores. It unlocks with a Pro membership — nothing extra to buy, your plan covers it."
          : "This coach unlocks for Pro members. If you have just upgraded, give it a moment and reload."}
      </p>
      {needsPro && upgradeUrl ? (
        <a href={upgradeUrl} className="btn btn-primary mt-6 inline-block" rel="noopener noreferrer">
          Upgrade to Pro
        </a>
      ) : null}
    </main>
  );
}
