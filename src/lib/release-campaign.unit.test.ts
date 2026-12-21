import { describe, it, expect } from "vitest";
import { parseTaskArray, PHASES, RELEASE_DAY } from "./release-campaign";

const tasks = (raw: unknown) => (raw as { tasks: { title: string }[] }).tasks;

describe("parseTaskArray", () => {
  it("parses a well-formed response", () => {
    const text = '{"tasks":[{"day":1,"title":"A"},{"day":2,"title":"B"}]}';
    expect(tasks(parseTaskArray(text)).map((t) => t.title)).toEqual(["A", "B"]);
  });

  it("tolerates prose around the JSON", () => {
    const text = 'Here you go:\n{"tasks":[{"day":1,"title":"A"}]}\nHope that helps.';
    expect(tasks(parseTaskArray(text))).toHaveLength(1);
  });

  it("salvages complete activities from a response cut mid-object", () => {
    // What a max_tokens cut actually looks like: valid objects, then a stub.
    const text = '{"tasks":[{"day":1,"title":"A"},{"day":2,"title":"B"},{"day":3,"ti';
    const got = tasks(parseTaskArray(text));
    expect(got.map((t) => t.title)).toEqual(["A", "B"]);
  });

  it("is not fooled by a brace inside a string", () => {
    const text = '{"tasks":[{"day":1,"title":"Use {brackets} on screen"},{"day":2,"ti';
    expect(tasks(parseTaskArray(text)).map((t) => t.title)).toEqual(["Use {brackets} on screen"]);
  });

  it("is not fooled by an escaped quote", () => {
    const text = '{"tasks":[{"day":1,"title":"She said \\"hi\\" twice"},{"day":2,"ti';
    expect(tasks(parseTaskArray(text)).map((t) => t.title)).toEqual(['She said "hi" twice']);
  });

  it("is not fooled by a trailing backslash before a quote", () => {
    const text = '{"tasks":[{"day":1,"title":"back\\\\slash"},{"day":2,"tit';
    expect(tasks(parseTaskArray(text)).map((t) => t.title)).toEqual(["back\\slash"]);
  });

  it("returns nothing rather than throwing on junk", () => {
    expect(tasks(parseTaskArray("not json at all"))).toEqual([]);
    expect(tasks(parseTaskArray(""))).toEqual([]);
  });
});

describe("campaign phases", () => {
  it("covers all 60 days with no gap or overlap", () => {
    expect(PHASES[0].from).toBe(1);
    expect(PHASES[PHASES.length - 1].to).toBe(60);
    for (let i = 1; i < PHASES.length; i += 1) {
      expect(PHASES[i].from).toBe(PHASES[i - 1].to + 1);
    }
  });

  it("puts release day inside release week", () => {
    const week = PHASES.find((p) => p.key === "release_week")!;
    expect(RELEASE_DAY).toBeGreaterThanOrEqual(week.from);
    expect(RELEASE_DAY).toBeLessThanOrEqual(week.to);
  });
});
