import { describe, expect, it } from "vitest";
import { dayStats, heatLevel, monthCells, monthRange, statusLabel, summarise, weekOf, type Entry } from "../src/analytics";
import { dayEntries, type StudySession } from "../src/studySessions";

const at = (d: number, h: number, m = 0) => new Date(2027, 0, d, h, m).toISOString();
const session = (id: string, status: StudySession["status"], start: string, end: string): StudySession =>
  ({ id, mode: "Pomodoro", plannedSeconds: 1500, status, segments: [{ start, end }], updatedAt: end });
const entries = (sessions: StudySession[]): Entry[] => dayEntries(sessions, Date.parse(at(10, 0))).map(e => ({ ...e, legacy: false }));

describe("calendar figures", () => {
  it("splits time at midnight, counts the session once and completes it on the last day", () => {
    const days = dayStats(entries([session("a", "completed", at(2, 23, 50), at(3, 0, 15))]));
    expect(days.get("2027-01-02")).toEqual({ seconds: 600, sessions: 1, completed: 0 });
    expect(days.get("2027-01-03")).toEqual({ seconds: 900, sessions: 0, completed: 1 });
  });
  it("keeps short and stopped time without counting it as completed", () => {
    const days = dayStats(entries([session("a", "completed", at(4, 9), new Date(Date.parse(at(4, 9)) + 30_000).toISOString()), session("b", "stopped", at(4, 10), at(4, 10, 20))]));
    expect(days.get("2027-01-04")).toEqual({ seconds: 1230, sessions: 1, completed: 0 });
  });
  it("adds older log time but never invents sessions for it", () => {
    const old: Entry = { id: "x", date: "2027-01-05", seconds: 300, mode: "Pomodoro", startedAt: at(5, 8), endedAt: "ACTIVE", status: "legacy", legacy: true, live: false };
    expect(dayStats([old]).get("2027-01-05")).toEqual({ seconds: 300, sessions: 0, completed: 0 });
    expect(statusLabel(old, null)).toBe("Older record");
  });
  it("summarises a Monday week and a month over the days that have begun", () => {
    const days = dayStats(entries([session("a", "completed", at(4, 9), at(4, 10)), session("b", "stopped", at(6, 9), at(6, 11))]));
    expect(weekOf("2027-01-10")).toEqual(["2027-01-04", "2027-01-10"]);
    expect(summarise(days, weekOf("2027-01-06"), "2027-01-07")).toEqual({ total: 10800, sessions: 2, completed: 1, average: 2700, best: { date: "2027-01-06", seconds: 7200 } });
    expect(summarise(days, monthRange(2027, 1), "2027-01-07")).toEqual({ total: 0, sessions: 0, completed: 0, average: 0, best: null });
  });
  it("lays out months from Monday", () => {
    const cells = monthCells(2027, 0); // 1 January 2027 is a Friday
    expect(cells.slice(0, 5)).toEqual([null, null, null, null, "2027-01-01"]);
    expect(cells.at(-1)).toBe("2027-01-31");
    expect(monthCells(2028, 1).filter(Boolean)).toHaveLength(29);
  });
  it("grades heat and names incomplete sessions", () => {
    expect([0, 1, 3600, 7200, 14400].map(heatLevel)).toEqual([0, 1, 2, 3, 4]);
    const [paused] = entries([session("p", "paused", at(4, 9), at(4, 10))]);
    expect(statusLabel(paused, "p")).toBe("Paused");
    expect(statusLabel(paused, null)).toBe("Interrupted");
    const [stale] = entries([session("r", "running", at(4, 9), at(4, 10))]);
    expect(statusLabel(stale, null)).toBe("Interrupted");
  });
});
