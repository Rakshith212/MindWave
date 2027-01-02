// Analyses real audio samples captured from the microphone or a shared tab.
// Spotify's embedded player gives this app no audio data, so nothing here uses it.

export type AudioSource = "mic" | "tab";
export type Levels = { bass: number; mid: number; treble: number; energy: number; pulse: number };

const SILENT: Levels = { bass: 0, mid: 0, treble: 0, energy: 0, pulse: 0 };
const HEARING_HOLD_MS = 1500;
/** Beats closer than this are merged, so the light never pulses more than 3 times a second. */
export const MIN_BEAT_SECONDS = 0.34;
/** Quieter than this (root mean square) counts as silence. A microphone has more hiss. */
export const SILENCE = { tab: 0.002, mic: 0.008 };

/** Average strength of each frequency band, 0 to 1, from an AnalyserNode's byte spectrum. */
export function bandLevels(bins: Uint8Array, sampleRate: number, fftSize: number) {
  const hzPerBin = sampleRate / fftSize;
  const band = (fromHz: number, toHz: number) => {
    const from = Math.max(1, Math.round(fromHz / hzPerBin));
    const to = Math.min(bins.length, Math.max(from + 1, Math.round(toHz / hzPerBin)));
    let sum = 0;
    for (let i = from; i < to; i++) sum += bins[i];
    return sum / (to - from) / 255;
  };
  const bass = band(30, 250), mid = band(250, 4000), treble = band(4000, 12000);
  return { bass, mid, treble, energy: Math.min(1, (bass * 0.55 + mid * 0.35 + treble * 0.1) * 1.5) };
}

/** Moves quickly toward louder values and slowly back, independent of frame rate. */
export function follow(previous: number, next: number, seconds: number, attack = 0.04, release = 0.3) {
  return previous + (next - previous) * (1 - Math.exp(-seconds / (next > previous ? attack : release)));
}

/**
 * Turns successive analyser frames into scene levels.
 * - energy is absolute loudness, so a quiet song stays gentler than a loud one.
 * - bass, mid and treble follow their own recent range, so any mix shows movement.
 * - pulse marks sudden low-frequency onsets: kick drums and similar hits.
 */
export function createAnalysis(sampleRate: number, fftSize: number, silence: number) {
  const names = ["bass", "mid", "treble"] as const;
  const range = { bass: [0, 0], mid: [0, 0], treble: [0, 0] }; // [recent low, recent high]
  const levels: Levels = { ...SILENT };
  const hzPerBin = sampleRate / fftSize;
  const lowFrom = Math.max(1, Math.round(30 / hzPerBin)), lowTo = Math.round(200 / hzPerBin) + 1;
  let previous: Uint8Array | null = null;
  let fluxAverage = 0, fluxSpread = 0, sinceBeat = 1, beat = 0;
  let usualDb: number | null = null; // the track's recent average level

  return {
    step(bins: Uint8Array, wave: Float32Array, seconds: number) {
      let squares = 0;
      for (const sample of wave) squares += sample * sample;
      const rms = Math.sqrt(squares / (wave.length || 1));
      const audible = rms > silence;
      // -48 dB and below reads as 0, -10 dB and above as 1.
      // Streaming services play most songs at a similar level, so overall loudness is
      // blended with how this moment compares with the last few seconds.
      let loudness = 0;
      if (audible) {
        const db = 20 * Math.log10(rms);
        usualDb = usualDb === null ? db : follow(usualDb, db, seconds, 5, 5);
        const absolute = Math.min(1, Math.max(0, (db + 48) / 38));
        const relative = Math.min(1, Math.max(0, 0.5 + (db - usualDb) / 10));
        loudness = 0.62 * absolute + 0.38 * relative * Math.min(1, absolute * 3);
      }

      const raw = bandLevels(bins, sampleRate, fftSize);
      const target = { bass: 0, mid: 0, treble: 0 };
      for (const name of names) {
        const value = audible ? raw[name] : 0;
        const r = range[name];
        r[1] = Math.max(value, r[1] - seconds * 0.06);
        r[0] = Math.min(value, r[0] + seconds * 0.06);
        const floor = r[0] * 0.8;
        // A nearly empty band stays near zero instead of being stretched up.
        target[name] = Math.max(0, Math.min(1, (value - floor) / Math.max(0.15, r[1] - floor))) * Math.min(1, value * 4);
      }

      let flux = 0;
      if (previous) for (let i = lowFrom; i < lowTo; i++) flux += Math.max(0, bins[i] - previous[i]);
      flux /= (lowTo - lowFrom) * 255;
      previous = bins.slice();
      sinceBeat += seconds;
      beat *= Math.exp(-seconds / 0.16);
      if (audible && sinceBeat >= MIN_BEAT_SECONDS && flux > fluxAverage * 1.5 + fluxSpread * 1.5 + 0.025) {
        beat = Math.min(1, 0.45 + (flux - fluxAverage) * 3);
        sinceBeat = 0;
      }
      fluxSpread = follow(fluxSpread, Math.abs(flux - fluxAverage), seconds, 0.9, 0.9);
      fluxAverage = follow(fluxAverage, flux, seconds, 0.6, 0.6);

      levels.bass = follow(levels.bass, target.bass, seconds, 0.035, 0.22);
      levels.mid = follow(levels.mid, target.mid, seconds, 0.07, 0.35);
      levels.treble = follow(levels.treble, target.treble, seconds, 0.03, 0.18);
      levels.energy = follow(levels.energy, loudness, seconds, 0.12, 0.6);
      levels.pulse = follow(levels.pulse, beat, seconds, 0.018, 0.13);
      return { levels, audible };
    },
  };
}

