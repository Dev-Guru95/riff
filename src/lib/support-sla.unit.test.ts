import { describe, it, expect } from "vitest";
import { slaState, hoursWaiting, SLA_HOURS } from "./support";

// A fixed reference point. Deriving timestamps from a live Date.now() inside
// each helper lets real elapsed time drift the arithmetic and floor an exact
// 5 hours down to 4.
const NOW = new Date("2026-12-21T12:00:00.000Z");
const at = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * 60 * 60 * 1000);

describe("slaState", () => {
  it("is within the window for a fresh ticket", () => {
    expect(slaState({ createdAt: at(1), firstRespondedAt: null, status: "open" }, NOW)).toBe("within");
  });

  it("warns before the deadline, not after", () => {
    expect(slaState({ createdAt: at(SLA_HOURS - 1), firstRespondedAt: null, status: "open" }, NOW)).toBe("due-soon");
  });

  it("is overdue once the window has passed unanswered", () => {
    expect(slaState({ createdAt: at(SLA_HOURS + 1), firstRespondedAt: null, status: "open" }, NOW)).toBe("overdue");
  });

  it("stops the clock on the first response, not on resolution", () => {
    // Answered quickly but still open days later: that is not a breach.
    expect(slaState({ createdAt: at(72), firstRespondedAt: at(70), status: "in_progress" }, NOW)).toBe("answered");
  });

  it("treats a resolved ticket as answered even with no recorded response", () => {
    expect(slaState({ createdAt: at(99), firstRespondedAt: null, status: "resolved" }, NOW)).toBe("answered");
  });

  it("measures waiting time to the first response", () => {
    expect(hoursWaiting({ createdAt: at(10), firstRespondedAt: at(4), status: "open" }, NOW)).toBe(6);
  });

  it("measures an unanswered ticket against now", () => {
    expect(hoursWaiting({ createdAt: at(5), firstRespondedAt: null, status: "open" }, NOW)).toBe(5);
  });
});
