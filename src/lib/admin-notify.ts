// Admin-facing notifications: new signups and support activity.
//
// Two channels, deliberately independent:
//   in-app  — a Notification row per staff user, so it shows in the bell.
//   email   — one message to the support inbox, when SMTP is configured.
//
// Both are best-effort. A notification that fails must never fail the thing it
// is reporting: a signup still succeeds if the mail server is down. Every path
// therefore logs and swallows rather than throwing.

import { prisma } from "./prisma";
import { notify, type NotifyInput } from "./notifications";
import { isMailConfigured, sendMail } from "./mailer";
import { supportRecipients } from "./support";

/** Roles that receive admin notifications. Mirrors ADMIN_ROLES in admin.ts. */
const NOTIFY_ROLES = ["admin", "moderator"] as const;

/**
 * Staff who should be told about platform activity.
 *
 * "reviewer" is excluded on purpose: that role exists for store-review and
 * submission-marking accounts, which should not be handed the signup feed.
 */
export async function adminUserIds(): Promise<string[]> {
  const rows = await prisma.user.findMany({
    where: { role: { in: [...NOTIFY_ROLES] }, status: "active" },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

type AdminEvent = {
  notification: NotifyInput;
  email?: { subject: string; text: string; html?: string };
};

/**
 * Fan an event out to every admin in-app, and optionally to the support inbox.
 * Never throws.
 */
export async function notifyAdmins(event: AdminEvent): Promise<void> {
  try {
    const ids = await adminUserIds();
    await Promise.all(ids.map((id) => notify(id, event.notification)));
  } catch (err) {
    console.error("[admin-notify] in-app delivery failed", err);
  }

  if (!event.email) return;
  if (!isMailConfigured()) {
    console.warn("[admin-notify] SMTP not configured; email skipped");
    return;
  }
  try {
    const res = await sendMail(
      supportRecipients().join(", "),
      event.email.subject,
      event.email.text,
      event.email.html,
    );
    if (!res.ok) console.error(`[admin-notify] email not sent: ${res.reason}`);
  } catch (err) {
    console.error("[admin-notify] email threw", err);
  }
}

/** A new artist registered. */
export async function notifyAdminsOfSignup(user: {
  id: string;
  name: string | null;
  email: string;
}): Promise<void> {
  const who = user.name?.trim() ? `${user.name} (${user.email})` : user.email;
  const link = `/admin/users?q=${encodeURIComponent(user.email)}`;
  await notifyAdmins({
    notification: {
      type: "system",
      title: "New signup",
      body: who,
      link,
    },
    email: {
      subject: `New Riff signup — ${who}`,
      text: [
        "A new artist has registered on Riff.",
        "",
        `Name:  ${user.name?.trim() || "(not given)"}`,
        `Email: ${user.email}`,
        `User:  ${user.id}`,
        "",
        `Open: ${link}`,
      ].join("\n"),
    },
  });
}

/** A support ticket arrived. The ticket email itself is sent by the route. */
export async function notifyAdminsOfTicket(ticket: {
  id: string;
  reference: string;
  subject: string;
  name: string;
  email: string;
}): Promise<void> {
  const who = ticket.name.trim() ? `${ticket.name} (${ticket.email})` : ticket.email;
  await notifyAdmins({
    notification: {
      type: "system",
      title: `Support ticket ${ticket.reference}`,
      body: `${ticket.subject} — ${who}`,
      link: `/admin/support?q=${encodeURIComponent(ticket.reference)}`,
    },
  });
}
