// Timer and session rules. No React and no clock reads: every action carries its own time.

/** A longer silence than this means the device slept or the tab was suspended.
 *  It must stay above 60 s, because browsers may run hidden tabs only once a minute. */
export const GAP_MS = 2 * 60_000;
/** Shorter sessions keep their time but are not counted as sessions. */
export const MIN_COUNTED_SECONDS = 60;

export type Segment = { start: string; end: string };
export type SessionStatus = "running" | "paused" | "completed" | "stopped";
export type StudySession = {
  id: string;
  mode: string;
  plannedSeconds: number;
  /** Stretches of real running time. While running, the last end is the last moment seen. */
  segments: Segment[];
  status: SessionStatus;
  updatedAt: string;
};

export type TimerState = {
  minutes: number;
  remainingMs: number;
  running: boolean;
  completed: boolean;
  sleptNotice: boolean;
  /** Goes up on every finished countdown, including repeats. */
  finishedCount: number;
  deadline: number;
  activeId: string | null;
  sessions: StudySession[];
};

export type TimerAction =
  | { type: "start"; now: number; id: string; mode: string }
  | { type: "pause"; now: number }
  | { type: "tick"; now: number; repeat: boolean; nextId: string }
  | { type: "duration"; now: number; minutes: number }
  | { type: "load"; minutes?: number; remaining?: number; sessions?: unknown; activeId?: unknown; urlMinutes?: number }
  | { type: "sync"; sessions: unknown }
  | { type: "restore"; now: number; minutes?: number; sessions?: unknown };

export const initialTimer = (minutes: number): TimerState => ({
  minutes, remainingMs: minutes * 60_000, running: false, completed: false, sleptNotice: false,
  finishedCount: 0, deadline: 0, activeId: null, sessions: [],
});

const iso = (ms: number) => new Date(ms).toISOString();
const after = (time: string) => iso((Date.parse(time) || 0) + 1);

type LogEntry = { date?: unknown; mode?: unknown; startedAt?: unknown; seconds?: unknown };
/** Union of old-style log entries, so a restore or upload never shortens history. */
export function mergeStudyLog<T extends LogEntry>(local: unknown, incoming: unknown): T[] {
  const byKey = new Map<string, T>();
  for (const list of [local, incoming]) {
    if (!Array.isArray(list)) continue;
    for (const entry of list as T[]) {
      if (!entry) continue;
      const key = String(entry.startedAt || `${entry.date}|${entry.mode}`);
      const kept = byKey.get(key);
      if (!kept || Number(entry.seconds) > Number(kept.seconds)) byKey.set(key, entry);
    }
  }
  return [...byKey.values()].sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
}

export function focusSeconds(session: StudySession) {
  return Math.floor(session.segments.reduce((total, s) => total + Math.max(0, Date.parse(s.end) - Date.parse(s.start)), 0) / 1000);
}

export function readSessions(value: unknown): StudySession[] {
  if (!Array.isArray(value)) return [];
  return (value as StudySession[]).filter(s =>
    s && typeof s.id === "string" && typeof s.mode === "string" && Array.isArray(s.segments) &&
    s.segments.every(g => g && !Number.isNaN(Date.parse(g.start)) && !Number.isNaN(Date.parse(g.end))));
}

/** Union by id; the more recently updated copy wins, so neither side loses a session. */
export function mergeSessions(local: StudySession[], incoming: StudySession[]) {
  const byId = new Map(local.map(s => [s.id, s]));
  for (const session of incoming) {
    const mine = byId.get(session.id);
    if (!mine || session.updatedAt > mine.updatedAt) byId.set(session.id, session);
  }
  return [...byId.values()];
}

function changeActive(state: TimerState, change: (session: StudySession) => StudySession) {
  return state.sessions.map(s => s.id === state.activeId ? change(s) : s);
}

/** Records time up to `now`, stopping at the countdown end and excluding sleep gaps. */
function advance(state: TimerState, now: number): TimerState {
  if (!state.running) return state;
  const active = state.sessions.find(s => s.id === state.activeId);
  const segment = active?.segments.at(-1);
  if (!active || !segment) return { ...state, running: false };
  const lastSeen = Date.parse(segment.end);
  if (now - lastSeen > GAP_MS) {
    return {
      ...state, running: false, sleptNotice: true, remainingMs: state.deadline - lastSeen,
      sessions: changeActive(state, s => ({ ...s, status: "paused", updatedAt: iso(now) })),
    };
  }
  const end = Math.max(lastSeen, Math.min(now, state.deadline));
  const finished = now >= state.deadline;
  return {
    ...state,
    remainingMs: Math.max(0, state.deadline - now),
    running: !finished,
    completed: finished,
    finishedCount: state.finishedCount + (finished ? 1 : 0),
    activeId: finished ? null : state.activeId,
    sessions: changeActive(state, s => ({
      ...s, status: finished ? "completed" : "running", updatedAt: iso(now),
      segments: [...s.segments.slice(0, -1), { start: segment.start, end: iso(end) }],
    })),
  };
}

/** Ends the current session without marking it completed. */
function close(state: TimerState, now: number): TimerState {
  const settled = advance(state, now);
  return {
    ...settled, running: false, activeId: null,
    sessions: changeActive(settled, s => ({ ...s, status: "stopped", updatedAt: iso(now) }))
      .filter(s => s.id !== settled.activeId || focusSeconds(s) > 0),
  };
}

