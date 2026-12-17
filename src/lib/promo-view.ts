import { PROMO, isPromoActive, promoDaysLeft, promoEndsAt } from "./pricing";

/**
 * The promotional-campaign view model, built once on the server and rendered
 * identically by every surface that shows the launch banner (the Plans page and
 * the Home dashboard). Keeping this in one place is what lets the banner be
 * "reuse the Plans banner" rather than two copies that can drift apart.
 *
 * `endsAtLabel` is formatted here, on the server, so the markup the client
 * hydrates into matches byte-for-byte and React does not warn.
 */
export type PromoView = {
  active: boolean;
  name: string;
  badge: string;
  tagline: string;
  endsAtLabel: string;
  daysLeft: number;
};

export function buildPromoView(now: Date = new Date()): PromoView {
  return {
    active: isPromoActive(now),
    name: PROMO.name,
    badge: PROMO.badge,
    tagline: PROMO.tagline,
    endsAtLabel: promoEndsAt().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }),
    daysLeft: promoDaysLeft(now),
  };
}
