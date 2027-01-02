// Safety copies of study data. Only the study-data keys below are ever read:
// Spotify tokens and the Supabase session are never copied or exported.
const DATA_KEY = "study-space-data";
const ORIGINAL_KEY = "mindwave-backup-original";
const REPLACED_KEY = "mindwave-backup-replaced";
const MAX_REPLACED = 5;

type Entry = { startedAt?: unknown; seconds?: unknown };

function parse(raw: string | null): unknown {
  if (raw === null) return null;
  try { return JSON.parse(raw); } catch { return { unreadable: raw }; }
}

/** Keeps the first copy ever seen on this device. It is never overwritten. */
export function snapshotOriginal() {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (raw !== null && localStorage.getItem(ORIGINAL_KEY) === null) localStorage.setItem(ORIGINAL_KEY, raw);
  } catch { /* Storage is full or blocked; the app must still start. */ }
}

/** True when replacing local history with the incoming one would drop or shorten an entry. */
export function wouldLoseHistory(local: unknown, incoming: unknown) {
  const entries = (data: unknown): Entry[] => {
    const log = (data as { studyLog?: unknown } | null)?.studyLog;
    return Array.isArray(log) ? log as Entry[] : [];
  };
  const kept = new Map(entries(incoming).map(e => [e.startedAt, Number(e.seconds)]));
  return entries(local).some(e => !((kept.get(e.startedAt) ?? -1) >= Number(e.seconds)));
}

/**
 * Call before cloud data replaces local data. Throws if a needed copy cannot be
 * stored, so the caller can leave local data untouched.
 */
export function backupBeforeRestore(incoming: unknown) {
  const raw = localStorage.getItem(DATA_KEY);
  if (raw === null) return;
  const local = parse(raw);
  if (!wouldLoseHistory(local, incoming)) return;
  const saved = parse(localStorage.getItem(REPLACED_KEY));
  const copies = Array.isArray(saved) ? saved : [];
  copies.push({ savedAt: new Date().toISOString(), data: local });
  localStorage.setItem(REPLACED_KEY, JSON.stringify(copies.slice(-MAX_REPLACED)));
}

export function buildExport(cloud: unknown) {
  return {
    app: "MindWave",
    exportedAt: new Date().toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    current: parse(localStorage.getItem(DATA_KEY)),
    original: parse(localStorage.getItem(ORIGINAL_KEY)),
    replacedByCloud: parse(localStorage.getItem(REPLACED_KEY)),
    cloud,
  };
}
