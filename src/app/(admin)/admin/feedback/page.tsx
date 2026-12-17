import Link from "next/link";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { PageHeader, EmptyState, StatCard, Chip } from "@/components/ui";
import { PrintButton } from "@/components/PrintButton";
import { ShareLink } from "./ShareLink";
import {
  SECTIONS,
  answerToText,
  averageRating,
  type Answers,
} from "@/lib/feedback-form";
import { mailtoHref } from "@/lib/safe-url";

export const metadata = { title: "Team feedback — Riff admin" };

/**
 * Responses to the form at /feedback, newest first. Read-only on purpose: this
 * is a mailbox, not a reporting tool. Export is a CSV (for a spreadsheet) or
 * the print dialog (for a PDF of everything on this page).
 */
export default async function AdminFeedbackPage() {
  // Built from the request rather than from a configured base URL, so the link
  // shown is whichever domain this admin is already signed in on.
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const formUrl = `${proto}://${host}/feedback`;

  const rows = await prisma.projectFeedback.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  const responses = rows.map((r) => {
    // Written by our own route as JSON, but a parse failure must not take the
    // page down — show the response with no answers rather than a 500.
    let answers: Answers = {};
    try {
      const parsed = JSON.parse(r.answers) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) answers = parsed as Answers;
    } catch {
      answers = {};
    }
    return { ...r, answers, avg: averageRating(answers) };
  });

  const rated = responses.map((r) => r.avg).filter((a): a is number => a !== null);
  const overall = rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null;

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Team feedback"
        subtitle="Responses to the review form at /feedback."
        action={
          <div className="flex items-center gap-2 print-hide">
            <Link href="/api/admin/feedback/export" className="btn btn-ghost" prefetch={false}>
              Export CSV
            </Link>
            <PrintButton />
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
        <StatCard value={responses.length} label="Responses" icon="inbox" />
        <StatCard
          value={overall === null ? "—" : `${overall.toFixed(1)} / 5`}
          label="Average of all ratings"
          icon="trophy"
        />
        <StatCard
          value={responses[0] ? new Date(responses[0].createdAt).toLocaleDateString() : "—"}
          label="Most recent"
          icon="calendar"
        />
      </div>

      <ShareLink url={formUrl} />

      {responses.length === 0 ? (
        <EmptyState
          icon="inbox"
          title="No feedback yet."
          hint="Share the /feedback link with your team and their responses will land here."
          action={
            <Link href="/feedback" className="btn btn-primary">
              Open the form
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {responses.map((r) => (
            <article key={r.id} className="card p-5 break-inside-avoid">
              <header className="flex items-start justify-between gap-3 flex-wrap mb-4">
                <div className="min-w-0">
                  <div className="font-semibold truncate">{r.name}</div>
                  {r.email && (
                    <a
                      href={mailtoHref(r.email)}
                      className="text-xs text-[var(--accent)] hover:underline break-all"
                    >
                      {r.email}
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {r.avg !== null && <Chip tone="brand">{r.avg.toFixed(1)} / 5 avg</Chip>}
                  <span className="text-xs text-[var(--muted)]">
                    {new Date(r.createdAt).toLocaleString()}
                  </span>
                </div>
              </header>

              <dl className="space-y-3">
                {SECTIONS.flatMap((s) => s.questions)
                  .filter((q) => r.answers[q.key] !== undefined)
                  .map((q) => (
                    <div key={q.key}>
                      <dt className="text-xs text-[var(--muted)]">{q.label}</dt>
                      <dd className="text-sm mt-0.5 whitespace-pre-wrap">
                        {q.type === "rating"
                          ? `${answerToText(r.answers[q.key])} / 5`
                          : answerToText(r.answers[q.key])}
                      </dd>
                    </div>
                  ))}
              </dl>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
