// @ts-nocheck
import assert from "node:assert/strict";
import { it } from "vitest";
import * as y from "../src/sessionSync";
import { timerReducer as r, initialTimer, focusSeconds, mergeStudyLog, dayEntries } from "../src/studySessions";
const rows = new Map(); let offline = false, missing = false, writes = 0;
const fail = () => offline ? { error: { message: "offline" } } : missing ? { error: { code: "PGRST205" } } : null;
const client = { from: () => ({
  upsert: async list => { if (fail()) return fail(); writes++; for (const row of list) { const k = row.user_id + "/" + row.id, old = rows.get(k); if (!old || Date.parse(row.client_updated_at) >= Date.parse(old.client_updated_at)) rows.set(k, structuredClone({ ...row, client_updated_at: row.client_updated_at.replace("Z", "+00:00") })); } return {}; },
  select: () => ({ eq: (_c, uid) => ({ order: () => ({ range: async (a, b) => fail() ?? { data: [...rows.values()].filter(x => x.user_id === uid).slice(a, b + 1) } }) }) }),
}) };
let clock = new Date(2027, 0, 2, 10).getTime();
const device = (user = "u") => {
  const store = new Map(); const d = { state: initialTimer(25), status: "" };
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const activate = () => { globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }; };
  const engine = y.createSessionSync({ client, userId: user, now: () => clock, getSessions: () => d.state.sessions, onStatus: s => d.status = s, onIncoming: sessions => d.act({ type: "sync", sessions }) });
  d.act = a => d.state = r(d.state, a);
  d.push = async () => { activate(); await engine.push(); }; d.pull = async () => { activate(); await engine.pull(); };
  d.run = async seconds => { for (let i = 0; i < seconds; i++) { clock += 1000; d.act({ type: "tick", now: clock, repeat: false, nextId: "n" }); await d.push(); } };
  return d;
};
const test = (name, fn) => it(name, async () => { rows.clear(); offline = missing = false; writes = 0; await fn(); });
const start = (d, id) => d.act({ type: "start", now: clock, id, mode: "Pomodoro" });

test("running session appears on the other device, reported about every 30 s", async () => {
  const a = device(), b = device(); start(a, "s1"); await a.push(); await a.run(90);
  assert.ok(writes >= 3 && writes <= 5, "writes " + writes);
  await b.pull(); assert.equal(b.state.sessions.length, 1); assert.ok(focusSeconds(b.state.sessions[0]) >= 60); assert.equal(b.state.running, false);
  assert.equal(dayEntries(b.state.sessions, clock)[0].live, true); assert.equal(dayEntries(b.state.sessions, clock + 600_000)[0].live, false);
});
test("pause goes up at once; offline work is sent on reconnect", async () => {
  const a = device(), b = device(); start(a, "s1"); await a.push(); offline = true; await a.run(40);
  a.act({ type: "pause", now: clock }); await a.push(); assert.match(a.status, /waiting to sync/);
  offline = false; await a.push(); assert.equal(a.status, ""); await b.pull(); assert.equal(b.state.sessions[0].status, "paused"); assert.equal(focusSeconds(b.state.sessions[0]), 40);
});
test("each device's sessions reach the other, none replaced", async () => {
  const a = device(), b = device(); start(a, "s1"); await a.run(5); start(b, "s2"); await b.run(5);
  await a.push(); await b.push(); await a.pull(); await b.pull();
  assert.deepEqual(a.state.sessions.map(s => s.id).sort(), ["s1", "s2"]); assert.deepEqual(b.state.sessions.map(s => s.id).sort(), ["s1", "s2"]);
  assert.equal(a.state.activeId, "s1"); assert.equal(a.state.running, true);
});
test("a stale copy cannot overwrite a newer one, and nothing echoes back", async () => {
  const a = device(), b = device(); start(a, "s1"); await a.push(); await b.pull(); const before = writes; await b.push(); assert.equal(writes, before);
  await a.run(60); a.act({ type: "duration", now: clock, minutes: 25 }); await a.push();
  const c = device(); c.act({ type: "sync", sessions: b.state.sessions }); await c.push();
  await b.pull(); assert.equal(b.state.sessions[0].status, "stopped"); assert.equal(focusSeconds(b.state.sessions[0]), 60);
  assert.equal([...rows.values()][0].status, "stopped");
});
test("missing table is reported and nothing is lost", async () => {
  const a = device(); missing = true; start(a, "s1"); await a.run(3); assert.match(a.status, /study_sessions\.sql/); assert.equal(a.state.sessions.length, 1);
  missing = false; await a.push(); assert.equal(rows.size, 1);
});
test("reload does not pause a session running on another device", async () => {
  const a = device(), b = device(); start(a, "s1"); await a.run(5); await b.pull();
  b.act({ type: "load", minutes: 25, remaining: 1500, sessions: b.state.sessions, activeId: null }); assert.equal(b.state.sessions[0].status, "running");
});
test("a second account cannot claim this device", async () => {
  device(); assert.equal(y.claimDevice("u"), true); assert.equal(y.claimDevice("other"), false); assert.equal(y.claimDevice("u"), true);
});
test("old history merges without shrinking or doubling", async () => {
  const x = { date: "d", mode: "P", startedAt: "1", seconds: 60 }, longer = { ...x, seconds: 90 }, z = { ...x, startedAt: "2" };
  assert.deepEqual(mergeStudyLog([longer, z], [x]), [longer, z]); assert.deepEqual(mergeStudyLog([x], undefined), [x]);
});
