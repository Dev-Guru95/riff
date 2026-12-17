import { describe, it, expect } from "vitest";
import { safeHref, isSafeHref, mailtoHref } from "./safe-url";

describe("safeHref", () => {
  it("accepts http, https and mailto", () => {
    expect(safeHref("https://riffartists.com/x")).toBe("https://riffartists.com/x");
    expect(safeHref("http://example.com")).toBe("http://example.com/");
    expect(safeHref("mailto:team@riffartists.com")).toBe("mailto:team@riffartists.com");
  });

  it("reads a bare domain as https", () => {
    expect(safeHref("riffartists.com")).toBe("https://riffartists.com/");
  });

  it("rejects javascript:, data: and vbscript:", () => {
    expect(safeHref("javascript:alert(1)")).toBeUndefined();
    expect(safeHref("JavaScript:alert(1)")).toBeUndefined();
    expect(safeHref("  javascript:alert(1)")).toBeUndefined();
    expect(safeHref("data:text/html,<script>alert(1)</script>")).toBeUndefined();
    expect(safeHref("vbscript:msgbox(1)")).toBeUndefined();
  });

  it("rejects a scheme hidden behind control characters", () => {
    // Browsers strip these before reading the scheme, so "java\nscript:" runs.
    expect(safeHref("java\nscript:alert(1)")).toBeUndefined();
    expect(safeHref("java\tscript:alert(1)")).toBeUndefined();
    expect(safeHref("\u0001javascript:alert(1)")).toBeUndefined();
  });

  it("allows a path on riff but not a protocol-relative one", () => {
    expect(safeHref("/uploads/abc.png")).toBe("/uploads/abc.png");
    expect(safeHref("//evil.example/x")).toBeUndefined();
    expect(safeHref("/uploads/../../etc/passwd")).toBeUndefined();
  });

  it("rejects empty and unparseable values", () => {
    expect(safeHref("")).toBeUndefined();
    expect(safeHref("   ")).toBeUndefined();
    expect(safeHref(null)).toBeUndefined();
    expect(safeHref(undefined)).toBeUndefined();
    expect(safeHref("https://")).toBeUndefined();
  });

  it("isSafeHref mirrors safeHref", () => {
    expect(isSafeHref("https://riffartists.com")).toBe(true);
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
  });
});

describe("mailtoHref", () => {
  it("builds a mailto link with an encoded subject", () => {
    expect(mailtoHref("artist@example.com", "Re: [RF-12] Can't log in")).toBe(
      "mailto:artist@example.com?subject=Re%3A%20%5BRF-12%5D%20Can't%20log%20in",
    );
    expect(mailtoHref("artist@example.com")).toBe("mailto:artist@example.com");
  });

  it("refuses an address that would add its own headers", () => {
    // The whole point: a ticket's "email" is someone else's input, and this one
    // would have pre-filled a bcc in the admin's compose window.
    expect(mailtoHref("a@b.com?bcc=someone@else.example&body=hi")).toBeUndefined();
    expect(mailtoHref("a@b.com%0Abcc:someone@else.example")).toBeUndefined();
  });

  it("refuses anything that is not an address", () => {
    expect(mailtoHref("")).toBeUndefined();
    expect(mailtoHref(null)).toBeUndefined();
    expect(mailtoHref("not-an-email")).toBeUndefined();
    expect(mailtoHref("no@tld")).toBeUndefined();
  });
});
