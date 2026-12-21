"use client";

import { useState } from "react";
import { Chip } from "@/components/ui";

export type AffiliateRow = {
  id: string; code: string; status: string; email: string; createdAt: string;
  clicks: number; referrals: number;
  pendingCents: number; approvedCents: number; paidCents: number;
};
export type CommissionRow = {
  id: string; amountCents: number; basisCents: number; currency: string; status: string;
  createdAt: string; hasPayout: boolean; affiliateCode: string; affiliateEmail: string;
};

const money = (c: number, cur = "usd") =>
  new Intl.NumberFormat(undefined, { style: "currency", currency: cur.toUpperCase() }).format(c / 100);

async function api(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

export function AffiliatesClient({
  affiliates, commissions,
}: { affiliates: AffiliateRow[]; commissions: CommissionRow[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(url: string, body: unknown, key: string) {
    setBusy(key);
    setError(null);
    const { ok, data } = await api(url, body);
    setBusy(null);
    if (!ok) {
      setError(typeof data.error === "string" ? data.error : "That action failed.");
      return;
    }
    window.location.reload();
  }

  return (
    <>
      {error ? <p className="text-sm text-[var(--brand-2)] mb-4">{error}</p> : null}

      <section className="mb-10">
        <h2 className="font-semibold mb-3">Affiliates</h2>
        <div className="grid gap-2">
          {affiliates.map((a) => (
            <div key={a.id} className="card p-4 flex items-start justify-between gap-4 flex-wrap">
              <div className="min-w-0">
                <p className="font-medium">{a.email}</p>
                <p className="text-xs text-[var(--muted)]">
                  <code>{a.code}</code> · {a.clicks} unique clicks · {a.referrals} registrations
                </p>
                <p className="text-xs text-[var(--muted)] mt-1">
                  pending {money(a.pendingCents)} · approved {money(a.approvedCents)} · paid {money(a.paidCents)}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Chip tone={a.status === "active" ? "success" : "danger"}>{a.status}</Chip>
                <button
                  className="btn btn-ghost text-xs"
                  disabled={busy === a.id}
                  onClick={() =>
                    act(`/api/admin/affiliates/${a.id}`, { action: a.status === "active" ? "suspend" : "activate" }, a.id)
                  }
                >
                  {a.status === "active" ? "Suspend" : "Reactivate"}
                </button>
                <button
                  className="btn btn-ghost text-xs"
                  disabled={busy === `${a.id}-payout` || a.approvedCents === 0}
                  onClick={() => {
                    if (window.confirm(`Create a payout for ${money(a.approvedCents)} to ${a.email}?`)) {
                      act(`/api/admin/affiliates/${a.id}`, { action: "create_payout" }, `${a.id}-payout`);
                    }
                  }}
                >
                  Create payout
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="font-semibold mb-3">Commissions awaiting action</h2>
        {commissions.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Nothing to review.</p>
        ) : (
          <div className="grid gap-2">
            {commissions.map((c) => (
              <div key={c.id} className="card p-4 flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <p className="font-medium">
                    {money(c.amountCents, c.currency)}{" "}
                    <span className="text-xs text-[var(--muted)]">
                      (30% of {money(c.basisCents, c.currency)} collected)
                    </span>
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {c.affiliateEmail} · <code>{c.affiliateCode}</code> ·{" "}
                    {new Date(c.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Chip tone={c.status === "approved" ? "brand" : "warning"}>{c.status}</Chip>
                  {c.status === "pending" ? (
                    <>
                      <button
                        className="btn btn-ghost text-xs"
                        disabled={busy === c.id}
                        onClick={() => act(`/api/admin/commissions/${c.id}`, { action: "approve" }, c.id)}
                      >
                        Approve
                      </button>
                      <button
                        className="btn btn-ghost text-xs"
                        disabled={busy === c.id}
                        onClick={() => act(`/api/admin/commissions/${c.id}`, { action: "reject" }, c.id)}
                      >
                        Reject
                      </button>
                    </>
                  ) : (
                    <button
                      className="btn btn-ghost text-xs"
                      disabled={busy === c.id || !c.hasPayout}
                      title={c.hasPayout ? "" : "Add it to a payout first"}
                      onClick={() => act(`/api/admin/commissions/${c.id}`, { action: "mark_paid" }, c.id)}
                    >
                      Mark paid
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
