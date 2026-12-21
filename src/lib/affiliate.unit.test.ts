import { describe, it, expect } from "vitest";
import { commissionCents, COMMISSION_RATE_BPS, REFERRAL_DISCOUNT_PERCENT } from "./affiliate";

describe("commissionCents", () => {
  it("takes 30% of what was collected", () => {
    // $29.99 at 30% off collects $20.99; 30% of that is $6.29.
    expect(commissionCents(2099)).toBe(629);
  });

  it("never rounds up — we must not over-pay by a cent", () => {
    // 30% of 1001 is 300.3; paying 301 would be paying money we did not take.
    expect(commissionCents(1001)).toBe(300);
  });

  it("is zero for a zero or negative basis", () => {
    expect(commissionCents(0)).toBe(0);
    expect(commissionCents(-500)).toBe(0);
  });

  it("honours an explicit rate", () => {
    expect(commissionCents(1000, 5000)).toBe(500);
  });

  it("keeps the discount and the commission from exceeding the sale", () => {
    const list = 2999;
    const collected = list - Math.round((list * REFERRAL_DISCOUNT_PERCENT) / 100);
    const commission = commissionCents(collected);
    // The affiliate is paid out of what arrived, so something is always left.
    expect(commission).toBeLessThan(collected);
    expect(collected - commission).toBeGreaterThan(0);
  });

  it("is the documented 30%", () => {
    expect(COMMISSION_RATE_BPS).toBe(3000);
    expect(REFERRAL_DISCOUNT_PERCENT).toBe(30);
  });
});
