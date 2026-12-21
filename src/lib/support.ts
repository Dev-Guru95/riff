// The support feature, defined once and read by five places:
//   - src/app/(app)/support/SupportForm.tsx   renders the form
//   - src/app/api/support/route.ts            validates and stores a request
//   - src/app/(admin)/admin/support/*         triage and status changes
//   - mobile/src/app/(app)/support.tsx        the same form on a phone
//   - src/lib/support.ts                      (here) the email the team gets
//
// The database row is the source of truth. Email is a notification on top of
// it, sent best-effort: Riff only has SMTP configured in production, so a
// ticket raised on staging still has to be stored and workable. A send failure
// is logged and never shown to the artist — their request did go through.

import { randomBytes } from "crypto";
import { APP_URL } from "./stripe";

/** What the artist is writing in about. Drives routing and the admin filter. */
export const CATEGORIES = [
  {
    value: "account",
    label: "Account & login",
    hint: "Signing in, your email address, two-factor, deleting your account.",
  },
  {
    value: "billing",
    label: "Billing & subscription",
    hint: "Payments, invoices, upgrading, cancelling, discount codes.",
  },
  {
    value: "courses",
    label: "Courses & lessons",
    hint: "Tracks, lessons, quizzes, assignments, certificates.",
  },
  {
    value: "studio",
    label: "Studio & projects",
    hint: "Studio tools, project boards, releases, fans, link in bio.",
  },
  {
    value: "bug",
    label: "Something is broken",
    hint: "A page that errors, data that looks wrong, something that will not load.",
  },
  {
    value: "feature",
    label: "Feature request",
    hint: "Something you want Riff to do that it does not do yet.",
  },
  { value: "other", label: "Something else", hint: "Anything that does not fit above." },
] as const;

export type CategoryValue = (typeof CATEGORIES)[number]["value"];

export const CATEGORY_VALUES: readonly string[] = CATEGORIES.map((c) => c.value);

export function isCategory(value: string): value is CategoryValue {
  return CATEGORY_VALUES.includes(value);
}

export function categoryLabel(value: string): string {
  return CATEGORIES.find((c) => c.value === value)?.label ?? "Something else";
}

/** Where a ticket is in the team's queue. Only staff move it. */
export const STATUSES = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
] as const;

export type StatusValue = (typeof STATUSES)[number]["value"];

export const STATUS_VALUES: readonly string[] = STATUSES.map((s) => s.value);

export function isStatus(value: string): value is StatusValue {
  return STATUS_VALUES.includes(value);
}

export function statusLabel(value: string): string {
  return STATUSES.find((s) => s.value === value)?.label ?? value;
}

// Long enough to describe a problem properly, short enough that one pasted
// stack trace cannot fill the column. Mirrored by the form's character counter.
export const SUBJECT_MIN = 3;
export const SUBJECT_MAX = 140;
export const MESSAGE_MIN = 20;
export const MESSAGE_MAX = 4000;
export const STAFF_NOTES_MAX = 4000;

/**
 * Where new-ticket notifications go. Comma-separated, so the two published
 * inboxes are both served without needing a second env var.
 *
 * The default pairs the address already printed in the Privacy policy, the
 * Terms and the account-deletion page (support@soundrig.io) with the mailbox
 * Riff already sends from (team@riffartists.com). SUPPORT_EMAIL overrides both.
 */
export function supportRecipients(): string[] {
  const configured = process.env.SUPPORT_EMAIL ?? "";
  const list = configured ? configured.split(",") : ["support@soundrig.io", "team@riffartists.com"];
  return [...new Set(list.map((a) => a.trim()).filter(Boolean))];
}

// Crockford-ish: no O/0, I/1 or U, so a reference read down the phone or copied
// out of an email cannot come back as a different one.
const REF_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTVWXYZ";

/**
 * A short public handle for a ticket, e.g. RIFF-7K2M9Q.
 *
 * 31^6 is ~887 million, and the column is UNIQUE, so the route retries on the
 * (vanishingly rare) collision rather than trusting this to be unique alone.
 */
export function makeReference(): string {
  const bytes = randomBytes(6);
  let out = "";
  for (const b of bytes) out += REF_ALPHABET[b % REF_ALPHABET.length];
  return `RIFF-${out}`;
}

export type TicketForEmail = {
  reference: string;
  name: string;
  email: string;
  userId: string | null;
  category: string;
  subject: string;
  message: string;
  createdAt: Date;
  meta: Record<string, unknown>;
};

/** Escape a value before it goes into the HTML part of the notification. */
function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** `key: value` lines for the triage context, skipping anything empty. */
function metaPairs(meta: Record<string, unknown>): [string, string][] {
  return Object.entries(meta)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => [k, String(v)]);
}

/**
 * The notification the team receives. The plain-text part carries everything —
 * the HTML is a convenience, not the record.
 *
 * The sending side sets Reply-To to the artist, so hitting reply in the mailbox
 * answers them directly rather than the no-reply sender.
 */
