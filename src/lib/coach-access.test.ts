import { describe, it, expect } from "vitest";
import { coachDenial, type CoachAccess } from "./coach-access";

function denial(over: Partial<CoachAccess> = {}): CoachAccess {
  return { allowed: false, via: null, reason: "needs-pro", fromWhop: false, ...over };
}

describe("coachDenial", () => {
  it("sends a free Riff artist to Riff's own plans", () => {
    const d = coachDenial(denial());
    expect(d.reason).toBe("pro_required");
    expect(d.message).toContain("Pro feature");
    // Must not tell a Riff user to go upgrade a membership they do not have.
    expect(d.message).not.toContain("membership");
  });

  it("sends a Whop member to Whop, so they are not charged twice", () => {
    const d = coachDenial(denial({ fromWhop: true }));
    expect(d.reason).toBe("pro_required");
    expect(d.message).toContain("membership");
  });

  it("still describes the community route when that is what is missing", () => {
    const d = coachDenial(denial({ reason: "needs-community" }));
    expect(d.reason).toBe("community_required");
    expect(d.message).toContain("Skool");
  });

  it("gives both refusals a machine-readable reason the clients can branch on", () => {
    expect(coachDenial(denial()).reason).toBe("pro_required");
    expect(coachDenial(denial({ reason: "needs-community" })).reason).toBe("community_required");
  });
});
