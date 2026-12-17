"use client";

// The support request form. Three inputs, because everything else the team
// needs — name, email, user id, plan, platform, timestamp — is already on the
// account and is read server-side in /api/support. Asking a signed-in artist to
// retype their own email would only let the two disagree.

import { useState } from "react";
import { CATEGORIES, MESSAGE_MAX, MESSAGE_MIN, SUBJECT_MAX, SUBJECT_MIN } from "@/lib/support";
import { Chip } from "@/components/ui";

type Sent = { reference: string };

export function SupportForm({ email, name }: { email: string; name: string }) {
  const [category, setCategory] = useState<string>(CATEGORIES[0].value);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);

  const hint = CATEGORIES.find((c) => c.value === category)?.hint;
  const subjectOk = subject.trim().length >= SUBJECT_MIN;
  const messageOk = message.trim().length >= MESSAGE_MIN;
  const ready = subjectOk && messageOk && !sending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // The guard the disabled button cannot give us: Enter in a text input
    // submits the form even while a request is already in flight, which is how
    // a double ticket gets raised.
    if (sending || !ready) return;
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ category, subject: subject.trim(), message: message.trim() }),
      });
      const data = (await res.json().catch(() => null)) as
        | { reference?: string; error?: string }
        | null;
      if (!res.ok || !data?.reference) {
        setError(
          data?.error ??
            (res.status === 429
              ? "That is a few requests in a short time. Please wait a little and try again."
              : "We could not send that. Please try again."),
        );
        return;
      }
      setSent({ reference: data.reference });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="card p-6 sm:p-8 text-center">
        <h2 className="text-lg font-bold">Your request is in.</h2>
        <p className="text-sm text-[var(--muted)] mt-2">
          The team has it and will reply to <span className="text-[var(--foreground)]">{email}</span>.
        </p>
        <p className="text-sm text-[var(--muted)] mt-4">
          Your reference is{" "}
          <span className="font-semibold text-[var(--foreground)]">{sent.reference}</span> — quote it
          if you write in again. It is also saved below under your requests.
        </p>
        <div className="mt-6">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setSent(null);
              setSubject("");
              setMessage("");
              setCategory(CATEGORIES[0].value);
            }}
          >
            Raise another request
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="card p-5 sm:p-6 space-y-4">
      {/* Shown, not asked for: it tells the artist which address a reply lands
          at without making them type an address we already hold. */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <span className="block text-sm font-medium">Replying to</span>
          <p className="text-sm text-[var(--muted)] truncate">
            {name ? `${name} · ` : ""}
            {email}
          </p>
        </div>
        <Chip tone="muted">From your account</Chip>
      </div>

      <div>
        <label htmlFor="support-category" className="block text-sm font-medium mb-1">
          What is this about?
        </label>
        <select
          id="support-category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          disabled={sending}
          className="field w-full"
        >
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        {hint && <p className="text-xs text-[var(--muted)] mt-1">{hint}</p>}
      </div>

      <div>
        <label htmlFor="support-subject" className="block text-sm font-medium mb-1">
          Subject
        </label>
        <input
          id="support-subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          maxLength={SUBJECT_MAX}
          disabled={sending}
          required
          placeholder="One line on what is happening"
          className="field w-full"
        />
      </div>

      <div>
        <label htmlFor="support-message" className="block text-sm font-medium mb-1">
          Tell us what is going on
        </label>
        <textarea
          id="support-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={MESSAGE_MAX}
          disabled={sending}
          required
          rows={7}
          placeholder="What you were doing, what you expected, and what happened instead. If it is about one page or screen, tell us which."
          className="field w-full resize-y"
        />
        <div className="flex items-center justify-between gap-3 mt-1">
          <p className="text-xs text-[var(--muted)]">
            {messageOk
              ? "Thanks — that is enough to work with."
              : `A little more detail, please (${MESSAGE_MIN - message.trim().length} characters to go).`}
          </p>
          <p className="text-xs text-[var(--muted)] shrink-0 tabular-nums">
            {message.length} / {MESSAGE_MAX}
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-[var(--brand-2)]">
          {error}
        </p>
      )}

      <div className="flex items-center gap-3 flex-wrap">
        <button type="submit" className="btn btn-primary" disabled={!ready}>
          {sending ? "Sending…" : "Send request"}
        </button>
        <p className="text-xs text-[var(--muted)]">We aim to reply within two working days.</p>
      </div>
    </form>
  );
}
