// Calendar and summary figures. Dates are local "YYYY-MM-DD" keys throughout.
import { MIN_COUNTED_SECONDS, type DayEntry } from "./studySessions.ts";

export type Entry = Omit<DayEntry, "status"> & { status: string; legacy: boolean };
export type DayStats = { seconds: number; sessions: number; completed: number };

export const dateKey = (date: Date) => date.toLocaleDateString("en-CA");
/** Noon avoids a daylight-saving change moving the date. */
export const fromKey = (key: string) => new Date(key + "T12:00:00");
export const addDays = (key: string, days: number) => {
  const date = fromKey(key);
  date.setDate(date.getDate() + days);
  return dateKey(date);
};

/**
 * A session counts once, on the day it began, and as completed on the day it finished.
 * Older log entries add study time only: they never recorded whether a session finished.
 */
export function dayStats(entries: Entry[]) {
  const days = new Map<string, DayStats>();
  const day = (key: string) => {
    let stats = days.get(key);
    if (!stats) days.set(key, stats = { seconds: 0, sessions: 0, completed: 0 });
    return stats;
  };
  const sessions = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (!(entry.seconds > 0)) continue;
    day(entry.date).seconds += entry.seconds;
    if (!entry.legacy) sessions.set(entry.id, [...(sessions.get(entry.id) ?? []), entry]);
  }
  for (const parts of sessions.values()) {
    const ordered = [...parts].sort((a, b) => a.date.localeCompare(b.date));
    if (ordered.reduce((n, part) => n + part.seconds, 0) < MIN_COUNTED_SECONDS) continue;
    day(ordered[0].date).sessions += 1;
    if (ordered[0].status === "completed") day(ordered.at(-1)!.date).completed += 1;
  }
  return days;
}

/** Weeks start on Monday; `null` pads the days before the first of the month. */
export function monthCells(year: number, month: number): (string | null)[] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  return [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => dateKey(new Date(year, month, i + 1)))];
}

export function weekOf(key: string): [string, string] {
  const start = addDays(key, -((fromKey(key).getDay() + 6) % 7));
  return [start, addDays(start, 6)];
}

export function monthRange(year: number, month: number): [string, string] {
  return [dateKey(new Date(year, month, 1)), dateKey(new Date(year, month + 1, 0))];
}

/** The daily average covers the days of the period that have begun. */
export function summarise(days: Map<string, DayStats>, [from, to]: [string, string], today: string) {
  let total = 0, sessions = 0, completed = 0, elapsed = 0;
  let best: { date: string; seconds: number } | null = null;
  for (let key = from; key <= to; key = addDays(key, 1)) {
    if (key <= today) elapsed++;
    const stats = days.get(key);
    if (!stats) continue;
    total += stats.seconds;
    sessions += stats.sessions;
    completed += stats.completed;
    if (stats.seconds > (best?.seconds ?? 0)) best = { date: key, seconds: stats.seconds };
  }
  return { total, sessions, completed, average: elapsed ? Math.round(total / elapsed) : 0, best };
}

/** 0 means nothing recorded. */
export const heatLevel = (seconds: number) => seconds <= 0 ? 0 : seconds < 3600 ? 1 : seconds < 7200 ? 2 : seconds < 14400 ? 3 : 4;

export function statusLabel(entry: Entry, activeId: string | null) {
  if (entry.legacy) return "Older record";
  if (entry.status === "completed") return "Completed";
  if (entry.status === "stopped") return "Stopped";
  if (entry.status === "running") return entry.live ? "In progress" : "Interrupted";
  return entry.id === activeId ? "Paused" : "Interrupted";
}

export function formatStudy(seconds: number) {
  const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60);
  return hours ? `${hours}h ${minutes}m` : minutes ? `${minutes}m` : `${seconds}s`;
}
