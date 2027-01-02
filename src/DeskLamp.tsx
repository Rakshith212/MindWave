import { useId } from "react";
import type { LampLayout, Point } from "./lampLayout";

/** An articulated desk lamp in dark matte metal, drawn to the scene's own size. */
export default function DeskLamp({ layout, width, height }: { layout: LampLayout; width: number; height: number }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const url = (name: string) => `url(#${id}-${name})`;
  const { base, elbow, head, dir, unit, headLength: L, mouthRadius: R } = layout;
  const shoulder = { x: base.x, y: base.y - unit * 0.055 };
  const rod = Math.max(2.4, unit * 0.015);
  const angle = Math.atan2(-dir.x, dir.y) * 180 / Math.PI;
  const rx = unit * 0.115, ry = rx * 0.3, thick = unit * 0.035;

  // Two round tubes side by side: dark edges, a soft body tone, a thin glint and,
  // on the side facing the bulb, a warm reflection.
  const arm = (a: Point, b: Point) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ux = -(b.y - a.y) / length, uy = (b.x - a.x) / length;
    const toward = ux * (head.x + dir.x * L - a.x) + uy * (head.y + dir.y * L - a.y) > 0 ? 1 : -1;
    return [1, -1].map(side => {
      const line = (shift: number, stroke: string, strokeWidth: number, opacity = 1) => {
        const dx = ux * (rod * 1.35 * side + shift), dy = uy * (rod * 1.35 * side + shift);
        return <line x1={a.x + dx} y1={a.y + dy} x2={b.x + dx} y2={b.y + dy} stroke={stroke} strokeWidth={strokeWidth} strokeOpacity={opacity} strokeLinecap="round" />;
      };
      return <g key={side}>
        {line(0, "#08090a", rod * 1.25)}
        {line(0, "#26282d", rod * 0.9)}
        {line(-rod * 0.12 * toward, "#474b52", rod * 0.42, 0.8)}
        {line(-rod * 0.22 * toward, "#c3c8cf", rod * 0.11, 0.5)}
        <g className="lamp-bulb">{line(rod * 0.34 * toward, "#ffcf8a", rod * 0.14, 0.38)}</g>
      </g>;
    });
  };
  // A coiled tension spring: the far half of each turn is darker than the near half.
  const spring = (a: Point, b: Point) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ax = (b.x - a.x) / length, ay = (b.y - a.y) / length;
    const coil = rod * 0.72, turns = 17, from = length * 0.14, pitch = length * 0.34 / turns;
    const at = (along: number, across: number) => `${a.x + ax * along - ay * across} ${a.y + ay * along + ax * across}`;
    let back = "", front = "";
    for (let i = 0; i < turns; i++) {
      const s = from + i * pitch;
      back += `M${at(s, -coil)}Q${at(s + pitch * 0.25, 0)} ${at(s + pitch * 0.5, coil)}`;
      front += `M${at(s + pitch * 0.5, coil)}Q${at(s + pitch * 0.75, 0)} ${at(s + pitch, -coil)}`;
    }
    return <g fill="none" strokeLinecap="round">
      <path d={back} stroke="#33363c" strokeWidth={rod * 0.24} />
      <path d={front} stroke="#858b94" strokeWidth={rod * 0.27} />
      <path d={`M${at(from - pitch * 2, 0)}L${at(from, -coil)}M${at(from + turns * pitch, -coil)}L${at(from + turns * pitch + pitch * 2, 0)}`} stroke="#6b7078" strokeWidth={rod * 0.22} />
    </g>;
  };
  const joint = (p: Point, r: number) => <g>
    <circle cx={p.x + r * 0.12} cy={p.y + r * 0.18} r={r * 1.04} fill="#000" opacity=".55" />
    <circle cx={p.x} cy={p.y} r={r} fill={url("knob")} />
    <circle cx={p.x} cy={p.y} r={r * 0.9} fill="none" stroke="#fff" strokeOpacity=".09" strokeWidth={r * 0.08} />
    <circle cx={p.x} cy={p.y} r={r * 0.46} fill={url("screw")} />
    <path d={`M${p.x - r * 0.28} ${p.y + r * 0.2}L${p.x + r * 0.28} ${p.y - r * 0.2}`} stroke="#050506" strokeWidth={r * 0.13} strokeLinecap="round" />
  </g>;

  return <svg className="desk-lamp" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-side`} x1="0" x2="1">
        <stop offset="0" stopColor="#08090a" /><stop offset=".2" stopColor="#24272b" /><stop offset=".3" stopColor="#565b63" /><stop offset=".42" stopColor="#1e2023" /><stop offset=".75" stopColor="#0d0e10" /><stop offset=".92" stopColor="#3a332a" /><stop offset="1" stopColor="#16171a" />
      </linearGradient>
      <radialGradient id={`${id}-top`} cx=".66" cy=".28" r=".85">
        <stop offset="0" stopColor="#55524e" /><stop offset=".3" stopColor="#33353a" /><stop offset=".65" stopColor="#1d1f22" /><stop offset="1" stopColor="#101113" />
      </radialGradient>
      <radialGradient id={`${id}-knob`} cx=".38" cy=".3" r=".75">
        <stop offset="0" stopColor="#6d727a" /><stop offset=".3" stopColor="#34373d" /><stop offset=".75" stopColor="#17181b" /><stop offset="1" stopColor="#08090a" />
      </radialGradient>
      <radialGradient id={`${id}-screw`} cx=".4" cy=".3" r=".8">
        <stop offset="0" stopColor="#aeb3bb" /><stop offset=".5" stopColor="#4b4f56" /><stop offset="1" stopColor="#141518" />
      </radialGradient>
      {/* Matte paint: one broad sheen, a dim second edge and a dark core between. */}
      <linearGradient id={`${id}-shade`} gradientUnits="userSpaceOnUse" x1={-R} y1="0" x2={R} y2="0">
        <stop offset="0" stopColor="#07080a" /><stop offset=".14" stopColor="#1d1f23" /><stop offset=".29" stopColor="#5a5f68" /><stop offset=".36" stopColor="#42464d" /><stop offset=".52" stopColor="#1b1d21" /><stop offset=".74" stopColor="#0c0d0f" /><stop offset=".9" stopColor="#24262a" /><stop offset="1" stopColor="#0a0b0c" />
      </linearGradient>
      {/* The shade darkens toward the neck and curves under at the lip. */}
      <linearGradient id={`${id}-depth`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#000" stopOpacity=".1" /><stop offset=".45" stopColor="#000" stopOpacity="0" /><stop offset=".86" stopColor="#000" stopOpacity=".28" /><stop offset="1" stopColor="#000" stopOpacity=".05" />
      </linearGradient>
      <radialGradient id={`${id}-inside`} cx=".5" cy=".42" r=".58">
        <stop offset="0" stopColor="#fffdf6" /><stop offset=".22" stopColor="#fff0cc" /><stop offset=".48" stopColor="#f4c678" /><stop offset=".74" stopColor="#a96f2f" /><stop offset=".92" stopColor="#5a3916" /><stop offset="1" stopColor="#2a1b0c" />
      </radialGradient>
      <radialGradient id={`${id}-bulb`} cx=".5" cy=".5" r=".5">
        <stop offset="0" stopColor="#fff" /><stop offset=".55" stopColor="#fff8e6" /><stop offset="1" stopColor="#ffe2a8" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-glow`}>
        <stop offset="0" stopColor="#fff3d4" stopOpacity=".8" /><stop offset=".22" stopColor="#ffdfa2" stopOpacity=".38" /><stop offset=".55" stopColor="#ffcc7a" stopOpacity=".09" /><stop offset="1" stopColor="#ffc46a" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-contact`}>
        <stop offset="0" stopColor="#000" stopOpacity=".85" /><stop offset=".65" stopColor="#000" stopOpacity=".5" /><stop offset="1" stopColor="#000" stopOpacity="0" />
      </radialGradient>
    </defs>

    {/* Power lead, contact shadow and weighted base */}
    <path d={`M${base.x - rx * 0.86} ${base.y + thick * 0.8}C${base.x - rx * 1.35} ${base.y + thick * 2.2} ${base.x - rx * 1.5} ${base.y + thick * 0.4} -4 ${base.y + thick * 1.3}`} fill="none" stroke="#17181b" strokeWidth={Math.max(1.5, unit * 0.006)} />
    <ellipse cx={base.x} cy={base.y + thick + ry * 0.35} rx={rx * 1.5} ry={ry * 1.55} fill={url("contact")} />
    <path d={`M${base.x - rx} ${base.y} v${thick} a${rx} ${ry} 0 0 0 ${rx * 2} 0 v${-thick} z`} fill={url("side")} />
    <path d={`M${base.x - rx} ${base.y + thick} a${rx} ${ry} 0 0 0 ${rx * 2} 0`} fill="none" stroke="#fff" strokeOpacity=".1" />
    <ellipse cx={base.x} cy={base.y} rx={rx} ry={ry} fill={url("top")} />
    <path d={`M${base.x - rx} ${base.y} a${rx} ${ry} 0 0 0 ${rx * 2} 0`} fill="none" stroke="#b9bec6" strokeOpacity=".42" strokeWidth="1.1" />
    <path d={`M${base.x - rx} ${base.y} a${rx} ${ry} 0 0 1 ${rx * 2} 0`} fill="none" stroke="#fff" strokeOpacity=".14" />
    <g className="lamp-bulb">
      <path d={`M${base.x + rx * 0.1} ${base.y - ry * 0.96} A${rx} ${ry} 0 0 1 ${base.x + rx * 0.98} ${base.y + ry * 0.12}`} fill="none" stroke="#ffcf8a" strokeOpacity=".4" strokeWidth="1.4" />
    </g>
    <ellipse cx={base.x} cy={base.y - ry * 0.12} rx={rx * 0.3} ry={ry * 0.3} fill="#17181b" stroke="#fff" strokeOpacity=".14" />
    <circle cx={base.x + rx * 0.58} cy={base.y + ry * 0.2} r={unit * 0.009} fill={url("screw")} />
    {/* Pivot post */}
    <rect x={base.x - unit * 0.016} y={shoulder.y} width={unit * 0.032} height={base.y - shoulder.y - ry * 0.1} rx={unit * 0.008} fill={url("side")} />

    {arm(shoulder, elbow)}{spring(shoulder, elbow)}
    {arm(elbow, head)}{spring(elbow, head)}
    {joint(shoulder, unit * 0.027)}{joint(elbow, unit * 0.031)}

    {/* Head: swivel, spun-metal shade, reflector and bulb */}
    <g transform={`translate(${head.x} ${head.y}) rotate(${angle})`}>
      <rect x={-R * 0.3} y={-L * 0.14} width={R * 0.6} height={L * 0.26} rx={R * 0.16} fill={url("shade")} stroke="#fff" strokeOpacity=".1" />
      {[url("shade"), url("depth")].map(fill => <path key={fill} d={`M${-R * 0.44} ${L * 0.08} Q0 ${-L * 0.05} ${R * 0.44} ${L * 0.08} C${R * 0.5} ${L * 0.5} ${R * 0.92} ${L * 0.55} ${R} ${L} L${-R} ${L} C${-R * 0.92} ${L * 0.55} ${-R * 0.5} ${L * 0.5} ${-R * 0.44} ${L * 0.08}z`} fill={fill} />)}
      <path d={`M${-R * 0.34} ${L * 0.14} C${-R * 0.4} ${L * 0.5} ${-R * 0.66} ${L * 0.62} ${-R * 0.72} ${L * 0.9}`} fill="none" stroke="#dfe3e9" strokeOpacity=".22" strokeWidth={R * 0.055} strokeLinecap="round" />
      <path d={`M${-R * 0.5} ${L * 0.33} Q0 ${L * 0.43} ${R * 0.5} ${L * 0.33}`} fill="none" stroke="#000" strokeOpacity=".7" strokeWidth="2" />
      <path d={`M${-R * 0.5} ${L * 0.35} Q0 ${L * 0.45} ${R * 0.5} ${L * 0.35}`} fill="none" stroke="#fff" strokeOpacity=".12" />
      {[-0.2, 0, 0.2].map(x => <g key={x} strokeLinecap="round">
        <line x1={R * x} y1={L * 0.17} x2={R * x} y2={L * 0.27} stroke="#000" strokeWidth={R * 0.075} />
        <line className="lamp-bulb" x1={R * x} y1={L * 0.2} x2={R * x} y2={L * 0.25} stroke="#ffbe6a" strokeOpacity=".55" strokeWidth={R * 0.025} />
      </g>)}

      {/* The lip has thickness; inside it the reflector is ringed around the bulb. */}
      <ellipse cx="0" cy={L} rx={R * 1.015} ry={R * 0.335} fill="#1a1b1e" />
      <ellipse cx="0" cy={L} rx={R * 0.94} ry={R * 0.29} fill={url("inside")} />
      {[0.76, 0.55].map(k => <ellipse key={k} cx="0" cy={L - R * 0.02} rx={R * k} ry={R * 0.29 * k} fill="none" stroke="#fff3d6" strokeOpacity=".22" strokeWidth={R * 0.018} />)}
      <g className="lamp-bulb">
        <ellipse cx="0" cy={L + R * 0.02} rx={R * 2.1} ry={R * 1.1} fill={url("glow")} />
        <ellipse cx="0" cy={L + R * 0.035} rx={R * 0.46} ry={R * 0.23} fill={url("bulb")} />
        <ellipse cx="0" cy={L + R * 0.03} rx={R * 0.27} ry={R * 0.135} fill="#fff" />
      </g>
      <path d={`M${-R} ${L} A${R} ${R * 0.32} 0 0 0 ${R} ${L}`} fill="none" stroke="#c9ced6" strokeOpacity=".9" strokeWidth={Math.max(1.2, R * 0.045)} />
      <path d={`M${-R} ${L} A${R} ${R * 0.32} 0 0 1 ${R} ${L}`} fill="none" stroke="#6b7078" strokeOpacity=".8" strokeWidth={Math.max(1, R * 0.035)} />
      <path className="lamp-bulb" d={`M${-R * 0.9} ${L + R * 0.13} A${R * 0.94} ${R * 0.29} 0 0 0 ${R * 0.9} ${L + R * 0.13}`} fill="none" stroke="#ffd595" strokeOpacity=".8" strokeWidth={Math.max(0.8, R * 0.025)} />
    </g>
    {joint(head, unit * 0.022)}
  </svg>;
}
