// Where the lamp parts and the timer text go, for a scene of any size.

export type Point = { x: number; y: number };
export type LampLayout = {
  base: Point; elbow: Point; head: Point; dir: Point; mouth: Point;
  unit: number; headLength: number; mouthRadius: number;
  content: { left: number; top: number; width: number; bottom: number };
  clockSize: number;
};

export function lampLayout(width: number, height: number, chars: number, reserveBottom: number): LampLayout {
  // Wide scenes stand the lamp to the left of the clock; tall ones put it above.
  const wide = width / height >= 1.15;
  const band = Math.min(height * 0.46, width * 0.95);
  const unit = wide ? Math.min(height, width * 0.62) : band;
  const base = wide ? { x: width * 0.11, y: height - Math.max(22, unit * 0.09) } : { x: width * 0.22, y: band * 0.93 };
  const elbow = wide ? { x: width * 0.055, y: height * 0.47 } : { x: width * 0.1, y: band * 0.45 };
  const head = wide ? { x: width * 0.27, y: height * 0.125 } : { x: width * 0.4, y: band * 0.17 };
  const target = wide ? { x: width * 0.6, y: height * 0.68 } : { x: width * 0.58, y: height * 0.74 };
  const length = Math.hypot(target.x - head.x, target.y - head.y) || 1;
  const dir = { x: (target.x - head.x) / length, y: (target.y - head.y) / length };
  const headLength = unit * (wide ? 0.16 : 0.22);
  const mouthRadius = unit * (wide ? 0.085 : 0.12);
  const mouth = { x: head.x + dir.x * headLength, y: head.y + dir.y * headLength };

  const content = wide
    ? { left: width * 0.19, top: height * 0.34, width: width * 0.79, bottom: Math.max(16, reserveBottom) }
    : { left: 8, top: band, width: width - 16, bottom: Math.max(16, reserveBottom) };
  const room = Math.max(60, height - content.top - content.bottom);
  // Digits are about 0.56 em wide; the rest of the room is for the caption.
  const clockSize = Math.max(28, Math.min(content.width * 0.95 / (chars * 0.56), room * 0.6));
  return { base, elbow, head, dir, mouth, unit, headLength, mouthRadius, content, clockSize };
}