export function supportTicketEmail(ticket: TicketForEmail) {
  const admin = `${APP_URL}/admin/support`;
  const subject = `[${ticket.reference}] ${categoryLabel(ticket.category)} — ${ticket.subject}`;
  const pairs = metaPairs(ticket.meta);

  const text = [
    `New support request — ${ticket.reference}`,
    "",
    `From:     ${ticket.name || "(no name set)"} <${ticket.email}>`,
    `User ID:  ${ticket.userId ?? "(not signed in)"}`,
    `Category: ${categoryLabel(ticket.category)}`,
    `Subject:  ${ticket.subject}`,
    `Received: ${ticket.createdAt.toISOString()}`,
    ...(pairs.length ? ["", "Context:", ...pairs.map(([k, v]) => `  ${k}: ${v}`)] : []),
    "",
    "----------------------------------------",
    ticket.message,
    "----------------------------------------",
    "",
    `Work this ticket: ${admin}`,
  ].join("\n");

  const row = (label: string, value: string) =>
    `<tr><td style="padding:4px 12px 4px 0;color:#666;white-space:nowrap">${esc(label)}</td><td style="padding:4px 0">${value}</td></tr>`;

  const html = `
<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:640px;margin:0 auto;padding:24px;color:#111">
  <img src="${APP_URL}/brand/logo/lockup-horizontal-color.png" alt="Riff" width="112" height="42" style="display:block;border:0;margin:0 0 20px">
  <h1 style="font-size:18px;margin:0 0 4px">New support request</h1>
  <p style="margin:0 0 20px;color:#666;font-size:13px">Reference <strong>${esc(ticket.reference)}</strong></p>
  <table style="width:100%;border-collapse:collapse;font-size:14px;margin:0 0 20px">
    ${row("From", `${esc(ticket.name || "(no name set)")} &lt;<a href="mailto:${esc(ticket.email)}">${esc(ticket.email)}</a>&gt;`)}
    ${row("User ID", esc(ticket.userId ?? "(not signed in)"))}
    ${row("Category", esc(categoryLabel(ticket.category)))}
    ${row("Subject", esc(ticket.subject))}
    ${row("Received", esc(ticket.createdAt.toUTCString()))}
    ${pairs.map(([k, v]) => row(k, esc(v))).join("")}
  </table>
  <div style="white-space:pre-wrap;background:#f6f6f8;border-radius:8px;padding:16px;font-size:14px;line-height:1.55">${esc(ticket.message)}</div>
  <p style="margin:24px 0 0">
    <a href="${admin}" style="display:inline-block;background:#5b3fd1;color:#fff;text-decoration:none;padding:11px 18px;border-radius:999px;font-weight:600;font-size:14px">Work this ticket</a>
  </p>
</div>`.trim();

  return { subject, text, html };
}

// ---- Response SLA ---------------------------------------------------------

/**
 * Hours a ticket may wait for its FIRST staff response.
 *
 * This is an internal working target, not a promise made to artists: nothing in
 * the user-facing support copy quotes it, and it should stay that way unless
 * the team is actually staffed to guarantee it.
 */
export const SLA_HOURS = 12;

const SLA_MS = SLA_HOURS * 60 * 60 * 1000;

export type SlaState = "answered" | "due-soon" | "overdue" | "within";

export type SlaTicket = {
  createdAt: Date;
  firstRespondedAt: Date | null;
  status: string;
};

/**
 * Where a ticket stands against the response SLA.
 *
 *   answered  — staff have already responded, or it is resolved. Clock stopped.
 *   overdue   — unanswered and past {@link SLA_HOURS}.
 *   due-soon  — unanswered with under two hours left.
 *   within    — unanswered, comfortably inside the window.
 *
 * Measured from arrival to FIRST response, so a long-running ticket that was
 * picked up promptly is not counted as a breach.
 */
export function slaState(ticket: SlaTicket, now: Date = new Date()): SlaState {
  if (ticket.firstRespondedAt || ticket.status === "resolved") return "answered";
  const elapsed = now.getTime() - ticket.createdAt.getTime();
  if (elapsed >= SLA_MS) return "overdue";
  if (elapsed >= SLA_MS - 2 * 60 * 60 * 1000) return "due-soon";
  return "within";
}

/** Whole hours a ticket has been waiting for its first response. */
export function hoursWaiting(ticket: SlaTicket, now: Date = new Date()): number {
  const end = ticket.firstRespondedAt ?? now;
  return Math.max(0, Math.floor((end.getTime() - ticket.createdAt.getTime()) / (60 * 60 * 1000)));
}

/** Short label for the admin queue. Empty when there is nothing to flag. */
export function slaLabel(state: SlaState, hours: number): string {
  if (state === "overdue") return `Overdue — ${hours}h`;
  if (state === "due-soon") return `Due soon — ${hours}h`;
  return "";
}
