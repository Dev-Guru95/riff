"use client";

// The team review form. Every question comes from src/lib/feedback-form.ts, so
// this file is only the rendering and the submit behaviour — add a question
// there, not here.
//
// One plain page rather than a wizard: a reviewer can see the whole thing, skip
// what they did not try, and print it. Only a name and the overall rating are
// required, so a two-minute reply is still a useful one.

import { useState } from "react";
import Link from "next/link";
import { SECTIONS, RATING_SCALE, LONG_ANSWER_MAX, type Answers, type Question } from "@/lib/feedback-form";

export function FeedbackForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [answers, setAnswers] = useState<Answers>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  function set(key: string, value: Answers[string] | undefined) {
    setAnswers((prev) => {
      const next = { ...prev };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return next;
    });
  }

  function toggleMulti(key: string, option: string) {
    const current = Array.isArray(answers[key]) ? (answers[key] as string[]) : [];
    const next = current.includes(option) ? current.filter((o) => o !== option) : [...current, option];
    set(key, next.length ? next : undefined);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), answers }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "We couldn't send that. Please try again.");
        return;
      }
      setSent(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="card p-8 text-center">
        <div className="text-3xl mb-3" aria-hidden="true">
          &#9989;
        </div>
        <h1 className="text-xl font-bold">Thank you — that is in.</h1>
        <p className="text-sm text-[var(--muted)] mt-2">
          Your feedback went straight to the team. Nothing else to do.
        </p>
        <div className="flex items-center justify-center gap-2 mt-6 flex-wrap">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setSent(false);
              setAnswers({});
              setEmail("");
            }}
          >
            Send another response
          </button>
          <Link href="/" className="btn btn-primary">
            Back to Riff
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold leading-tight">Riff — team feedback</h1>
        <p className="text-sm text-[var(--muted)] mt-2">
          Riff is a gamified platform that teaches independent artists the business of music —
          structured tracks and lessons, XP and badges, an AI Artist Coach, a career roadmap, a
          social-media audit, weekly missions, community and a creator Studio. Have a look around,
          then tell us what you think.
        </p>
        {/* Screen-only: on a printed sheet the page budget is tighter than this
            reassurance is useful, and the * markers say the same thing. */}
        <p className="text-sm text-[var(--muted)] mt-2 print-hide">
          It takes about five minutes. Skip anything you did not try —{" "}
          <span className="text-[var(--foreground)]">only your name and the first rating are required.</span>
        </p>
      </header>

      <section className="card p-5">
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-sm font-medium">
              Your name <span className="text-[var(--brand-2)]">*</span>
            </span>
            <input
              className="field w-full mt-1.5"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jordan Ellis"
              maxLength={80}
              required
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium">Email</span>
            <input
              className="field w-full mt-1.5"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Optional — only if you want a reply"
              maxLength={160}
            />
          </label>
        </div>
      </section>

      {SECTIONS.map((section) => (
        <section key={section.title} className="card p-5 break-inside-avoid">
          <h2 className="font-semibold">{section.title}</h2>
          {section.blurb && <p className="text-xs text-[var(--muted)] mt-1">{section.blurb}</p>}
          <div className="mt-4 space-y-5">
            {section.questions.map((q) => (
              <Field
                key={q.key}
                q={q}
                value={answers[q.key]}
                onSet={(v) => set(q.key, v)}
                onToggle={(opt) => toggleMulti(q.key, opt)}
              />
            ))}
          </div>
        </section>
      ))}

      {error && (
        <p role="alert" className="text-sm text-[var(--brand-2)]">
          {error}
        </p>
      )}

      <div className="flex items-center gap-2 flex-wrap print-hide">
        <button type="submit" className="btn btn-primary" disabled={sending}>
          {sending ? "Sending…" : "Submit feedback"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
          Save as PDF
        </button>
        <span className="text-xs text-[var(--muted)]">Your answers go only to the Riff team.</span>
      </div>
    </form>
  );
}

/**
 * One question, rendered by type. Radios and checkboxes stay native so that
 * keyboard and screen-reader users get the grouping and arrow-key navigation
 * for free; the visible control is the styled label around the hidden input.
 */
