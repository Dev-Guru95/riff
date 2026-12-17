import { describe, it, expect } from "vitest";
import { isStripeRedirectUrl } from "./stripe-redirect";

describe("isStripeRedirectUrl", () => {
  it("accepts the Stripe hosts riff is sent to", () => {
    expect(isStripeRedirectUrl("https://checkout.stripe.com/c/pay/cs_test_123")).toBe(true);
    expect(isStripeRedirectUrl("https://billing.stripe.com/p/session/abc")).toBe(true);
  });

  it("rejects another host, http, and a lookalike", () => {
    expect(isStripeRedirectUrl("https://evil.example/pay")).toBe(false);
    expect(isStripeRedirectUrl("http://checkout.stripe.com/c/pay/x")).toBe(false);
    expect(isStripeRedirectUrl("https://stripe.com.evil.example/pay")).toBe(false);
    expect(isStripeRedirectUrl("https://checkout.stripe.com.evil.example/pay")).toBe(false);
  });

  it("rejects non-URLs and non-strings", () => {
    expect(isStripeRedirectUrl("javascript:alert(1)")).toBe(false);
    expect(isStripeRedirectUrl("/settings/billing")).toBe(false);
    expect(isStripeRedirectUrl("")).toBe(false);
    expect(isStripeRedirectUrl(undefined)).toBe(false);
    expect(isStripeRedirectUrl(null)).toBe(false);
    expect(isStripeRedirectUrl(42)).toBe(false);
  });
});
