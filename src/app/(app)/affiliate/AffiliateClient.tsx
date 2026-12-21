"use client";

import { useState } from "react";
import { Chip, StatCard } from "@/components/ui";
import type { AffiliateStats } from "@/lib/affiliate";

type Commission = {
  id: string; amountCents: number; currency: string; status: string; createdAt: string; note: string;
};
type Payout = {
  id: string; amountCents: number; currency: string; status: string; createdAt: string; paidAt: string | null;
};

const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat(undefined, { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

const TONE: Record<string, "success" | "warning" | "danger" | "muted" | "brand"> = {
  paid: "success", approved: "brand", pending: "warning", rejected: "danger", reversed: "danger",
};

export function AffiliateClient({
  joined, status, link, eligible, stats, commissions, payouts,
}: {
  joined: boolean;
  status: string | null;
  link: string | null;
  eligible: boolean;
  stats: AffiliateStats | null;
  commissions: Commission[];
  payouts: Payout[];
}) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/affiliate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Could not join.");
      return;
    }
    window.location.reload();
  }

  async function copy() {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (!joined) {
    return (
      <div className="card p-6 text-center">
        <h2 className="font-semibold mb-2">Join the affiliate programme</h2>
        <p className="text-sm text-[var(--muted)] mb-4">
          You get a unique link. Anyone who signs up through it gets a discount, and you earn on
          what they pay.
        </p>
        <button className="btn btn-primary" onClick={join} disabled={busy || !eligible}>
          {busy ? "Joining…" : "Get my referral link"}
        </button>
        {error ? <p className="text-sm text-[var(--brand-2)] mt-3">{error}</p> : null}
      </div>
    );
  }

  return (
    <>
      {status === "suspended" ? (
        <div className="card p-4 mb-6 border-[var(--brand-2)]">
          <p className="text-sm">
            Your affiliate account is suspended, so new referrals will not earn. Commissions you
            have already earned are unaffected. Contact support if this is unexpected.
          </p>
        </div>
      ) : null}

      <div className="card p-5 mb-6">
        <h2 className="font-semibold mb-2">Your referral link</h2>
        <div className="flex gap-2 flex-wrap items-center">
          <code className="text-sm bg-[var(--surface-2)] border border-[var(--border)] rounded px-3 py-2 flex-1 min-w-0 overflow-x-auto">
            {link}
          </code>
          <button className="btn btn-ghost text-xs" onClick={copy}>
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      </div>

      {stats ? (
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
          <StatCard label="Unique clicks" value={String(stats.clicks)} />
          <StatCard label="Registrations" value={String(stats.registrations)} />
          <StatCard label="Paying referrals" value={String(stats.payingReferrals)} />
          <StatCard label="Conversion" value={`${Math.round(stats.conversionRate * 100)}%`} />
          <StatCard label="Total earned" value={money(stats.totalEarnedCents, stats.currency)} />
          <StatCard label="Pending" value={money(stats.pendingCents, stats.currency)} />
          <StatCard label="Approved" value={money(stats.approvedCents, stats.currency)} />
          <StatCard label="Paid" value={money(stats.paidCents, stats.currency)} />
        </div>
      ) : null}

      <section className="mb-8">
        <h2 className="font-semibold mb-3">Commission history</h2>
        {commissions.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Nothing yet. Commissions appear once a referral pays.</p>
        ) : (
          <div className="grid gap-2">
            {commissions.map((c) => (
              <div key={c.id} className="card p-4 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <p className="font-medium">{money(c.amountCents, c.currency)}</p>
                  <p className="text-xs text-[var(--muted)]">{new Date(c.createdAt).toLocaleDateString()}</p>
                  {c.note ? <p className="text-xs text-[var(--muted)] mt-1">{c.note}</p> : null}
                </div>
                <Chip tone={TONE[c.status] ?? "muted"}>{c.status}</Chip>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="font-semibold mb-3">Payouts</h2>
        {payouts.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            No payouts yet. Approved commissions are batched into a payout by the team.
          </p>
        ) : (
          <div className="grid gap-2">
            {payouts.map((p) => (
              <div key={p.id} className="card p-4 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <p className="font-medium">{money(p.amountCents, p.currency)}</p>
                  <p className="text-xs text-[var(--muted)]">
                    {p.paidAt ? `Paid ${new Date(p.paidAt).toLocaleDateString()}` : `Raised ${new Date(p.createdAt).toLocaleDateString()}`}
                  </p>
                </div>
                <Chip tone={TONE[p.status] ?? "muted"}>{p.status}</Chip>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
