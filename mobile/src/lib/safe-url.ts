/**
 * Scheme allow-list for any link whose address came from a person — the native
 * half of the web's src/lib/safe-url.ts, and the same rule: a link is safe to
 * open only if this file says so, whatever wrote it.
 *
 * It matters more here than on the web. A tapped `javascript:` URL does nothing
 * much in a Chrome Custom Tab, but `Linking.openURL` hands the value to the
 * platform, and on Android an `intent://` URL can start another app's
 * component. So the check runs before the value leaves the app, not after.
 *
 * The parsing is deliberately by hand. React Native's `URL`
 * (react-native/Libraries/Blob/URL.js) is a regex shim: it never throws on
 * malformed input, `href` hands back the string it was given, and `hostname`
 * only matches an http(s) authority. The web version's `new URL()` +
 * `url.href` round-trip would therefore prove nothing on a device, and would
 * quietly pass anything it could not parse.
 */

/** Control characters: never legitimate anywhere in a URL. */
const CONTROL = /[\x00-\x1f\x7f]/g;

/** What a URL parser skips while reading a scheme — control characters and spaces. */
const IGNORED = /[\x00-\x20\x7f]/g;

/** A leading scheme, if the value names one. */
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/** Schemes a person's link may use. */
const LINK_SCHEMES = ["http:", "https:", "mailto:"];

/**
 * Something that could be a host: letters, digits, dots, dashes, percent
 * escapes. Not an exhaustive hostname grammar — enough to reject an empty
 * authority and anything carrying a character that belongs to the path.
 */
const HOST = /^[a-z0-9.\-_~%]+(?::\d{1,5})?$/i;

/**
 * The address to open, or `undefined` when it is not safe to open at all.
 *
 * Accepts an absolute http/https/mailto URL, or a path on riff itself (which
 * the caller resolves with `absoluteUrl` or routes natively). A bare domain
 * ("riffartists.com") is read as https, which is what someone typing a link
 * into a profile field means.
 *
 * Rejects every other scheme. `javascript:` and `data:` execute in a web view,
 * `intent:` and `file:` reach past the app, and a parser ignores tabs and
 * newlines inside a scheme — "java\nscript:alert(1)" runs — which is why the
 * decisions below are made on the stripped form of the value rather than on a
 * prefix match against it.
 */
export function safeHref(raw: string | null | undefined): string | undefined {
  const value = (raw ?? "").trim();
  if (!value) return undefined;

  // Every decision is made on this. Otherwise "java\nscript:alert(1)" reads as
  // "no scheme" and gets an https:// prefix bolted on, and "/\n/evil.example"
  // reads as a path on riff.
  const cleaned = value.replace(IGNORED, "");
  if (!cleaned) return undefined;

  // Protocol-relative: looks like a path on riff, leaves the site. Refused
  // rather than guessed at either way.
  if (cleaned.startsWith("//")) return undefined;

  // A path on riff.
  if (cleaned.startsWith("/")) return cleaned.includes("..") ? undefined : cleaned;

  const match = SCHEME.exec(cleaned);

  if (!match) {
    // A bare domain, the one shape worth guessing at: "riffartists.com/x".
    // Anything without a dot in its first segment is not a host.
    const host = cleaned.split(/[/?#]/)[0] ?? "";
    if (!host.includes(".") || !HOST.test(host)) return undefined;
    return `https://${render(value)}`;
  }

  const scheme = `${match[1]!.toLowerCase()}:`;
  if (!LINK_SCHEMES.includes(scheme)) return undefined;

  const rest = cleaned.slice(match[0].length);

  if (scheme === "mailto:") {
    // "mailto:" alone opens an empty compose window; an address at least names
    // someone. The address itself is the mail app's business to validate.
    return rest.includes("@") ? render(value) : undefined;
  }

  // http(s) without an authority ("https:evil") is not something to open, and
  // "https://" alone links nowhere.
  if (!rest.startsWith("//")) return undefined;
  const authority = rest.slice(2).split(/[/?#]/)[0] ?? "";
  const host = authority.includes("@") ? authority.slice(authority.lastIndexOf("@") + 1) : authority;
  if (!host || !HOST.test(host)) return undefined;

  return render(value);
}

/**
 * The form handed to the platform: control characters gone, spaces encoded.
 * Spaces survive here but not in `cleaned`, so that a legitimate
 * "?subject=see you" is not silently rewritten to "?subject=seeyou"; the
 * scheme and host were already decided on the stripped form.
 */
function render(value: string): string {
  return value.replace(CONTROL, "").replace(/ /g, "%20");
}

/** True when `raw` is a link worth rendering at all. */
export function isSafeHref(raw: string | null | undefined): boolean {
  return safeHref(raw) !== undefined;
}

/**
 * An absolute address `Linking.openURL` may be given: http, https or mailto.
 * A path on riff is not one — route it or resolve it first.
 */
export function safeLinkUrl(raw: string | null | undefined): string | undefined {
  const href = safeHref(raw);
  if (!href) return undefined;
  return /^(https?:\/\/|mailto:)/i.test(href) ? href : undefined;
}

/** An absolute http(s) address the in-app browser can load. */
export function safeBrowserUrl(raw: string | null | undefined): string | undefined {
  const href = safeHref(raw);
  if (!href) return undefined;
  return /^https?:\/\//i.test(href) ? href : undefined;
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
