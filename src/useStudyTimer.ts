import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { initialTimer, timerReducer } from "./studySessions";

const newId = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export function useStudyTimer(startMinutes: number, mode: string, repeat: boolean) {
  const [state, dispatch] = useReducer(timerReducer, startMinutes, initialTimer);

  useEffect(() => {
    if (!state.running) return;
    const id = window.setInterval(() => dispatch({ type: "tick", now: Date.now(), repeat, nextId: newId() }), 250);
    return () => window.clearInterval(id);
  }, [state.running, repeat]);

  const sync = useCallback((sessions: unknown) => dispatch({ type: "sync", sessions }), []);

  // Only one tab on this device may run the timer, so study time is never counted twice.
  // The lock frees itself if the tab closes.
  const release = useRef<(() => void) | null>(null);
  const [otherTab, setOtherTab] = useState(false);
  useEffect(() => {
    if (state.running) return;
    release.current?.();
    release.current = null;
  }, [state.running]);
  const start = (before?: () => void) => {
    const begin = () => {
      setOtherTab(false);
      before?.();
      dispatch({ type: "start", now: Date.now(), id: newId(), mode });
    };
    if (!navigator.locks) return begin();
    void navigator.locks.request("mindwave-timer", { ifAvailable: true }, lock => {
      if (!lock) { setOtherTab(true); return; }
      begin();
      return new Promise<void>(resolve => { release.current = resolve; });
    });
  };

  return {
    ...state,
    sync,
    otherTab,
    remaining: Math.ceil(state.remainingMs / 1000),
    /** `before` runs once starting is allowed, to pick up what other tabs saved. */
    toggle: (before?: () => void) => state.running ? dispatch({ type: "pause", now: Date.now() }) : start(before),
    setDuration: (minutes: number) => dispatch({ type: "duration", now: Date.now(), minutes }),
    load: (saved: { minutes?: number; remaining?: number; sessions?: unknown; activeId?: unknown; urlMinutes?: number }) => dispatch({ type: "load", ...saved }),
    restore: (saved: { minutes?: number; sessions?: unknown }) => dispatch({ type: "restore", now: Date.now(), ...saved }),
  };
}
