import Link from "next/link";
import type { PromoView } from "@/lib/promo-view";

// The launch-offer banner, shown on the Plans page and the Home dashboard.
//
// Lifted verbatim from the Plans page so both surfaces render the exact same
// thing from the exact same data — the brief's "reuse the Plans banner, do not
// redesign it". Deliberately not a flat strip of colour: a gradient hairline
// frame and real typography, so a 50%-off launch reads as an event rather than
// a coupon pop-up.
//
// Renders nothing when no promotion is active, so a caller can drop it in
// unconditionally and it simply disappears the day the offer ends.
export function PromoBanner({
  promo,
  className = "",
  /** When set, the whole banner is a link to the Plans page. Used on Home,
   *  where the banner doubles as the route to upgrade; the Plans page itself
   *  passes nothing, since the cards are right below it. */
  href,
}: {
  promo: PromoView;
  className?: string;
  href?: string;
}) {
  if (!promo.active) return null;

  const inner = (
    <div className="rounded-[10px] bg-[var(--surface)] px-5 py-4 sm:px-6 sm:py-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span
          className="text-[11px] font-bold tracking-[0.14em] uppercase px-2.5 py-1 rounded-full text-[var(--background)]"
          style={{ background: "linear-gradient(100deg, var(--brand-2), var(--brand))" }}
        >
          {promo.badge}
        </span>
        <h2 className="text-lg sm:text-xl font-extrabold">{promo.name}</h2>
        <span className="text-xs text-[var(--muted)] sm:ml-auto">
          Ends {promo.endsAtLabel}
          {promo.daysLeft > 0 && ` · ${promo.daysLeft} day${promo.daysLeft === 1 ? "" : "s"} left`}
        </span>
      </div>
      <p className="text-sm text-[var(--muted)] mt-2 max-w-2xl">{promo.tagline}</p>
      {href && (
        <span className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)] mt-3">
          See the offer →
        </span>
      )}
    </div>
  );

  const frame = (
    <div
      className={`rounded-xl p-[1.5px] ${className}`}
      style={{ background: "linear-gradient(100deg, var(--brand), var(--brand-2) 55%, var(--accent))" }}
    >
      {inner}
    </div>
  );

  // On Home the banner is the upgrade entry point, so the whole thing is
  // clickable; a focus ring keeps it reachable by keyboard.
  return href ? (
    <Link
      href={href}
      className="block rounded-xl transition hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-2)]"
      aria-label={`${promo.name} — see the offer on the Plans page`}
    >
      {frame}
    </Link>
  ) : (
    frame
  );
}
