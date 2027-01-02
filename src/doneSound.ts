// The alarm that marks a finished session. It is booked on the audio clock in advance,
// so it starts on time even when the browser slows down a hidden tab, and it repeats
// until something stops it.

let context: AudioContext | null = null;
/** Each alarm and the audio-clock time it starts. */
const alarms = new Map<AudioBufferSourceNode, number>();

/** Call from a click: browsers only allow sound after the user has interacted. */
export function primeDoneSound() {
  try {
    context ??= new AudioContext();
    if (context.state !== "running") void context.resume();
  } catch { /* No audio output; the message and notification still appear. */ }
}

/** One round: two groups of three beeps, then a pause before the next round. */
const BEEPS = [0, 0.28, 0.56, 1.2, 1.48, 1.76];
const LENGTH = 0.18;
const ROUND = 3;

function round(audio: AudioContext) {
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, Math.round(rate * ROUND), rate);
  const samples = buffer.getChannelData(0);
  for (const offset of BEEPS) {
    const from = Math.round(offset * rate), count = Math.round(LENGTH * rate);
    for (let i = 0; i < count; i++) {
      const edge = Math.min(1, i / (rate * 0.015), (count - i) / (rate * 0.04)); // no clicks
      samples[from + i] = 0.35 * edge * Math.sin(2 * Math.PI * 880 * i / rate);
    }
  }
  return buffer;
}

export function stopDoneSound() {
  alarms.forEach((_, alarm) => { alarm.stop(0); alarm.disconnect(); });
  alarms.clear();
}

function book(audio: AudioContext, startAt: number) {
  const alarm = audio.createBufferSource();
  alarm.buffer = round(audio);
  alarm.loop = true;
  alarm.connect(audio.destination);
  alarm.start(startAt);
  alarms.set(alarm, startAt);
  return alarm;
}

/** Called when the countdown ends: rings at once if the booked alarm has not begun,
 *  for example after the audio device changed and its clock fell behind. */
export function ringNow() {
  const audio = context;
  if (!audio) return;
  const now = audio.currentTime, starts = [...alarms.values()];
  if (starts.some(at => at <= now + 0.5)) return;
  const alarm = book(audio, now);
  if (starts.length) alarm.stop(Math.min(...starts)); // the booked one then takes over
}

/** Returns a cancel function. It has no effect once the countdown has reached its end. */
export function scheduleDoneSound(delayMs: number) {
  primeDoneSound();
  const audio = context;
  if (!audio) return () => {};
  const startAt = audio.currentTime + Math.max(0, delayMs) / 1000;
  alarms.forEach((_, previous) => previous.stop(startAt)); // never two alarms at once
  const alarm = book(audio, startAt);
  const due = Date.now() + delayMs;
  return () => {
    // Paused, reset or asleep before the end: silence what was booked.
    if (Date.now() < due - 500) { alarm.stop(0); alarm.disconnect(); alarms.delete(alarm); }
  };
}
