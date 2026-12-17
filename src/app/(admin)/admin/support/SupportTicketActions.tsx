"use client";

// Status buttons and working notes for one ticket. Same shape as the
// moderation queue's ReportActions: a PATCH, then router.refresh() so the
// server component re-reads rather than this holding its own copy of the row.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { STATUSES, STAFF_NOTES_MAX } from "@/lib/support";

export function SupportTicketActions({
  id,
  status,
  staffNotes,
}: {
  id: string;
  status: string;
  staffNotes: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState(staffNotes);
  const [savedNotes, setSavedNotes] = useState(staffNotes);

  async function patch(body: { status?: string; staffNotes?: string }) {
    if (loading) return false;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/support/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "Could not save that. Try again.");
        return false;
      }
      return true;
    } catch {
      setError("Could not reach the server. Try again.");
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function move(next: string) {
    if (next === status) return;
    if (await patch({ status: next })) router.refresh();
  }

  async function saveNotes() {
    if (notes === savedNotes) return;
    if (await patch({ staffNotes: notes })) {
      setSavedNotes(notes);
      router.refresh();
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        {STATUSES.map((s) => (
          <button
            key={s.value}
            type="button"
            disabled={loading || s.value === status}
            aria-pressed={s.value === status}
            onClick={() => move(s.value)}
            className={
              s.value === status
                ? "btn btn-primary py-1.5 px-4 text-xs"
                : "btn btn-ghost py-1.5 px-4 text-xs"
            }
          >
            {s.label}
          </button>
        ))}
      </div>

      <div>
        <label htmlFor={`notes-${id}`} className="block text-xs text-[var(--muted)] mb-1">
          Internal notes — never shown to the artist
        </label>
        <textarea
          id={`notes-${id}`}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={saveNotes}
          maxLength={STAFF_NOTES_MAX}
          rows={2}
          disabled={loading}
          placeholder="What you checked, what you replied, who is picking it up."
          className="field w-full resize-y text-sm"
        />
        <div className="flex items-center justify-between gap-3 mt-1">
          <span className="text-xs text-[var(--muted)]">
            {notes === savedNotes ? "Saved" : "Unsaved — click away to save"}
          </span>
          {notes !== savedNotes && (
            <button
              type="button"
              className="text-xs font-semibold text-[var(--accent)] hover:underline"
              disabled={loading}
              onClick={saveNotes}
            >
              Save notes
            </button>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs text-[var(--brand-2)]">
          {error}
        </p>
      )}
    </div>
  );
}
