import { describe, expect, it } from "vitest";
import { bandLevels, createAnalysis, follow, lightResponse, MIN_BEAT_SECONDS, SILENCE } from "../src/audioReactive";
import { lampLayout } from "../src/lampLayout";

const spectrum = (fromHz: number, toHz: number) => Uint8Array.from({ length: 512 }, (_, i) => i * 46.875 >= fromHz && i * 46.875 <= toHz ? 255 : 0);
const levels = (bins: Uint8Array) => bandLevels(bins, 48000, 1024);
const idle = { bass: 0, mid: 0, treble: 0, energy: 0, pulse: 0 };

describe("audio mapping", () => {
  it("separates bass, mids and treble", () => {
    expect(levels(spectrum(40, 240)).bass).toBeGreaterThan(0.6);
    expect(levels(spectrum(40, 240)).treble).toBe(0);
    expect(levels(spectrum(500, 3500)).mid).toBeGreaterThan(0.6);
    expect(levels(spectrum(5000, 11000)).treble).toBeGreaterThan(0.6);
    expect(levels(new Uint8Array(512))).toEqual({ bass: 0, mid: 0, treble: 0, energy: 0 });
  });
  it("is calm in silence and bounded at full volume", () => {
    expect(lightResponse(idle)).toEqual({ brightness: 1, beam: 1, smokeSpeed: 1, turbulence: 1, sparkle: 0, swell: 0 });
    const loud = lightResponse({ bass: 1, mid: 1, treble: 1, energy: 1, pulse: 1 });
    expect(loud.brightness).toBeLessThanOrEqual(1.8);
    expect(loud.smokeSpeed).toBeGreaterThan(1);
  });
  it("rises quickly and settles smoothly back to idle", () => {
    expect(follow(0, 1, 0.033)).toBeGreaterThan(0.5);
    let value = 1;
    for (let i = 0; i < 90; i++) value = follow(value, 0, 0.033);
    expect(value).toBeLessThan(0.01);
    expect(follow(1, 0, 0.033)).toBeGreaterThan(0.8);
  });
});

describe("live analysis", () => {
  const STEP = 0.025;
  const wave = (amplitude: number) => Float32Array.from({ length: 2048 }, (_, i) => amplitude * Math.sin(i / 7));
  const bins = (low: number, mid = 0) => Uint8Array.from({ length: 1024 }, (_, i) => i < 10 ? low : i < 170 ? mid : 0);
  const run = (a: ReturnType<typeof createAnalysis>, frames: number, b: Uint8Array, w: Float32Array) => {
    let result = a.step(b, w, STEP);
    for (let i = 1; i < frames; i++) result = a.step(b, w, STEP);
    return { ...result.levels, audible: result.audible };
  };
  const fresh = () => createAnalysis(48000, 2048, SILENCE.tab);

  it("stays idle in silence, even with noise in the spectrum", () => {
    expect(run(fresh(), 80, bins(120, 90), wave(0.001))).toMatchObject({ audible: false, bass: 0, mid: 0, energy: 0, pulse: 0 });
  });
  it("shows a loud song as stronger than a quiet one", () => {
    const quiet = run(fresh(), 80, bins(150, 120), wave(0.02)), loud = run(fresh(), 80, bins(150, 120), wave(0.5));
    expect(loud.energy).toBeGreaterThan(quiet.energy + 0.3);
    expect(quiet.energy).toBeGreaterThan(0);
  });
  it("pulses on hits, at most about three times a second, and not on a held note", () => {
    const a = fresh();
    let beats = 0, high = false;
    for (let i = 0; i < 200; i++) { // 5 s with a hit every 0.1 s
      const { levels } = a.step(bins(i % 4 === 0 ? 230 : 40), wave(0.3), STEP);
      if (levels.pulse > 0.3 && !high) beats++;
      high = levels.pulse > 0.3;
    }
    expect(beats).toBeGreaterThan(5);
    expect(beats).toBeLessThanOrEqual(Math.ceil(5 / MIN_BEAT_SECONDS));
    expect(run(fresh(), 120, bins(200), wave(0.3)).pulse).toBeLessThan(0.05);
  });
  it("lifts for a louder passage of an already loud song", () => {
    const a = fresh();
    const verse = run(a, 400, bins(180, 140), wave(0.2)).energy;
    const chorus = run(a, 20, bins(180, 140), wave(0.4)).energy;
    expect(chorus).toBeGreaterThan(verse + 0.15);
  });
  it("settles to idle on pause and responds again on resume", () => {
    const a = fresh();
    expect(run(a, 60, bins(200, 150), wave(0.4)).energy).toBeGreaterThan(0.6);
    const paused = run(a, 200, bins(0), wave(0));
    expect(Math.max(paused.bass, paused.mid, paused.energy, paused.pulse)).toBeLessThan(0.01);
    expect(run(a, 40, bins(200, 150), wave(0.4)).energy).toBeGreaterThan(0.6);
  });
});

describe("lamp layout", () => {
  for (const [w, h, chars] of [[1920, 1080, 5], [1366, 768, 5], [768, 1024, 5], [390, 844, 7], [844, 390, 7], [552, 470, 5], [285, 540, 5]]) {
    it(`keeps lamp and clock apart at ${w}x${h}`, () => {
      const l = lampLayout(w, h, chars, 92);
      const clockWidth = l.clockSize * chars * 0.56, centre = l.content.left + l.content.width / 2;
      expect(clockWidth).toBeLessThanOrEqual(l.content.width);
      expect(centre - clockWidth / 2).toBeGreaterThanOrEqual(0);
      // The bulb stays above the text, and the base on screen and left of it.
      expect(l.mouth.y).toBeLessThan(l.content.top);
      expect(l.base.x - l.unit * 0.115).toBeGreaterThanOrEqual(0);
      if (w / h >= 1.15) {
        expect(l.base.x).toBeLessThan(l.content.left);
        expect(l.elbow.x).toBeLessThan(l.content.left);
      }
    });
  }
});
