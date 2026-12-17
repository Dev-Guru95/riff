/**
 * Scheme allow-list for any link whose address came from a person.
 *
 * Every write path that stores one of these URLs already filters: card
 * attachments must match `/uploads/...`, link-in-bio drops
 * `javascript:`/`data:`/`vbscript:`, and card descriptions go through
 * renderMarkdown, which scheme-checks hrefs. The Snyk scan of 3 December 2026
 * still flagged the render sites, and it is right to: each of those links is
 * safe only because a different file is currently correct, and rows written
 * before a filter existed were never re-checked. A link-in-bio page is public,
 * so the blast radius is anyone who opens it.
 *
 * So the render sites check too. `safeHref` is the single place that decides
 * what a link may point at.
 */

/** Schemes a user-supplied link may use. */
const ALLOWED_PROTOCOLS = ["http:", "https:", "mailto:"];

/** Characters a browser ignores while reading a URL's scheme. */
const IGNORED = /[\x00-\x20]/g;

/**
 * The URL to put in an `href`, or `undefined` when it is not safe to link to.
 *
 * Accepts an absolute http/https/mailto URL, or a path on riff itself. A bare
 * domain ("riffartists.com") is read as https, which is what someone typing a
 * link into a profile field means.
 *
 * Rejects every other scheme. `javascript:`, `data:` and `vbscript:` are the
 * ones that execute, and browsers ignore tabs and newlines inside a scheme —
 * "java\nscript:alert(1)" runs — which is why this parses the URL instead of
 * matching a prefix against it.
 */
export function safeHref(raw: string | null | undefined): string | undefined {
  const value = (raw ?? "").trim();
  if (!value) return undefined;

  // The decisions below are made on the value with the ignored characters
  // removed. Otherwise "java\nscript:alert(1)" reads as "no scheme" and gets an
  // https:// prefix bolted on, and "/\n/evil.example" reads as a path.
  const cleaned = value.replace(IGNORED, "");
  if (!cleaned) return undefined;

  // Protocol-relative: looks like a path on riff, leaves the site. Refused
  // rather than guessed at either way.
  if (cleaned.startsWith("//")) return undefined;

  // A path on riff.
  if (cleaned.startsWith("/")) return cleaned.includes("..") ? undefined : cleaned;

  const candidate = hasScheme(cleaned) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return undefined;
  }
  if (!ALLOWED_PROTOCOLS.includes(url.protocol)) return undefined;
  // "https://" with nothing after it parses, and links nowhere.
  if (url.protocol !== "mailto:" && !url.hostname) return undefined;
  return url.href;
}

/** True when the value already names a scheme. Takes a cleaned value. */
function hasScheme(cleaned: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(cleaned);
}

/** True when `raw` is a link worth rendering at all. */
export function isSafeHref(raw: string | null | undefined): boolean {
  return safeHref(raw) !== undefined;
}

/**
 * A `mailto:` link for an address someone else typed.
 *
 * The scheme is fixed here, so there is nothing to smuggle; what this stops is
 * the rest of the URL. A support ticket whose "email" reads
 * "a@b.com?bcc=someone@else&body=…" adds headers to the compose window that
 * opens for whoever clicked it — an admin, in the one place these are shown.
 */
export function mailtoHref(
  email: string | null | undefined,
  subject?: string,
): string | undefined {
  // Everything a mail address may hold and nothing that steers the URL: no
  // "?", "&", "%" or whitespace survives.
  const addr = (email ?? "").trim().replace(/[^\w.@+-]/g, "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) return undefined;
  return subject ? `mailto:${addr}?subject=${encodeURIComponent(subject)}` : `mailto:${addr}`;
}