/** How measurements change the scene. Silence gives the calm idle values. */
export function lightResponse(l: Levels) {
  return {
    brightness: 1 + 0.4 * l.energy + 0.14 * l.bass + 0.26 * l.pulse,
    beam: 1 + 0.45 * l.mid,
    smokeSpeed: 1 + 1.2 * l.bass + 1.6 * l.pulse,
    turbulence: 1 + 1.1 * l.mid,
    sparkle: l.treble,
    swell: l.pulse,
  };
}

export const audioLevels: Levels = { ...SILENT };

type Snapshot = { source: AudioSource | null; hearing: boolean };
let snapshot: Snapshot = { source: null, hearing: false };
const listeners = new Set<() => void>();
const publish = (next: Snapshot) => {
  if (next.source === snapshot.source && next.hearing === snapshot.hearing) return;
  snapshot = next;
  listeners.forEach(listener => listener());
};
export const audioSnapshot = () => snapshot;
export function subscribeAudio(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

let release: (() => void) | null = null;

// A private tag on this tab, so a capture can be recognised as capturing itself.
const TAB_ID = Math.random().toString(36).slice(2);
type HandleDevices = MediaDevices & { setCaptureHandleConfig?: (config: { handle: string; permittedOrigins: string[] }) => void };
type HandleTrack = MediaStreamTrack & { getCaptureHandle?: () => { handle?: string } | null };
if (typeof navigator !== "undefined") (navigator.mediaDevices as HandleDevices | undefined)?.setCaptureHandleConfig?.({ handle: TAB_ID, permittedOrigins: ["*"] });
let thisTab = false;
/** True while this very tab is being shared, which stops true fullscreen in Chrome. */
export const isSharingThisTab = () => thisTab;

export function stopAudio() {
  thisTab = false;
  release?.();
  release = null;
  Object.assign(audioLevels, SILENT); // The scene eases back to idle on its own.
  publish({ source: null, hearing: false });
}

/** Must be called from a click. `onFrame` receives the smoothed levels. */
export async function startAudio(source: AudioSource, onFrame?: (levels: Levels) => void) {
  stopAudio();
  const clean = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  let stream: MediaStream;
  let shared = false;
  if (source === "mic") {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Microphone capture is not available in this browser.");
    stream = await navigator.mediaDevices.getUserMedia({ audio: clean, video: false });
  } else {
    stream = await navigator.mediaDevices.getDisplayMedia({
      // Sharing the whole screen with system audio keeps true fullscreen working. Chrome
      // offers that audio on Windows and ChromeOS; elsewhere open the picker on tabs.
      video: { displaySurface: /Windows|CrOS/.test(navigator.userAgent) ? "monitor" : "browser" }, audio: clean,
      // Either this tab (the Spotify player) or another music tab can be picked, and
      // the browser may offer to switch between them without turning sync off.
      ...{ selfBrowserSurface: "include", surfaceSwitching: "include", systemAudio: "include" },
    });
    // Must be read before the video track is stopped. Where the browser cannot tell,
    // assume it is this tab, where the Spotify player is.
    const video = stream.getVideoTracks()[0] as HandleTrack | undefined;
    const surface = video?.getSettings?.().displaySurface;
    const sharedSelf = surface === "monitor" || surface === "window" ? false
      : video?.getCaptureHandle ? video.getCaptureHandle()?.handle === TAB_ID : true;
    stream.getVideoTracks().forEach(track => track.stop());
    shared = sharedSelf;
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach(track => track.stop());
      throw new Error("No audio was shared. Pick “Entire screen” and turn on “Share system audio”, or a tab with “Share tab audio”.");
    }
  }
  let context: AudioContext;
  try {
    context = new AudioContext();
    await context.resume();
  } catch (error) {
    stream.getTracks().forEach(track => track.stop());
    throw error;
  }
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0; // Smoothing happens in createAnalysis.
  context.createMediaStreamSource(stream).connect(analyser);
  const bins = new Uint8Array(analyser.frequencyBinCount);
  const wave = new Float32Array(analyser.fftSize);
  const analysis = createAnalysis(context.sampleRate, analyser.fftSize, SILENCE[source]);
  // Browsers may suspend audio processing, for example after sleep or a device change.
  const wake = () => { if (context.state !== "running" && context.state !== "closed") void context.resume(); };
  context.addEventListener("statechange", wake);
  document.addEventListener("visibilitychange", wake);
  let last = performance.now(), heard = -Infinity;
  const id = window.setInterval(() => {
    const now = performance.now(), seconds = Math.min(0.2, (now - last) / 1000);
    last = now;
    analyser.getByteFrequencyData(bins);
    analyser.getFloatTimeDomainData(wave);
    const { levels, audible } = analysis.step(bins, wave, seconds);
    Object.assign(audioLevels, levels);
    if (audible) heard = now;
    publish({ source, hearing: now - heard < HEARING_HOLD_MS });
    onFrame?.(audioLevels);
  }, 25);
  release = () => {
    window.clearInterval(id);
    context.removeEventListener("statechange", wake);
    document.removeEventListener("visibilitychange", wake);
    stream.getTracks().forEach(track => track.stop());
    void context.close();
  };
  stream.getAudioTracks().forEach(track => track.addEventListener("ended", stopAudio, { once: true }));
  thisTab = shared;
  publish({ source, hearing: false });
}
