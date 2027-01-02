// Keeps local sessions and the cloud table in step. Local storage is the offline
// queue: anything not yet acknowledged by the cloud is sent again later.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { StudySession } from "./studySessions";

export const TABLE = "mindwave_study_sessions";
/** How often a running session reports progress. Starts, pauses and finishes go at once. */
export const HEARTBEAT_MS = 30_000;
const PAGE = 1000;
const OWNER_KEY = "mindwave-owner";

type Row = { id: string; mode: string; planned_seconds: number; status: StudySession["status"]; segments: StudySession["segments"]; client_updated_at: string };
type Ack = { sig: string; shape: string; at: number };

const shapeOf = (s: StudySession) => `${s.status}|${s.segments.length}`;
const sigOf = (s: StudySession) => `${s.updatedAt}|${shapeOf(s)}`;

export const fromRow = (row: Row): StudySession => ({
  id: row.id, mode: row.mode, plannedSeconds: row.planned_seconds, status: row.status, segments: row.segments,
  // The database returns a different timestamp spelling; merging compares these as text.
  updatedAt: new Date(row.client_updated_at).toISOString(),
});

/** The first account to sign in on a device owns its data; no other account may receive it. */
export function claimDevice(userId: string) {
  try {
    const owner = localStorage.getItem(OWNER_KEY);
    if (owner === null) localStorage.setItem(OWNER_KEY, userId);
    return owner === null || owner === userId;
  } catch { return false; }
}

export function createSessionSync(options: {
  client: SupabaseClient;
  userId: string;
  getSessions: () => StudySession[];
  onIncoming: (sessions: StudySession[]) => void;
  onStatus: (message: string) => void;
  now?: () => number;
}) {
  const { client, userId, getSessions, onIncoming, onStatus, now = Date.now } = options;
  const key = "mindwave-synced:" + userId;
  let acked: Record<string, Ack> = {};
  try { acked = JSON.parse(localStorage.getItem(key) || "{}") ?? {}; } catch { /* Send everything again. */ }
  const remember = () => { try { localStorage.setItem(key, JSON.stringify(acked)); } catch { /* Resending is harmless. */ } };
  let pushing = false;
  let stopped = false;

  const report = (error: { code?: string; message?: string }, waiting: number) => {
    if (error.code === "42P01" || error.code === "PGRST205") onStatus("Session sync is not set up yet: run supabase/study_sessions.sql.");
    else onStatus(`${waiting || "Some"} session(s) waiting to sync. Will retry.`);
  };

  const push = async () => {
    if (pushing || stopped) return;
    const due = getSessions().filter(s => {
      const ack = acked[s.id];
      return !ack || (ack.sig !== sigOf(s) && (ack.shape !== shapeOf(s) || now() - ack.at >= HEARTBEAT_MS));
    });
    if (!due.length) return;
    pushing = true;
    try {
      for (let i = 0; i < due.length && !stopped; i += 200) {
        const batch = due.slice(i, i + 200);
        // Repeating this is safe: rows are keyed by session id.
        const { error } = await client.from(TABLE).upsert(batch.map(s => ({
          user_id: userId, id: s.id, mode: s.mode, planned_seconds: s.plannedSeconds,
          status: s.status, segments: s.segments, client_updated_at: s.updatedAt,
        })), { onConflict: "user_id,id" });
        if (error) { report(error, due.length - i); return; }
        for (const s of batch) acked[s.id] = { sig: sigOf(s), shape: shapeOf(s), at: now() };
        remember();
        onStatus("");
      }
    } catch { report({}, due.length); }
    finally { pushing = false; }
  };

  const receive = (rows: Row[]) => {
    if (stopped || !rows.length) return;
    const sessions = rows.map(fromRow);
    for (const s of sessions) acked[s.id] = { sig: sigOf(s), shape: shapeOf(s), at: 0 };
    remember();
    onIncoming(sessions);
  };

  const pull = async () => {
    if (stopped) return false;
    try {
      const rows: Row[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await client.from(TABLE)
          .select("id,mode,planned_seconds,status,segments,client_updated_at")
          .eq("user_id", userId).order("id").range(from, from + PAGE - 1);
        if (error) { report(error, 0); return false; }
        rows.push(...(data as Row[]));
        if (data.length < PAGE) break;
      }
      // Anything the cloud no longer has must be sent again.
      const remote = new Set(rows.map(r => r.id));
      for (const id of Object.keys(acked)) if (!remote.has(id)) delete acked[id];
      receive(rows);
      remember();
      onStatus("");
      return true;
    } catch { report({}, 0); return false; }
  };

  return { push, pull, receive, stop: () => { stopped = true; } };
}
