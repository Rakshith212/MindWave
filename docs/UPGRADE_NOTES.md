# MindWave upgrade notes

## Run locally
- `npm run dev`, then open **http://127.0.0.1:5173/** (Spotify sign-in needs this address).
- `npm test`, `npm run lint`, `npm run build`.

## Supabase
Run `supabase/study_sessions.sql` once in **Supabase Dashboard → SQL Editor**, after
`supabase/mindwave_schema.sql`. It is safe to run again. It adds
`mindwave_study_sessions` with row-level security (read, insert and update your own
rows; no delete), a trigger that ignores older copies, and live updates. The primary
key `(user_id, id)` indexes every query the app makes. Nothing applies it for you.

## Spotify and audio reactivity
- The Spotify player is an embed in a cross-origin frame. This app receives **no audio
  samples** from it, and track metadata is not used as a stand-in.
- The Web Playback SDK is not used. As far as we know its protected playback does not
  expose samples either; this was not re-checked online.
- The lamp reacts only to sound you capture with **Music Sync**: shared tab audio on
  desktop Chrome or Edge (pick the tab playing music and tick “Share tab audio”), or the
  microphone on Android and where tab sharing is unavailable. The microphone also hears
  room noise.
- Spotify's Developer Policy restricts synchronising its recordings with visual media.
  Read the current policy before offering this publicly with Spotify playback.
- For true fullscreen with sync, share **Entire screen** with system audio (Chrome on
  Windows). Sharing the MindWave tab keeps fullscreen inside the browser window.
- Start Music Sync before going fullscreen: the browser's share prompt leaves fullscreen.
- Response: loudness sets overall brightness; bass, mids and treble each follow their own
  recent range (beam, haze movement, dust sparkle); low-frequency hits give a brief swell,
  at most about three a second. Reduced motion ignores the music.
- Music Sync covers whatever is captured, so a song change needs no reconnect.
- No sync status is shown on the clock; the Music Sync card shows whether it is on.

## Study records
- One session per run; a pause keeps the same session. Completed means the countdown
  reached zero. Under 1 minute adds time but is not counted as a session.
- Silence longer than 2 minutes (sleep, suspended tab) pauses the timer and is not
  counted. Shorter gaps are counted.
- Only one tab per browser can run the timer. Two different devices can each run one,
  and both are recorded.
- Days use the device's local time zone. A session past midnight is split, counted on
  its first day and marked completed on its last.
- Records made before session tracking have no end time or completion state. They add
  study time only.

## Finishing a session
- The alarm repeats until you press **Stop alarm** (or Start, Reset or pick a mode), the Spotify player in MindWave is closed and a break message appears.
  Do Not Disturb silences the beeps. Music playing in another tab or app is not stopped.

## Tasks
- At a new day, unfinished tasks carry over. Finished tasks leave the list and appear
  under that date in the Analytics calendar. Records start from this change.

## Known limits
- Tasks, notes, plans and settings are still one cloud record: the last device to save wins.
- The countdown is not shared between devices.
- iPhone Safari has no element fullscreen; the timer fills the page instead.

## Spotify for other people
- Each browser keeps its own Spotify sign-in; it is never uploaded. **Disconnect Spotify**,
  or signing out of MindWave, removes it from that browser.
- While the Spotify app is in Development mode, only accounts added under **User
  Management** can load playlists. Check the current limit in the Spotify dashboard.

## Combined with the live app
- The live sign-in, production server (`npm start`), installable app and styles are kept.
- The desk lamp replaces the flashlight. `src/SpotifyPlayer.tsx` is kept but, as before,
  nothing uses it.
