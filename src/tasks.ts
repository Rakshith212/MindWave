// The daily task reset and the record of finished tasks, keyed by local date.

export type TaskHistory = Record<string, string[]>;
export type TaskDay = { tasks: string[]; done: string[]; taskDate: string };

/** Union per date, so neither side loses a finished task. */
export function mergeHistory(...sources: unknown[]): TaskHistory {
  const merged: TaskHistory = {};
  for (const source of sources) {
    if (!source || typeof source !== "object") continue;
    for (const [date, list] of Object.entries(source as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      const names = list.filter((name): name is string => typeof name === "string");
      if (names.length) merged[date] = [...new Set([...(merged[date] ?? []), ...names])];
    }
  }
  return merged;
}

/**
 * On a new day, unfinished tasks carry over and finished ones move to the record of
 * the day they were on the list. Returns `finished` empty when nothing changed.
 */
export function rollover(day: TaskDay, today: string): TaskDay & { finished: TaskHistory } {
  if (!(day.taskDate < today)) return { ...day, finished: {} };
  const finished = day.tasks.filter(task => day.done.includes(task));
  return {
    tasks: day.tasks.filter(task => !day.done.includes(task)),
    done: [],
    taskDate: today,
    finished: finished.length ? { [day.taskDate]: finished } : {},
  };
}
