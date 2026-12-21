import { prisma } from "@/lib/prisma";
import { PageHeader, EmptyState, Chip, StatCard } from "@/components/ui";
import { STATUSES, categoryLabel, statusLabel, slaState, slaLabel, hoursWaiting } from "@/lib/support";
import { SupportTicketActions } from "./SupportTicketActions";
import { mailtoHref } from "@/lib/safe-url";

export const metadata = { title: "Support — Riff admin" };

/**
 * The team's support inbox: every request raised from /support on the web or
 * the Support screen in the app, newest first, worked in place.
 *
 * The row is the record. Email notification is a convenience on top of it, so
 * this page is still the whole feature when SMTP is down or not configured.
 */
export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  // Opens on the queue that needs work rather than on everything ever sent.
  const filter = status ?? "open";

  const [tickets, counts] = await Promise.all([
    prisma.supportTicket.findMany({
      where: filter === "all" ? {} : { status: filter },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.supportTicket.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const countFor = (value: string) =>
    counts.find((c) => c.status === value)?._count._all ?? 0;
  const total = counts.reduce((sum, c) => sum + c._count._all, 0);

  const tabs = [{ key: "all", label: "All" }, ...STATUSES.map((s) => ({ key: s.value, label: s.label }))];

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Support"
        subtitle="Requests from artists, raised on the web or in the app."
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
        <StatCard value={countFor("open")} label="Open" icon="inbox" />
        <StatCard value={countFor("in_progress")} label="In progress" icon="clipboard" />
        <StatCard value={total} label="All time" icon="chat" />
      </div>

      <div className="flex gap-1 mb-5 overflow-x-auto">
        {tabs.map((t) => (
          <a
            key={t.key}
            href={`/admin/support?status=${t.key}`}
            className={`pill ${filter === t.key ? "pill-active" : ""}`}
          >
            {t.label}
            {t.key !== "all" && ` (${countFor(t.key)})`}
          </a>
        ))}
      </div>

      {tickets.length === 0 ? (
        <EmptyState
          icon="inbox"
          title="Nothing in this queue."
          hint={
            filter === "open"
              ? "No open support requests. Switch to All to see everything that has come in."
              : "No requests match this filter."
          }
        />
      ) : (
        <div className="space-y-4">
          {tickets.map((t) => {
            // Written by our own route as JSON, but a parse failure must not
            // take the page down — show the ticket without its context instead.
            let meta: Record<string, unknown> = {};
            try {
              const parsed = JSON.parse(t.meta) as unknown;
              if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                meta = parsed as Record<string, unknown>;
              }
            } catch {
              meta = {};
            }
            const context = Object.entries(meta)
              .filter(([k, v]) => k !== "userAgent" && v !== undefined && v !== null && v !== "")
              .map(([k, v]) => `${k}: ${String(v)}`);

            const sla = slaState(t);
            const waiting = hoursWaiting(t);

            return (
              <article key={t.id} className="card p-5">
                <header className="flex items-start justify-between gap-3 flex-wrap mb-3">
                  <div className="min-w-0">
                    <h2 className="font-semibold truncate">{t.subject}</h2>
                    <div className="text-xs text-[var(--muted)] mt-0.5 break-all">
                      {t.name ? `${t.name} · ` : ""}
                      <a href={mailtoHref(t.email, `Re: [${t.reference}] ${t.subject}`)} className="text-[var(--accent)] hover:underline">
                        {t.email}
                      </a>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                    <Chip tone={t.status === "resolved" ? "success" : t.status === "open" ? "brand" : "muted"}>
                      {statusLabel(t.status)}
                    </Chip>
                    {/* Response SLA. Shown only when there is something to act
                        on, so a healthy queue stays quiet. */}
                    {sla === "overdue" || sla === "due-soon" ? (
                      <Chip tone={sla === "overdue" ? "danger" : "warning"}>
                        {slaLabel(sla, waiting)}
                      </Chip>
                    ) : null}
                    <Chip>{categoryLabel(t.category)}</Chip>
                  </div>
                </header>

                <div className="text-xs text-[var(--muted)] mb-3 flex flex-wrap gap-x-3 gap-y-1">
                  <span className="font-mono">{t.reference}</span>
                  <span>{new Date(t.createdAt).toLocaleString()}</span>
                  {context.map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                  {t.userId ? (
                    <span className="font-mono break-all">user {t.userId}</span>
                  ) : (
                    <span>account deleted</span>
                  )}
                </div>

                <div className="text-sm whitespace-pre-wrap bg-[var(--surface-2)] border border-[var(--border)] rounded-lg px-3 py-2.5 mb-4">
                  {t.message}
                </div>

                <SupportTicketActions id={t.id} status={t.status} staffNotes={t.staffNotes} />
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