function Field({
  q,
  value,
  onSet,
  onToggle,
}: {
  q: Question;
  value: Answers[string] | undefined;
  onSet: (v: Answers[string] | undefined) => void;
  onToggle: (option: string) => void;
}) {
  const label = (
    <>
      <div className="text-sm font-medium">
        {q.label}
        {q.required && <span className="text-[var(--brand-2)]"> *</span>}
      </div>
      {q.hint && <p className="text-xs text-[var(--muted)] mt-0.5">{q.hint}</p>}
    </>
  );

  if (q.type === "long") {
    const text = typeof value === "string" ? value : "";
    return (
      <label data-qtype="long" className="block break-inside-avoid">
        {label}
        <textarea
          className="field w-full mt-1.5 resize-y"
          rows={3}
          maxLength={LONG_ANSWER_MAX}
          value={text}
          onChange={(e) => onSet(e.target.value || undefined)}
        />
      </label>
    );
  }

  if (q.type === "rating") {
    const picked = typeof value === "number" ? value : null;
    return (
      // data-qtype lets the print rules in globals.css put a rating's label and
      // its buttons on one line without touching the other question types.
      <fieldset data-qtype="rating" className="break-inside-avoid">
        <legend className="contents">{label}</legend>
        <div className="flex items-center gap-2 mt-2 flex-wrap">
          {/* Only the first rating spells the scale out; repeating "1 … 5" beside
              the buttons 1–5 on every row just reads as a stutter. */}
          {q.scaleLow && <span className="text-xs text-[var(--muted)] shrink-0">{q.scaleLow}</span>}
          <div className="flex gap-1.5">
            {RATING_SCALE.map((n) => (
              <label
                key={n}
                className={`w-10 h-10 rounded-full border text-sm font-semibold flex items-center justify-center cursor-pointer transition ${
                  picked === n
                    ? "bg-[var(--brand)] border-[var(--brand)] text-white"
                    : "bg-[var(--surface-2)] border-[var(--border)] text-[var(--muted)] hover:border-[var(--brand)]"
                }`}
              >
                <input
                  type="radio"
                  name={q.key}
                  value={n}
                  checked={picked === n}
                  onChange={() => onSet(n)}
                  required={q.required}
                  className="sr-only"
                />
                {n}
              </label>
            ))}
          </div>
          {q.scaleHigh && <span className="text-xs text-[var(--muted)] shrink-0">{q.scaleHigh}</span>}
          {picked !== null && !q.required && (
            <button
              type="button"
              className="text-xs text-[var(--muted)] underline hover:text-[var(--foreground)] print-hide"
              onClick={() => onSet(undefined)}
            >
              Clear
            </button>
          )}
        </div>
      </fieldset>
    );
  }

  // choice | multi
  const multi = q.type === "multi";
  const selected = Array.isArray(value) ? value : [];
  return (
    <fieldset className="break-inside-avoid">
      <legend className="contents">{label}</legend>
      {/* data-optiongrid is the print hook: on paper every option list goes
          two-up, including the short ones that stay single-column on screen. */}
      <div
        data-optiongrid=""
        className={`mt-2 grid gap-1.5 ${(q.options?.length ?? 0) > 5 ? "sm:grid-cols-2" : ""}`}
      >
        {q.options?.map((option) => {
          const checked = multi ? selected.includes(option) : value === option;
          return (
            <label
              key={option}
              className={`flex items-start gap-2.5 text-sm rounded-lg border px-3 py-2 cursor-pointer transition ${
                checked
                  ? "border-[var(--brand)] bg-[var(--surface-2)]"
                  : "border-[var(--border)] hover:border-[var(--brand)]"
              }`}
            >
              <input
                type={multi ? "checkbox" : "radio"}
                name={q.key}
                value={option}
                checked={checked}
                onChange={() => (multi ? onToggle(option) : onSet(option))}
                required={q.required && !multi}
                className="mt-0.5 accent-[var(--brand)]"
              />
              <span>{option}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
