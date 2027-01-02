import { useEffect, useRef, useState } from "react";
import { audioLevels, follow, lightResponse } from "./audioReactive";
import { createBeam } from "./beamRenderer";
import DeskLamp from "./DeskLamp";
import { lampLayout, type LampLayout } from "./lampLayout";
import "./LampScene.css";

type Mote = { x: number; y: number; depth: number; vx: number; vy: number; phase: number; spin: number; flat: number };

const FRAME_MS = 1000 / 30;
const newMote = (): Mote => ({
  x: Math.random(), y: Math.random(), depth: Math.random() ** 1.7,
  vx: (Math.random() - 0.5) * 2, vy: -0.4 - Math.random(), phase: Math.random() * Math.PI * 2,
  spin: (Math.random() - 0.5) * 2.4, flat: 0.35 + Math.random() * 0.65,
});

/** A soft round speck, drawn once and reused. `core` sets how sharp its centre is. */
function sprite(core: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const paint = canvas.getContext("2d")!;
  const light = paint.createRadialGradient(16, 16, 0, 16, 16, 16);
  light.addColorStop(0, "rgba(255,244,222,1)");
  light.addColorStop(core, "rgba(255,238,208,0.75)");
  light.addColorStop(1, "rgba(255,228,188,0)");
  paint.fillStyle = light;
  paint.fillRect(0, 0, 32, 32);
  return canvas;
}
// A canvas left to size itself grows without limit on scaled displays.
const fill = { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" } as const;

/**
 * Desk lamp, beam, haze and dust, filling its parent. It also tells the parent where
 * the timer text goes, through CSS variables.
 */
export default function LampScene({ chars, reserveBottom = 0 }: { chars: number; reserveBottom?: number }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const lightRef = useRef<HTMLCanvasElement>(null);
  const dustRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<{ width: number; height: number; layout: LampLayout } | null>(null);
  const layoutRef = useRef<typeof view>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const width = root.clientWidth, height = root.clientHeight;
      if (!width || !height) return;
      const layout = lampLayout(width, height, chars, reserveBottom);
      const host = root.parentElement!.style;
      host.setProperty("--content-left", `${layout.content.left}px`);
      host.setProperty("--content-top", `${layout.content.top}px`);
      host.setProperty("--content-right", `${width - layout.content.left - layout.content.width}px`);
      host.setProperty("--content-bottom", `${layout.content.bottom}px`);
      host.setProperty("--clock-size", `${layout.clockSize}px`);
      layoutRef.current = { width, height, layout };
      setView({ width, height, layout });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    measure();
    return () => observer.disconnect();
  }, [chars, reserveBottom]);

  useEffect(() => {
    const root = rootRef.current, lightCanvas = lightRef.current, dustCanvas = dustRef.current;
    const dust = dustCanvas?.getContext("2d");
    if (!root || !lightCanvas || !dustCanvas || !dust) return;
    const beam = createBeam(lightCanvas);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let motes: Mote[] = [];
    let sized: LampLayout | null = null;
    let frame = 0, last = 0, smokeTime = 40, flicker = 1, dipUntil = 0, stir = 1, flow = 1;
    const sharp = sprite(0.55), soft = sprite(0.15);

    const draw = (time: number, seconds: number) => {
      const current = layoutRef.current;
      // Nothing to do while hidden, including behind the fullscreen view.
      if (!current || !root.offsetWidth || root.closest("[inert]")) return;
      const { width, height, layout } = current;
      if (sized !== layout) {
        sized = layout;
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        dustCanvas.width = Math.round(width * ratio);
        dustCanvas.height = Math.round(height * ratio);
        dust.setTransform(ratio, 0, 0, ratio, 0, 0);
        beam?.resize(width, height, layout);
        const count = Math.round(Math.max(110, Math.min(420, width * height / 2200)));
        while (motes.length < count) motes.push(newMote());
        motes = motes.slice(0, count);
      }

      const moving = !still.matches;
      const audio = lightResponse(moving ? audioLevels : { bass: 0, mid: 0, treble: 0, energy: 0, pulse: 0 });
      // A slow waver with a rare shallow dip, like an old filament. Never a flash.
      let target = 1;
      if (moving) {
        target = 0.975 + 0.017 * Math.sin(time / 420) + 0.009 * Math.sin(time / 127);
        if (time > dipUntil && Math.random() < 0.005) dipUntil = time + 90 + Math.random() * 160;
        if (time < dipUntil) target -= 0.08;
      }
      flicker = moving ? flicker + (target - flicker) * 0.4 : 1;
      const level = flicker * audio.brightness;
      // Air has weight: smoke changes pace and stirring gradually, never in jumps.
      flow = follow(flow, audio.smokeSpeed, seconds, 0.12, 0.6);
      stir = follow(stir, audio.turbulence, seconds, 0.35, 0.9);
      smokeTime += seconds * flow;

      beam?.draw({ time: smokeTime, level, beamGain: audio.beam, turbulence: stir, swell: audio.swell });
      root.style.setProperty("--lamp-level", Math.min(1, 0.78 * flicker + (level - flicker) * 0.35).toFixed(3));

      const { mouth, dir, mouthRadius } = layout;
      const reach = Math.hypot(width, height) * 0.62;
      dust.clearRect(0, 0, width, height);
      dust.globalCompositeOperation = "lighter";
      for (const mote of motes) {
        const speed = (2 + mote.depth * 9) * flow * seconds; // nearer motes move faster
        // Nearby motes share the same slow eddies, like dust in real air.
        const eddy = Math.sin(mote.y * 7 + time / 3100) + Math.sin(mote.x * 5 - time / 4300);
        const lift = Math.cos(mote.x * 6 + time / 3700) + Math.cos(mote.y * 4 - time / 2600);
        mote.x = (mote.x + (mote.vx * 0.6 + eddy * 0.8 + Math.sin(time / 900 + mote.phase) * 0.35) * speed / width + 1) % 1;
        mote.y = (mote.y + (mote.vy * 0.7 + lift * 0.55 + Math.cos(time / 1100 + mote.phase) * 0.25) * speed / height + 1) % 1;
        // A beat nudges the dust outward from the shade, nearer motes most.
        const push = audio.swell * (8 + mote.depth * 30) * seconds;
        mote.x = (mote.x + dir.x * push / width + 1) % 1;
        mote.y = (mote.y + dir.y * push / height + 1) % 1;
        const x = mote.x * width, y = mote.y * height;
        const along = (x - mouth.x) * dir.x + (y - mouth.y) * dir.y;
        if (along <= 0) continue;
        const across = ((x - mouth.x) * -dir.y + (y - mouth.y) * dir.x) / ((mouthRadius + along * 0.5) * 1.2);
        const inBeam = 1 - across * across;
        if (inBeam <= 0) continue; // Dust fades away outside the beam.
        const lit = inBeam * inBeam * Math.exp(-along / reach);
        // A turning speck catches the light for a moment.
        const turn = time / 1000 * mote.spin + mote.phase;
        const glint = moving ? Math.max(0, Math.sin(turn * 2.3)) ** 10 : 0;
        const sparkle = 1 + audio.sparkle * 1.6 * Math.max(0, Math.sin(time / 130 + mote.phase * 11));
        const near = mote.depth > 0.86, far = mote.depth < 0.45;
        // Out of focus when very close: large and faint. Far specks are tiny and dim.
        const radius = near ? 2.8 + (mote.depth - 0.86) * 20 : 0.75 + mote.depth * 1.35;
        const strength = near ? 0.3 : far ? 0.55 : 1;
        dust.globalAlpha = Math.min(1, lit * (strength + glint * 0.5) * sparkle * level);
        dust.save();
        dust.translate(x, y);
        dust.rotate(turn);
        const size = radius * 2.6;
        dust.drawImage(near ? soft : sharp, -size / 2, -size * (near ? 1 : mote.flat) / 2, size, size * (near ? 1 : mote.flat));
        dust.restore();
      }
      dust.globalAlpha = 1;
      dust.globalCompositeOperation = "source-over";
    };

    const loop = (time: number) => {
      frame = window.requestAnimationFrame(loop);
      if (time - last < FRAME_MS) return;
      // With reduced motion, redraw only often enough to follow resizing.
      if (still.matches && time - last < 500) return;
      draw(time, still.matches ? 0 : Math.min(0.1, (time - last) / 1000));
      last = time;
    };
    frame = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(frame);
      beam?.dispose();
    };
  }, []);

  return <div ref={rootRef} className="lamp-scene" aria-hidden="true">
    <canvas ref={lightRef} className="lamp-light" style={fill} />
    <canvas ref={dustRef} className="lamp-dust" style={fill} />
    {view && <DeskLamp layout={view.layout} width={view.width} height={view.height} />}
  </div>;
}
