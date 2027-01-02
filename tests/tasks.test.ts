import { describe, expect, it } from "vitest";
import { mergeHistory, rollover } from "../src/tasks";

const yesterday = { tasks: ["a", "b", "c"], done: ["b"], taskDate: "2027-01-02" };

describe("daily task reset", () => {
  it("carries unfinished tasks and records finished ones under their date", () => {
    expect(rollover(yesterday, "2027-01-03")).toEqual({ tasks: ["a", "c"], done: [], taskDate: "2027-01-03", finished: { "2027-01-02": ["b"] } });
  });
  it("changes nothing on the same day, and only once per day", () => {
    expect(rollover(yesterday, "2027-01-02")).toMatchObject({ tasks: ["a", "b", "c"], done: ["b"], finished: {} });
    const next = rollover(yesterday, "2027-01-03");
    expect(rollover(next, "2027-01-03")).toMatchObject({ tasks: ["a", "c"], finished: {} });
  });
  it("merges records from two devices without duplicates or losses", () => {
    expect(mergeHistory({ d1: ["a"] }, { d1: ["a", "b"], d2: ["c"] }, undefined, { bad: "x" })).toEqual({ d1: ["a", "b"], d2: ["c"] });
  });
});
