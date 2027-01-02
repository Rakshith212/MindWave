// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { timerReducer as r, initialTimer, focusSeconds, dayEntries, mergeSessions, GAP_MS } from "../src/studySessions";
const T = new Date(2027, 0, 2, 10, 0, 0).getTime();
const start = (s, now, id = "a") => r(s, { type: "start", now, id, mode: "Pomodoro" });
const ticks = (s, from, to, repeat = false) => { for (let t = from + 1000, n = 0; t <= to; t += 1000) s = r(s, { type: "tick", now: t, repeat, nextId: "r" + n++ }); return s; };
const only = s => { assert.equal(s.sessions.length, 1); return s.sessions[0]; };

test("pause and resume keep one session with two real intervals, no lost seconds", () => {
  let s = ticks(start(initialTimer(25), T), T, T + 3000);
  s = r(s, { type: "pause", now: T + 3500 });
  assert.equal(s.remainingMs, 1500_000 - 3500);
  s = ticks(start(s, T + 600_000, "b"), T + 600_000, T + 602_000);
  s = r(s, { type: "pause", now: T + 602_500 });
  assert.equal(only(s).segments.length, 2); assert.equal(focusSeconds(only(s)), 6);
  assert.equal(only(s).segments[0].end, new Date(T + 3500).toISOString());
});
test("countdown reaching zero is completed, ending at the deadline", () => {
  let s = ticks(start(initialTimer(1), T), T, T + 59_000);
  s = r(s, { type: "tick", now: T + 90_000, repeat: false, nextId: "x" });
  assert.equal(only(s).status, "completed"); assert.equal(focusSeconds(only(s)), 60);
  assert.equal(s.running, false); assert.equal(s.completed, true); assert.equal(s.finishedCount, 1); assert.equal(s.activeId, null);
});
test("reset marks it stopped, not completed", () => {
  let s = ticks(start(initialTimer(25), T), T, T + 5000);
  s = r(s, { type: "duration", now: T + 5000, minutes: 25 });
  assert.equal(only(s).status, "stopped"); assert.equal(s.remainingMs, 1500_000);
});
test("sleep is not counted and pauses the timer", () => {
  let s = ticks(start(initialTimer(25), T), T, T + 10_000);
  s = r(s, { type: "tick", now: T + 3_600_000, repeat: true, nextId: "x" });
  assert.equal(focusSeconds(only(s)), 10); assert.equal(s.running, false); assert.equal(s.sleptNotice, true); assert.equal(s.remainingMs, 1490_000);
  assert.equal(focusSeconds(r(s, { type: "pause", now: T + 3_600_001 }).sessions[0]), 10);
});
test("a once-a-minute background tab still counts", () => {
  let s = start(initialTimer(25), T);
  for (let i = 1; i <= 5; i++) s = r(s, { type: "tick", now: T + i * 60_000, repeat: false, nextId: "x" });
  assert.equal(focusSeconds(only(s)), 300); assert.ok(GAP_MS > 60_000);
});
test("repeat records each cycle separately", () => {
  const s = ticks(start(initialTimer(1), T), T, T + 125_000, true);
  assert.deepEqual(s.sessions.map(x => x.status), ["completed", "completed", "running"]);
  assert.equal(s.finishedCount, 2); assert.equal(new Set(s.sessions.map(x => x.id)).size, 3);
});
test("reload brings a running session back paused and resumable", () => {
  const live = ticks(start(initialTimer(25), T), T, T + 20_000);
  let s = r(initialTimer(25), { type: "load", minutes: 25, remaining: 1480, sessions: JSON.parse(JSON.stringify(live.sessions)), activeId: "a" });
  assert.equal(only(s).status, "paused"); assert.equal(s.running, false); assert.equal(s.remainingMs, 1480_000);
  s = start(s, T + 900_000, "b"); assert.equal(only(s).segments.length, 2);
});
test("old saved countdown without sessions is kept as it was", () => {
  const s = r(initialTimer(25), { type: "load", minutes: 25, remaining: 600 });
  assert.equal(s.remainingMs, 600_000); assert.deepEqual(s.sessions, []);
});
test("cloud restore never drops local sessions or overrides an unfinished countdown", () => {
  let s = ticks(start(initialTimer(25), T), T, T + 30_000);
  const other = { id: "z", mode: "Deep Focus", plannedSeconds: 3000, status: "completed", updatedAt: new Date(T).toISOString(), segments: [] };
  s = r(s, { type: "restore", now: T + 30_000, minutes: 90, sessions: [other] });
  assert.deepEqual(s.sessions.map(x => x.id).sort(), ["a", "z"]); assert.equal(s.minutes, 25); assert.equal(s.running, false); assert.equal(s.remainingMs, 1470_000);
  assert.equal(r(s, { type: "restore", now: T + 31_000 }).sessions.length, 2);
  const stale = { ...s.sessions[0], segments: [], updatedAt: new Date(T).toISOString() };
  assert.equal(focusSeconds(mergeSessions([s.sessions[0]], [stale])[0]), 30);
});
test("time past local midnight counts on the new day", () => {
  const late = new Date(2027, 0, 2, 23, 59, 0).getTime();
  const s = ticks(start(initialTimer(25), late), late, late + 180_000);
  assert.deepEqual(dayEntries(s.sessions).map(e => [e.date, e.seconds]), [["2027-01-02", 60], ["2027-01-03", 120]]);
});

test("an idle tab takes another tab's newer copy of the same session", () => {
  let mine = r(ticks(start(initialTimer(25), T), T, T + 10_000), { type: "pause", now: T + 10_000 });
  let other = ticks(start(mine, T + 20_000, "b"), T + 20_000, T + 30_000);
  other = r(other, { type: "duration", now: T + 30_000, minutes: 25 });
  mine = r(mine, { type: "sync", sessions: other.sessions });
  assert.equal(mine.activeId, null); assert.equal(only(mine).status, "stopped"); assert.equal(focusSeconds(only(mine)), 20); assert.equal(mine.remainingMs, 1500_000);
  assert.equal(only(start(mine, T + 60_000, "c") && mine).id, "a");
});

test("a running countdown ignores incoming copies of its own session", () => {
  const live = ticks(start(initialTimer(25), T), T, T + 5000);
  const newer = { ...live.sessions[0], status: "stopped", updatedAt: new Date(T + 999_000).toISOString() };
  assert.equal(r(live, { type: "sync", sessions: [newer] }), live);
});
