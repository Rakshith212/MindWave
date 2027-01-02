import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSessionSync, TABLE } from "./sessionSync";
import type { StudySession } from "./studySessions";

/** Syncs sessions while `userId` is set. Returns a message only when something needs attention. */
export function useSessionSync(client: SupabaseClient | null, userId: string | null, sessions: StudySession[], onIncoming: (sessions: StudySession[]) => void) {
  const [status, setStatus] = useState("");
  const [pulledFor, setPulledFor] = useState<string | null>(null);
  const latest = useRef({ sessions, onIncoming });
  const sync = useRef<ReturnType<typeof createSessionSync> | null>(null);

  useEffect(() => {
    latest.current = { sessions, onIncoming };
    void sync.current?.push();
  }, [sessions, onIncoming]);

  useEffect(() => {
    if (!client || !userId) return;
    const engine = createSessionSync({
      client, userId, onStatus: setStatus,
      getSessions: () => latest.current.sessions,
      onIncoming: incoming => latest.current.onIncoming(incoming),
    });
    sync.current = engine;
    const refresh = async () => { if (await engine.pull()) setPulledFor(userId); await engine.push(); };
    const channel = client.channel(`mindwave-sessions-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: TABLE, filter: `user_id=eq.${userId}` },
        payload => { if (payload.new && "id" in payload.new) engine.receive([payload.new as Parameters<typeof engine.receive>[0][number]]); })
      .subscribe(state => { if (state === "SUBSCRIBED") void refresh(); });
    void refresh();
    const retry = window.setInterval(() => void engine.push(), 10_000);
    // A fallback in case live updates drop.
    const poll = window.setInterval(() => void refresh(), 60_000);
    const wake = () => void refresh();
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    return () => {
      engine.stop();
      sync.current = null;
      window.clearInterval(retry);
      window.clearInterval(poll);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
      void client.removeChannel(channel);
      setStatus("");
    };
  }, [client, userId]);

  return { status, pulled: pulledFor !== null && pulledFor === userId };
}
