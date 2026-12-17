import { describe, it, expect, afterEach } from "vitest";
import {
  CATEGORIES,
  STATUSES,
  categoryLabel,
  isCategory,
  isStatus,
  makeReference,
  statusLabel,
  supportRecipients,
  supportTicketEmail,
} from "./support";

const ORIGINAL_SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;

afterEach(() => {
  if (ORIGINAL_SUPPORT_EMAIL === undefined) delete process.env.SUPPORT_EMAIL;
  else process.env.SUPPORT_EMAIL = ORIGINAL_SUPPORT_EMAIL;
});

describe("categories and statuses", () => {
  it("accepts every value it offers", () => {
    for (const c of CATEGORIES) expect(isCategory(c.value)).toBe(true);
    for (const s of STATUSES) expect(isStatus(s.value)).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isCategory("refund")).toBe(false);
    expect(isCategory("")).toBe(false);
    // The admin route trusts isStatus to keep a typo out of the column.
    expect(isStatus("closed")).toBe(false);
    expect(isStatus("Open")).toBe(false);
  });

  it("labels a known value and falls back for an unknown one", () => {
    expect(categoryLabel("billing")).toBe("Billing & subscription");
    expect(categoryLabel("nonsense")).toBe("Something else");
    expect(statusLabel("in_progress")).toBe("In progress");
    // An unknown status is shown as-is rather than hidden: a row that somehow
    // holds one must still be visible in /admin/support.
    expect(statusLabel("whatever")).toBe("whatever");
  });
});

describe("makeReference", () => {
  it("is prefixed, fixed length and free of look-alike characters", () => {
    for (let i = 0; i < 200; i++) {
      const ref = makeReference();
      expect(ref).toMatch(/^RIFF-[23456789ABCDEFGHJKLMNPQRSTVWXYZ]{6}$/);
      // 0/O, 1/I and U are the pairs that get misread down the phone.
      expect(ref.slice(5)).not.toMatch(/[01IOU]/);
    }
  });

  it("does not repeat itself in normal use", () => {
    const seen = new Set(Array.from({ length: 500 }, () => makeReference()));
    expect(seen.size).toBe(500);
  });
});

describe("supportRecipients", () => {
  it("defaults to both published inboxes", () => {
    delete process.env.SUPPORT_EMAIL;
    expect(supportRecipients()).toEqual(["support@soundrig.io", "team@riffartists.com"]);
  });

  it("splits, trims and de-duplicates a configured list", () => {
    process.env.SUPPORT_EMAIL = " a@riff.io , b@riff.io ,a@riff.io, ";
    expect(supportRecipients()).toEqual(["a@riff.io", "b@riff.io"]);
  });

  it("falls back to the defaults when the variable is blank", () => {
    process.env.SUPPORT_EMAIL = "";
    expect(supportRecipients()).toHaveLength(2);
  });
});

describe("supportTicketEmail", () => {
  const ticket = {
    reference: "RIFF-7K2M9Q",
    name: "Nova",
    email: "nova@example.com",
    userId: "user_123",
    category: "billing",
    subject: "Charged twice for Pro",
    message: "I upgraded this morning and there are two charges on my card.",
    createdAt: new Date("2026-11-23T18:30:00.000Z"),
    meta: { platform: "web", plan: "pro", empty: "" },
  };

  it("puts the reference and category in the subject line", () => {
    const { subject } = supportTicketEmail(ticket);
    expect(subject).toContain("[RIFF-7K2M9Q]");
    expect(subject).toContain("Billing & subscription");
    expect(subject).toContain("Charged twice for Pro");
  });

  it("carries the whole ticket in the plain-text part", () => {
    const { text } = supportTicketEmail(ticket);
    expect(text).toContain("nova@example.com");
    expect(text).toContain("user_123");
    expect(text).toContain(ticket.message);
    expect(text).toContain("platform: web");
    expect(text).toContain("plan: pro");
    // Empty context values are noise in an inbox, not information.
    expect(text).not.toContain("empty:");
  });

  it("says so plainly when there is no account behind the ticket", () => {
    const { text } = supportTicketEmail({ ...ticket, userId: null, name: "" });
    expect(text).toContain("(not signed in)");
    expect(text).toContain("(no name set)");
  });

  it("escapes the artist's text before it reaches the HTML part", () => {
    const { html, text } = supportTicketEmail({
      ...ticket,
      subject: 'Bug in <script>alert("x")</script>',
      message: "<img src=x onerror=alert(1)> & more",
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&amp; more");
    // The text part is not markup, so it stays exactly as written.
    expect(text).toContain("<img src=x onerror=alert(1)> & more");
  });
});
