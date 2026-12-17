/**
 * Allow-list for the one kind of URL riff hands the browser's location bar.
 *
 * Checkout and the billing portal both work by taking a URL out of a JSON
 * response and assigning it to `window.location.href`. Snyk flagged both as
 * open redirects (PricingClient, BillingClient). The URL comes from riff's own
 * API, which only ever returns a Stripe URL, so the real risk is low — but
 * "low" rests entirely on an invariant held somewhere else, and nothing in the
 * client checked it. One mistake in a billing route, or one response a proxy
 * rewrites, and the Upgrade button sends the artist wherever it is told.
 *
 * So the client checks for itself: https, and a host Stripe actually serves
 * from. Anything else is refused and reported to the caller instead of being
 * followed.
 */

const STRIPE_HOSTS = ["checkout.stripe.com", "billing.stripe.com", "connect.stripe.com"];

/**
 * Extra hosts to accept, comma-separated. Set this only for a Stripe-served
 * custom checkout domain (Stripe Dashboard → Settings → Checkout and Payment
 * Links → custom domain); it is not a general-purpose escape hatch.
 */
function extraHosts(): string[] {
  return (process.env.NEXT_PUBLIC_STRIPE_REDIRECT_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

/** True when `url` is an https URL on a host Stripe hosts checkout/billing on. */
export function isStripeRedirectUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length === 0) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // Not absolute, so not a Stripe URL — and a relative value is exactly what
    // a "javascript:"-style payload would be smuggled as.
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  // Exact hosts only. A suffix test (`endsWith(".stripe.com")`) would also
  // accept "stripe.com.attacker.example".
  return STRIPE_HOSTS.includes(host) || extraHosts().includes(host);
}

/**
 * Navigate to a Stripe URL, or refuse. Returns false when the URL was not a
 * Stripe URL, so the caller can show an error instead of silently doing nothing.
 */
export function redirectToStripe(url: unknown): boolean {
  if (!isStripeRedirectUrl(url)) {
    console.error("[billing] refused a redirect to a non-Stripe URL");
    return false;
  }
  window.location.href = url;
  return true;
}
