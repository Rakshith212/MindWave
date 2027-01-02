// Warm beam and drifting haze, drawn on the GPU. Two layers of warped noise give
// soft, uneven smoke that never visibly repeats.
import type { LampLayout } from "./lampLayout";

const VERTEX = "attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }";

const FRAGMENT = `
precision mediump float;
uniform vec2 size, mouth, dir;
uniform float scale, radius, reach, time, level, beamGain, turbulence, swell;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return v;
}

// Thin, bright filaments along the middle of a noise field.
float wisp(vec2 p) {
  float n = 1.0 - abs(fbm(p) * 2.1 - 1.0);
  return n * n * n * n;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * scale - gl_FragCoord.y) / scale;
  vec2 rel = p - mouth;
  float along = dot(rel, dir);
  float across = dot(rel, vec2(-dir.y, dir.x));
  float ahead = max(along, 0.0);

  // The cone opens from the lip of the shade: a brighter heart and a soft penumbra.
  float halfWidth = radius * 0.92 + ahead * 0.5;
  float x = across / (halfWidth * 1.2);
  float body = max(0.0, 1.0 - x * x);
  body *= body;
  float heart = exp(-x * x * 7.0);
  float wide = max(0.0, 1.0 - x * x * 0.45);
  float start = smoothstep(-radius * 0.15, radius * 0.9, along);
  // Light thins out as the cone spreads it over a wider area.
  float fall = start * exp(-ahead / reach) * mix(1.0, radius / (radius + ahead * 0.22), 0.55);

  // Faint shafts radiating from the bulb, drifting very slowly.
  float fan = across / (radius + ahead * 0.5);
  float shafts = 0.86 + 0.28 * noise(vec2(fan * 5.0 + time * 0.07, time * 0.045));

  // Smoke rises with the warm air: large soft billows, curls, then fine filaments.
  vec2 q = p / (radius * 5.0);
  vec2 rise = vec2(0.0, time * 0.05);
  vec2 bend = vec2(fbm(q + rise * 1.3), fbm(q + vec2(5.2, 1.3) + rise)) - 0.5;
  vec2 curl = vec2(fbm(q * 2.0 + bend * 2.0 + rise * 2.0), fbm(q * 2.0 + vec2(8.3, 2.8) - bend * 2.0 + rise * 1.6)) - 0.5;
  float far = fbm(q * 0.9 + bend * turbulence * 1.5 + rise * 0.8 - vec2(time * 0.022, 0.0));
  float mid = fbm(q * 2.2 + curl * turbulence * 1.9 + rise * 2.2 + vec2(time * 0.03, 0.0));
  float fine = wisp(q * vec2(2.6, 1.9) + curl * turbulence * 2.4 + rise * 3.2);
  float smoke = smoothstep(0.3, 0.8, far) * 0.62 + smoothstep(0.42, 0.82, mid) * 0.5 + fine * 0.38 * smoothstep(0.35, 0.7, far);
  // Denser smoke in front dims what is behind it, which reads as depth.
  float depth = 1.0 - 0.28 * smoothstep(0.52, 0.85, fbm(q * 1.5 - bend + rise * 1.7));

  float light = (body * 0.085 + heart * 0.07 * exp(-ahead / (reach * 0.55))) * shafts * fall * beamGain;
  light += smoke * wide * wide * fall * 0.235 * beamGain * depth;
  // A little light scatters into the surrounding air.
  light += exp(-length(rel) / (radius * 3.2)) * 0.05 * start;
  float spill = max(0.0, 1.0 - length(rel - dir * radius * 0.3) / (radius * (1.9 + 0.7 * swell)));
  light += spill * spill * spill * (0.34 + 0.16 * swell);
  light *= level;
  light = light / (1.0 + light * 0.25); // keeps loud peaks soft
  light += (hash(p * scale + fract(time)) - 0.5) / 255.0 * step(0.004, light); // hides colour banding

  // Warm white near the bulb, deepening to amber as it thins out.
  vec3 tint = mix(vec3(1.0, 0.92, 0.76), vec3(1.0, 0.8, 0.54), clamp(ahead / (reach * 0.75), 0.0, 1.0));
  vec3 colour = tint * max(light, 0.0);
  gl_FragColor = vec4(colour, colour.r);
}`;

export type BeamFrame = { time: number; level: number; beamGain: number; turbulence: number; swell: number };

/** Returns null where WebGL is unavailable; the lamp and dust still show. */
export function createBeam(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: true });
  if (!gl) return null;
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const program = gl.createProgram()!;
  const shaders = [compile(gl.VERTEX_SHADER, VERTEX), compile(gl.FRAGMENT_SHADER, FRAGMENT)];
  shaders.forEach(shader => gl.attachShader(program, shader));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const u = { size: at("size"), mouth: at("mouth"), dir: at("dir"), scale: at("scale"), radius: at("radius"), reach: at("reach"), time: at("time"), level: at("level"), beamGain: at("beamGain"), turbulence: at("turbulence"), swell: at("swell") };

  return {
    /** Soft light needs few pixels, which keeps the GPU cool. */
    resize(width: number, height: number, layout: LampLayout) {
      const scale = Math.min(0.75, 900 / Math.max(width, height, 1));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.size, width, height);
      gl.uniform1f(u.scale, scale);
      gl.uniform2f(u.mouth, layout.mouth.x, layout.mouth.y);
      gl.uniform2f(u.dir, layout.dir.x, layout.dir.y);
      gl.uniform1f(u.radius, Math.max(6, layout.mouthRadius));
      gl.uniform1f(u.reach, Math.hypot(width, height) * 0.62);
    },
    draw(frame: BeamFrame) {
      gl.uniform1f(u.time, frame.time % 1000);
      gl.uniform1f(u.level, frame.level);
      gl.uniform1f(u.beamGain, frame.beamGain);
      gl.uniform1f(u.turbulence, frame.turbulence);
      gl.uniform1f(u.swell, frame.swell);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    // The context is kept: the same canvas may be set up again.
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      shaders.forEach(shader => gl.deleteShader(shader));
    },
  };
}
