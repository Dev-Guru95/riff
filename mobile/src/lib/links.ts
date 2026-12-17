// Links between the app, the website and third parties.
//
// The app's routes deliberately mirror the website's paths (/courses/[slug],
// /learn/[id], /boards/[id], /studio/…, /admin/…), so a path the backend hands
// out — a notification link, a share URL — opens the native screen directly.

import { Linking } from "react-native";
import { router, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { API_URL, absoluteUrl } from "@/config/env";
import { safeBrowserUrl, safeHref } from "./safe-url";

/** Web paths that exist natively in the app. */
const NATIVE_PREFIXES = [
  "/courses",
  "/learn/",
  "/coach",
  "/missions",
  "/studio",
  "/boards",
  "/audit",
  "/roadmap",
  "/community",
  "/leaderboard",
  "/certificates",
  "/pricing",
  "/checkout",
  "/settings",
  "/notifications",
  "/admin",
];

/** Map a website path to an app route, or null when the app has no such screen. */
export function routeForWebPath(path: string): string | null {
  const clean = path.replace(API_URL, "").split("#")[0] ?? "";
  const pathname = clean.split("?")[0] ?? "";
  if (pathname === "" || pathname === "/" || pathname === "/dashboard") return "/";
  // The web retired its in-app forums: /community/<forum> and
  // /community/thread/<id> redirect to the /community gateway.
  if (pathname.startsWith("/community/")) return "/community";
  // "/learn/" only matches with an id after it; the others match the page and below.
  const native = NATIVE_PREFIXES.some((p) =>
    p.endsWith("/") ? pathname.startsWith(p) && pathname.length > p.length : pathname === p || pathname.startsWith(`${p}/`),
  );
  return native ? clean : null;
}

/**
 * Open a link from server data: native screen when the app has one, the in-app
 * browser for anything else on the web origin or the internet.
 *
 * Most of what arrives here is a path riff wrote itself — a notification link,
 * a share URL — but some of it is a person's: an artist's submission link, a
 * URL an admin taps out of lesson content. The scheme is checked for all of it,
 * because which is which is not visible from here.
 */
export async function openLink(pathOrUrl: string) {
  const href = safeHref(pathOrUrl);
  if (!href) {
    // Not a refusal to show the person anything — the link was already drawn.
    // It is a refusal to hand this value to the platform.
    console.warn("openLink: refused a link that is not http(s), mailto or a riff path");
    return;
  }

  const isExternal = /^https?:\/\//i.test(href) && !href.startsWith(API_URL);
  if (!isExternal) {
    const route = routeForWebPath(href);
    if (route) {
      router.push(route as Href);
      return;
    }
  }

  // mailto: has no web page to open; the mail app takes it.
  if (href.startsWith("mailto:")) {
    await Linking.openURL(href).catch(() => {});
    return;
  }

  await openInBrowser(absoluteUrl(href));
}

/**
 * In-app browser tab (Chrome Custom Tab / SFSafariViewController).
 *
 * Checked again rather than trusting the caller: this is exported, and most
 * callers pass a server value straight through.
 */
export async function openInBrowser(url: string) {
  const safe = safeBrowserUrl(url);
  if (!safe) {
    console.warn("openInBrowser: refused a link that is not http(s)");
    return;
  }
  await WebBrowser.openBrowserAsync(safe, {
    // Ink Black / Soft Purple, matching :root in the web's globals.css. Literal
    // values because expo-web-browser needs plain hex, not a token reference.
    toolbarColor: "#050505",
    controlsColor: "#7a5af8",
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
  });
}

