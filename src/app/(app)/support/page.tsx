import Link from "next/link";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader, Chip, EmptyState } from "@/components/ui";
import { categoryLabel, statusLabel } from "@/lib/support";
import { SupportForm } from "./SupportForm";

export const metadata = { title: "Support — Riff" };

/**
 * /support — where an artist contacts the team, and the list of what they have
 * already sent. The list is the reason the reference number is not an
 * email-only artifact: a ticket raised on a phone is still findable a week
 * later from a laptop.
 */
export default async function SupportPage() {
  const session = await requirePageSession();

  const [user, tickets] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.id },
      select: { email: true, profile: { select: { stageName: true } } },
    }),
    prisma.supportTicket.findMany({
      where: { userId: session.id },
      orderBy: { createdAt: "desc" },
      take: 20,
      // No staffNotes: those are the team's working notes, not the artist's.
      select: {
        id: true,
        reference: true,
        category: true,
        subject: true,
        status: true,
        createdAt: true,
      },
    }),
  ]);

  return (
    <main className="max-w-2xl mx-auto px-4 py-8 space-y-6">
      <PageHeader
        title="Support"
        subtitle="Stuck on something? Tell us what is going on and we will pick it up."
      />

      <SupportForm email={user?.email ?? session.email} name={user?.profile?.stageName ?? ""} />

      <section className="card p-5">
        <h2 className="text-sm font-semibold mb-1">Before you write in</h2>
        <p className="text-sm text-[var(--muted)]">
          Billing questions — invoices, plan changes and cancelling — are usually quicker to
          answer yourself on{" "}
          <Link href="/settings/billing" className="text-[var(--accent)] hover:underline">
            Billing
          </Link>
          . Account details and deleting your account live on{" "}
          <Link href="/settings" className="text-[var(--accent)] hover:underline">
            Settings
          </Link>
          .
        </p>
      </section>

      <section>
        <h2 className="text-sm font-semibold mb-3">Your requests</h2>
        {tickets.length === 0 ? (
          <div className="card">
            <EmptyState
              icon="inbox"
              title="You have not raised anything yet."
              hint="Anything you send will appear here with its reference and where it has got to."
            />
          </div>
        ) : (
          <ul className="space-y-3">
            {tickets.map((t) => (
              <li key={t.id} className="card p-4">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{t.subject}</p>
                    <p className="text-xs text-[var(--muted)] mt-0.5">
                      {t.reference} · {categoryLabel(t.category)} ·{" "}
                      {new Date(t.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Chip tone={t.status === "resolved" ? "success" : t.status === "open" ? "brand" : "muted"}>
                    {statusLabel(t.status)}
                  </Chip>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