function begin(state: TimerState, now: number, id: string, mode: string): TimerState {
  const planned = state.minutes * 60;
  const remainingMs = state.remainingMs > 0 ? state.remainingMs : planned * 1000;
  const segment = { start: iso(now), end: iso(now) };
  const paused = state.sessions.find(s => s.id === state.activeId && s.plannedSeconds === planned);
  const base = paused ? state : close(state, now);
  return {
    ...base, remainingMs, running: true, completed: false, sleptNotice: false,
    deadline: now + remainingMs, activeId: paused ? paused.id : id,
    sessions: paused
      ? changeActive(state, s => ({ ...s, status: "running", updatedAt: iso(now), segments: [...s.segments, segment] }))
      : [...base.sessions, { id, mode, plannedSeconds: planned, segments: [segment], status: "running", updatedAt: iso(now) }],
  };
}

export function timerReducer(state: TimerState, action: TimerAction): TimerState {
  switch (action.type) {
    case "start":
      return state.running ? state : begin(state, action.now, action.id, action.mode);
    case "pause": {
      const settled = advance(state, action.now);
      if (!settled.running) return settled;
      return { ...settled, running: false, sessions: changeActive(settled, s => ({ ...s, status: "paused" })) };
    }
    case "tick": {
      if (!state.running) return state;
      const slept = action.now - Date.parse(state.sessions.find(s => s.id === state.activeId)?.segments.at(-1)?.end ?? "") > GAP_MS;
      const sameSecond = Math.ceil((state.deadline - action.now) / 1000) === Math.ceil(state.remainingMs / 1000);
      if (sameSecond && !slept && action.now < state.deadline) return state;
      const next = advance(state, action.now);
      if (!next.completed || !action.repeat) return next;
      const mode = state.sessions.find(s => s.id === state.activeId)!.mode;
      return begin({ ...next, remainingMs: 0 }, action.now, action.nextId, mode);
    }
    case "duration": {
      const closed = close(state, action.now);
      return { ...closed, minutes: action.minutes, remainingMs: action.minutes * 60_000, completed: false, sleptNotice: false };
    }
    case "load": {
      // A session that was running when the app closed comes back paused.
      // Only this device's own session is changed; another device may be running the rest.
      const sessions = readSessions(action.sessions).map(s => s.id === action.activeId && s.status === "running" ? { ...s, status: "paused" as const, updatedAt: after(s.updatedAt) } : s);
      const active = sessions.find(s => s.id === action.activeId && s.status === "paused");
      const url = action.urlMinutes;
      const minutes = url ?? (action.minutes && action.minutes > 0 ? action.minutes : state.minutes);
      const remaining = url === undefined && action.remaining !== undefined && action.remaining >= 0 ? action.remaining : minutes * 60;
      return {
        ...initialTimer(minutes), remainingMs: remaining * 1000,
        activeId: url === undefined && active ? active.id : null,
        sessions: url !== undefined && active ? sessions.map(s => s.id === active.id ? { ...s, status: "stopped", updatedAt: after(s.updatedAt) } : s) : sessions,
      };
    }
    case "sync": {
      // A running countdown is never changed. While idle, a newer copy of the unfinished
      // session (for example from another tab that went on with it) replaces ours.
      const sessions = mergeSessions(state.sessions, readSessions(action.sessions).filter(s => !state.running || s.id !== state.activeId));
      const same = sessions.length === state.sessions.length && sessions.every((s, i) => s === state.sessions[i]);
      if (same) return state;
      const mine = state.sessions.find(s => s.id === state.activeId);
      const updated = sessions.find(s => s.id === state.activeId);
      if (state.running || !updated || updated === mine) return { ...state, sessions };
      const over = updated.status === "completed" || updated.status === "stopped";
      const left = over ? state.minutes * 60 : Math.max(0, updated.plannedSeconds - focusSeconds(updated));
      return { ...state, sessions, activeId: over ? null : state.activeId, remainingMs: left * 1000 };
    }
    case "restore": {
      const paused = timerReducer(state, { type: "pause", now: action.now });
      const sessions = mergeSessions(paused.sessions, readSessions(action.sessions));
      // An unfinished session on this device outranks the saved countdown from the cloud.
      if (paused.activeId) return { ...paused, sessions };
      const minutes = action.minutes ?? paused.minutes;
      return { ...paused, sessions, minutes, remainingMs: minutes === paused.minutes ? paused.remainingMs : minutes * 60_000 };
    }
  }
}

export type DayEntry = {
  id: string; date: string; seconds: number; mode: string;
  startedAt: string; endedAt: string; live: boolean; status: SessionStatus;
};

const dayKey = (date: Date) => date.toLocaleDateString("en-CA");

/** One entry per session per local day, so time past midnight counts on the new day. */
export function dayEntries(sessions: StudySession[], now = Date.now()): DayEntry[] {
  return sessions.flatMap(session => {
    const days = new Map<string, { ms: number; start: number; end: number }>();
    for (const segment of session.segments) {
      let from = Date.parse(segment.start);
      const to = Date.parse(segment.end);
      while (from < to) {
        const date = new Date(from);
        const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
        const until = Math.min(to, midnight);
        const day = days.get(dayKey(date)) ?? { ms: 0, start: from, end: until };
        days.set(dayKey(date), { ms: day.ms + until - from, start: day.start, end: until });
        from = until;
      }
    }
    return [...days].map(([date, d]) => ({
      id: session.id, date, seconds: Math.floor(d.ms / 1000), mode: session.mode,
      startedAt: iso(d.start), endedAt: iso(d.end), live: session.status === "running" && now - Date.parse(session.segments.at(-1)!.end) < GAP_MS, status: session.status,
    })).filter(entry => entry.seconds > 0);
  });
}
