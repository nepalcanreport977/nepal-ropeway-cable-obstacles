import type { HelicopterSpec } from "../src/helicopters.js";
import { escapeXmlStrict } from "../src/sanitize.js";

interface ProfileGeometry {
  /** Fuselage polygon / hull outline in local coords (center 0,0, nose +X, tail -X) */
  hullPath: string;
  windowPath: string;
  accentPath: string;
  boomStart: [number, number];
  boomEnd: [number, number];
  finPath: string;
  mastX: number;
  mastTopY: number;
  rotorHalfSpan: number;
  tailX: number;
  tailY: number;
  tailRadius: number;
  scaleBias: number;
}

const PROFILES: Record<HelicopterSpec["id"], ProfileGeometry> = {
  h125: {
    hullPath: "M 16,1 C 16,-4 10,-7 3,-7 L -6,-7 C -10,-6 -13,-3 -13,1 C -13,5 -9,6 4,6 C 12,6 16,4 16,1 Z",
    windowPath: "M 15,0 C 14,-4 9,-6 3,-6 L 2,0 Z",
    accentPath: "M -11,1.5 L 14,1.5 L 13,4 L -10,4 Z",
    boomStart: [-11, -1.5],
    boomEnd: [-30, -3.5],
    finPath: "M -26,-3 L -32,-10 L -29,-3 L -31,3 L -26,-1 Z",
    mastX: 1,
    mastTopY: -12,
    rotorHalfSpan: 23,
    tailX: -30,
    tailY: -4,
    tailRadius: 4.5,
    scaleBias: 1.0
  },
  as350b2: {
    hullPath: "M 16,1 C 16,-4 10,-7 3,-7 L -6,-7 C -10,-6 -13,-3 -13,1 C -13,5 -9,6 4,6 C 12,6 16,4 16,1 Z",
    windowPath: "M 15,0 C 14,-4 9,-6 3,-6 L 2,0 Z",
    accentPath: "M -12,-1 L 14,0.5 L 13,3.5 L -11,2.5 Z",
    boomStart: [-11, -1.5],
    boomEnd: [-30, -3.5],
    finPath: "M -26,-3 L -32,-10 L -29,-3 L -31,3 L -26,-1 Z",
    mastX: 1,
    mastTopY: -12,
    rotorHalfSpan: 23,
    tailX: -30,
    tailY: -4,
    tailRadius: 4.5,
    scaleBias: 1.0
  },
  bell407: {
    hullPath: "M 17,1.5 C 16,-3.5 9,-7 1,-7 L -8,-7 C -12,-6 -14,-2.5 -14,1.5 C -14,5 -9,6 5,6 C 13,6 17,4 17,1.5 Z",
    windowPath: "M 16,0.5 C 14,-3.5 8,-5.5 1,-5.5 L 0,0.5 Z",
    accentPath: "M -13,2 L 15,2 L 14,4.5 L -11,4.5 Z",
    boomStart: [-12, -1.5],
    boomEnd: [-31, -3],
    finPath: "M -27,-2.5 L -33,-10.5 L -30,-2.5 L -31,3.5 L -27,-1 Z",
    mastX: 0,
    mastTopY: -12.5,
    rotorHalfSpan: 23,
    tailX: -31,
    tailY: -3.5,
    tailRadius: 4.3,
    scaleBias: 1.0
  },
  bell505: {
    hullPath: "M 15,1 C 15,-5 9,-8 1,-8 L -7,-7.5 C -11,-6 -13,-2 -13,2 C -13,5.5 -8,6.5 4,6.5 C 11,6.5 15,4.5 15,1 Z",
    windowPath: "M 14.2,0.5 C 13.8,-4.5 8,-7 0,-7 L -1,1 Z",
    accentPath: "M -12,2.5 L 13,2.5 L 12,5 L -10,5 Z",
    boomStart: [-11, -2],
    boomEnd: [-29, -3.5],
    finPath: "M -25,-3 L -32,-10.5 L -28.5,-3 L -30,2.5 L -25,-1 Z",
    mastX: 0,
    mastTopY: -14,
    rotorHalfSpan: 24,
    tailX: -29.5,
    tailY: -4,
    tailRadius: 4.2,
    scaleBias: 0.96
  },
  h130: {
    hullPath: "M 17,1 C 17,-4.5 11,-8 2,-8 L -8,-7.5 C -12,-6 -14,-2.5 -14,1.5 C -14,5.5 -9,6.5 5,6.5 C 13,6.5 17,4.5 17,1 Z",
    windowPath: "M 16,0.5 C 15.2,-4 9.5,-6.8 1,-6.8 L 0,1 Z",
    accentPath: "M -13,2.2 L 15.5,2.2 L 14,4.8 L -11,4.8 Z",
    boomStart: [-12, -1],
    boomEnd: [-29, -2],
    finPath: "M -25,-1 L -33,-11 L -28,-1 L -30,4 L -25,1 Z",
    mastX: 1,
    mastTopY: -13,
    rotorHalfSpan: 23,
    tailX: -29,
    tailY: -2,
    tailRadius: 4.6,
    scaleBias: 1.02
  },
  r66: {
    hullPath: "M 13.5,1.5 C 13.5,-4 7.5,-7 1,-7 L -6,-6 C -9,-4 -10,-0.5 -10,2.5 C -10,5.5 -6,6.5 3,6.5 C 10,6.5 13.5,4.5 13.5,1.5 Z",
    windowPath: "M 12.8,1 C 12,-3.2 7,-5.8 0.5,-5.8 L -0.5,1 Z",
    accentPath: "M -9,3 L 12,3 L 11,5.2 L -8,5.2 Z",
    boomStart: [-9, -1.5],
    boomEnd: [-28, -3],
    finPath: "M -24,-2.5 L -29,-8.5 L -27,-2.5 L -28.5,2.5 L -24,-1 Z",
    mastX: 1,
    mastTopY: -14.5,
    rotorHalfSpan: 21.5,
    tailX: -28,
    tailY: -3.5,
    tailRadius: 3.8,
    scaleBias: 0.90
  },
  bell206: {
    hullPath: "M 15,2 C 14,-3 7.5,-6.5 0,-6.5 L -8,-6.5 C -11,-5 -12.5,-2 -12.5,2 C -12.5,5 -8,6 4,6 C 11.5,6 15,4.5 15,2 Z",
    windowPath: "M 14,1 C 12.5,-2.8 7,-5.2 0.5,-5.2 L -0.5,1 Z",
    accentPath: "M -11,1.5 L 13.5,1.5 L 12.5,3.5 L -10.5,3.5 Z",
    boomStart: [-11, -1.5],
    boomEnd: [-29, -3],
    finPath: "M -25,-2.5 L -30,-9.5 L -28,-2.5 L -29,3 L -25,-1 Z",
    mastX: 0,
    mastTopY: -13,
    rotorHalfSpan: 21.8,
    tailX: -29,
    tailY: -3.5,
    tailRadius: 4.0,
    scaleBias: 0.93
  },
  mi17: {
    hullPath: "M 22,1 C 22,-4 17,-7.5 12,-7.5 L 7,-10.5 L -9,-10.5 L -14,-7 L -18,-3 L -18,5 L -13,7 L 15,7 C 20,7 22,4.5 22,1 Z",
    windowPath: "M 21,-0.5 C 20,-4 16,-6.5 11.5,-6.5 L 11,-0.5 Z",
    accentPath: "M -17,1.5 L 20,1.5 L 19,4.2 L -16,4.2 Z",
    boomStart: [-15, -4.5],
    boomEnd: [-37, -7.5],
    finPath: "M -32,-6.5 L -39,-15 L -35,-6.5 L -36,-2 L -32,-4 Z",
    mastX: 1,
    mastTopY: -15.5,
    rotorHalfSpan: 31,
    tailX: -37.5,
    tailY: -10,
    tailRadius: 5.8,
    scaleBias: 1.16
  },
  bell412: {
    hullPath: "M 19,1.5 C 19,-3 14,-6.5 8,-6.5 L 4,-9.5 L -8,-9.5 L -14,-6 L -15,3 C -15,6 -10,6.5 6,6.5 C 15,6.5 19,4.5 19,1.5 Z",
    windowPath: "M 18,0.5 C 17,-2.8 13,-5.5 7.5,-5.5 L 7,0.5 Z",
    accentPath: "M -14,1.5 L 17.5,1.5 L 16.5,4.2 L -13.5,4.2 Z",
    boomStart: [-13, -2.5],
    boomEnd: [-34, -4.5],
    finPath: "M -29,-3.5 L -36,-13 L -32,-3.5 L -33,2.5 L -29,-1 Z",
    mastX: 0,
    mastTopY: -14.5,
    rotorHalfSpan: 26.5,
    tailX: -34.5,
    tailY: -6.5,
    tailRadius: 5.0,
    scaleBias: 1.08
  },
  aw139: {
    hullPath: "M 22,1.5 C 20,-3 13,-7 5,-7.5 L 1,-9.5 L -9,-9.5 L -15,-6 C -17,-3 -17,3 -14,6 C -10,7 8,7 17,6 C 20.5,5.5 22,3.5 22,1.5 Z",
    windowPath: "M 20.2,0.5 C 18,-3 12,-6 5,-6.2 L 4,0.5 Z",
    accentPath: "M -15,1.8 L 19.5,1.8 L 18,4 L -14,4 Z",
    boomStart: [-14, -2],
    boomEnd: [-35, -5.5],
    finPath: "M -29,-4 L -37,-13.5 L -32.5,-4 L -34,2 L -29,-1.5 Z",
    mastX: 0,
    mastTopY: -14,
    rotorHalfSpan: 26,
    tailX: -35.5,
    tailY: -7.5,
    tailRadius: 4.8,
    scaleBias: 1.08
  }
};

export interface CanvasHeliDrawOptions {
  x: number;
  y: number;
  pitchRad: number;
  scale: number;
  simTime: number;
  damaged?: boolean;
  rotorIntact?: boolean;
  coneLen?: number;
  coneColor?: string;
  dangerRing?: boolean;
}

/**
 * Draws the exact selected Nepal helicopter model directly onto the 60fps gorge canvas,
 * complete with distinct silhouette, Fenestron vs open tail rotor, skids vs wheels,
 * animated rotor disc, livery, and damaged/post-strike state.
 */
export function drawHelicopterOnCanvas(
  ctx: CanvasRenderingContext2D,
  heli: HelicopterSpec,
  opts: CanvasHeliDrawOptions
): void {
  const g = PROFILES[heli.id];
  const s = opts.scale * g.scaleBias;
  const rotorIntact = opts.rotorIntact !== false;

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.rotate(opts.pitchRad);

  // Forward visibility / EFB alert cone (hidden after strike impact)
  if (opts.coneLen && opts.coneLen > 4 && !opts.damaged) {
    const coneGrad = ctx.createLinearGradient(14 * s, 0, opts.coneLen, 0);
    coneGrad.addColorStop(0, opts.coneColor ?? "rgba(16, 185, 129, 0.42)");
    coneGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(12 * s, 0);
    ctx.lineTo(opts.coneLen, -opts.coneLen * 0.27);
    ctx.lineTo(opts.coneLen, opts.coneLen * 0.27);
    ctx.closePath();
    ctx.fill();
  }

  // Pulsing warning ring right before strike
  if (opts.dangerRing) {
    const r = (19 + 7 * Math.sin(opts.simTime * 14)) * s;
    ctx.strokeStyle = "rgba(239, 68, 68, 0.92)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.scale(s, s);

  // Tail boom
  ctx.strokeStyle = heli.primaryColor;
  ctx.lineWidth = heli.id === "mi17" ? 4.2 : 3.0;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(g.boomStart[0], g.boomStart[1]);
  ctx.lineTo(g.boomEnd[0], g.boomEnd[1]);
  ctx.stroke();

  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(g.boomStart[0], g.boomStart[1] - 1.4);
  ctx.lineTo(g.boomEnd[0], g.boomEnd[1] - 1.1);
  ctx.stroke();

  // Tail vertical fin
  const finP = new Path2D(g.finPath);
  ctx.fillStyle = heli.accentColor;
  ctx.fill(finP);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 0.8;
  ctx.stroke(finP);

  // Tail rotor: Fenestron shrouded duct (H130) vs spinning conventional tail rotor
  if (heli.tailType === "fenestron") {
    ctx.fillStyle = heli.accentColor;
    ctx.beginPath();
    ctx.arc(g.tailX, g.tailY, g.tailRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.beginPath();
    ctx.arc(g.tailX, g.tailY, g.tailRadius * 0.62, 0, Math.PI * 2);
    ctx.fill();

    // Spinning ducted blades
    const ang = opts.damaged ? 0.5 : opts.simTime * 28;
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 0.9;
    for (let k = 0; k < 3; k++) {
      const a = ang + (k * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(g.tailX, g.tailY);
      ctx.lineTo(g.tailX + Math.cos(a) * g.tailRadius * 0.58, g.tailY + Math.sin(a) * g.tailRadius * 0.58);
      ctx.stroke();
    }
  } else {
    const ang = opts.damaged ? 0.7 : opts.simTime * 34;
    ctx.strokeStyle = "rgba(15, 23, 42, 0.82)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(g.tailX - Math.cos(ang) * g.tailRadius, g.tailY - Math.sin(ang) * g.tailRadius);
    ctx.lineTo(g.tailX + Math.cos(ang) * g.tailRadius, g.tailY + Math.sin(ang) * g.tailRadius);
    ctx.stroke();
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(g.tailX, g.tailY, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Landing gear: skids vs fixed tricycle wheels (Mi-17) vs retracted sponsons (AW139)
  if (heli.gearType === "skids") {
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(-10, 9.8);
    ctx.lineTo(13, 9.8);
    ctx.quadraticCurveTo(15.5, 9.8, 16.5, 8.0);
    ctx.moveTo(-5, 6);
    ctx.lineTo(-6, 9.8);
    ctx.moveTo(5, 6);
    ctx.lineTo(6, 9.8);
    ctx.stroke();
  } else if (heli.gearType === "wheels_fixed") {
    // Mi-17 sturdy tricycle gear with struts + tires
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(12, 6);
    ctx.lineTo(13, 10.2);
    ctx.moveTo(-6, 6);
    ctx.lineTo(-7, 10.5);
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(13, 10.8, 2.2, 0, Math.PI * 2);
    ctx.arc(-7, 11.2, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#94a3b8";
    ctx.beginPath();
    ctx.arc(13, 10.8, 0.9, 0, Math.PI * 2);
    ctx.arc(-7, 11.2, 1.1, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // AW139 sleek retractable wheel sponsons (wheels tucked in flight)
    ctx.fillStyle = heli.bellyColor;
    ctx.beginPath();
    ctx.ellipse(-6, 6.2, 6.5, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fuselage hull
  const hullP = new Path2D(g.hullPath);
  ctx.fillStyle = heli.primaryColor;
  ctx.fill(hullP);

  // Livery accent stripe (clipped cleanly to hull)
  ctx.save();
  ctx.clip(hullP);
  const accP = new Path2D(g.accentPath);
  ctx.fillStyle = heli.accentColor;
  ctx.fill(accP);
  // Subtle lower belly shading
  ctx.fillStyle = heli.bellyColor;
  ctx.fillRect(-25, 4.8, 52, 4);
  ctx.restore();

  // Crisp hull outline
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1.05;
  ctx.stroke(hullP);

  // Cockpit glazing + cabin windows
  const winP = new Path2D(g.windowPath);
  ctx.fillStyle = "#0284c7";
  ctx.fill(winP);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 0.7;
  ctx.stroke(winP);

  // Side cabin windows for multi-seat cabins
  if (heli.id === "mi17" || heli.id === "bell412" || heli.id === "aw139") {
    ctx.fillStyle = "#38bdf8";
    const winXs = heli.id === "mi17" ? [-10, -5, 0, 5] : [-8, -3, 2];
    for (const wx of winXs) {
      ctx.fillRect(wx, -3.5, 3.2, 2.8);
    }
  } else {
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(-5.5, -4.2, 5.2, 3.6);
  }

  // Main rotor mast & blades (tilted/snapped if struck wire)
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = heli.engineCount === 2 ? 2.4 : 1.9;
  ctx.beginPath();
  ctx.moveTo(g.mastX, -6);
  ctx.lineTo(g.mastX, g.mastTopY);
  ctx.stroke();

  if (rotorIntact) {
    const bladeFreq = 32 + heli.mainBlades * 5;
    const span = g.rotorHalfSpan * (0.90 + 0.10 * Math.sin(opts.simTime * bladeFreq));
    ctx.strokeStyle = "rgba(15, 23, 42, 0.80)";
    ctx.lineWidth = heli.mainBlades >= 4 ? 2.4 : 1.9;
    ctx.beginPath();
    ctx.moveTo(g.mastX - span, g.mastTopY);
    ctx.lineTo(g.mastX + span, g.mastTopY);
    ctx.stroke();

    // Subtle shimmering rotor disc blur
    ctx.strokeStyle = "rgba(248, 250, 252, 0.35)";
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(g.mastX - span * 0.85, g.mastTopY - 1.2);
    ctx.lineTo(g.mastX + span * 0.85, g.mastTopY - 1.2);
    ctx.stroke();
  } else {
    // Bent/sheared rotor hub stump after cable strike
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(g.mastX - 7, g.mastTopY + 3);
    ctx.lineTo(g.mastX, g.mastTopY);
    ctx.lineTo(g.mastX + 5, g.mastTopY - 4);
    ctx.stroke();
  }

  // Anti-collision strobe
  if (!opts.damaged && Math.sin(opts.simTime * 9) > 0.35) {
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(g.tailX + 2, g.tailY - 4, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  ctx.restore();
}

/**
 * Generates a crisp standalone SVG side-profile illustration for the Helicopter
 * Selector card so each of the 10 Nepal helicopters displays its own picture.
 */
export function renderHelicopterProfileSvg(heli: HelicopterSpec): string {
  const g = PROFILES[heli.id];
  const safeName = escapeXmlStrict(heli.name);
  const clipId = `hull-clip-${heli.id}`;

  const gearSvg =
    heli.gearType === "skids"
      ? `<path d="M -10,9.8 L 13,9.8 Q 15.5,9.8 16.5,8.0 M -5,6 L -6,9.8 M 5,6 L 6,9.8" fill="none" stroke="#1e293b" stroke-width="1.5" stroke-linecap="round" />`
      : heli.gearType === "wheels_fixed"
        ? `<path d="M 12,6 L 13,10.2 M -6,6 L -7,10.5" stroke="#1e293b" stroke-width="1.6" />
           <circle cx="13" cy="10.8" r="2.2" fill="#0f172a" /><circle cx="13" cy="10.8" r="0.9" fill="#cbd5e1" />
           <circle cx="-7" cy="11.2" r="2.8" fill="#0f172a" /><circle cx="-7" cy="11.2" r="1.1" fill="#cbd5e1" />`
        : `<ellipse cx="-6" cy="6.2" rx="6.5" ry="2.2" fill="${heli.bellyColor}" />`;

  const tailSvg =
    heli.tailType === "fenestron"
      ? `<circle cx="${g.tailX}" cy="${g.tailY}" r="${g.tailRadius}" fill="${heli.accentColor}" stroke="#0f172a" stroke-width="0.9" />
         <circle cx="${g.tailX}" cy="${g.tailY}" r="${(g.tailRadius * 0.6).toFixed(1)}" fill="#1e293b" />
         <line x1="${g.tailX - 2}" y1="${g.tailY}" x2="${g.tailX + 2}" y2="${g.tailY}" stroke="#e2e8f0" stroke-width="0.9" />
         <line x1="${g.tailX}" y1="${g.tailY - 2}" x2="${g.tailX}" y2="${g.tailY + 2}" stroke="#e2e8f0" stroke-width="0.9" />`
      : `<line x1="${g.tailX}" y1="${g.tailY - g.tailRadius}" x2="${g.tailX}" y2="${g.tailY + g.tailRadius}" stroke="#0f172a" stroke-width="1.5" stroke-linecap="round" />
         <circle cx="${g.tailX}" cy="${g.tailY}" r="1.3" fill="#f8fafc" stroke="#0f172a" stroke-width="0.6" />`;

  const cabinWinSvg =
    heli.id === "mi17" || heli.id === "bell412" || heli.id === "aw139"
      ? (heli.id === "mi17" ? [-10, -5, 0, 5] : [-8, -3, 2])
          .map((wx) => `<rect x="${wx}" y="-3.5" width="3.2" height="2.8" rx="0.6" fill="#38bdf8" stroke="#0f172a" stroke-width="0.4" />`)
          .join("")
      : `<rect x="-5.5" y="-4.2" width="5.2" height="3.6" rx="0.8" fill="#38bdf8" stroke="#0f172a" stroke-width="0.4" />`;

  const badgeText = `${heli.mainBlades}-blade · ${heli.engineCount === 2 ? "Twin" : "Single"} · Ø${heli.rotorDiameterM}m`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 84" width="240" height="84" role="img" aria-label="${safeName} side profile">
  <title>${safeName}</title>
  <defs>
    <linearGradient id="sky-${heli.id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#e0f2fe" />
      <stop offset="100%" stop-color="#f8fafc" />
    </linearGradient>
    <clipPath id="${clipId}">
      <path d="${g.hullPath}" />
    </clipPath>
  </defs>
  <rect x="0.5" y="0.5" width="239" height="83" rx="5" fill="url(#sky-${heli.id})" stroke="#cbd5e1" stroke-width="1" />
  <line x1="12" y1="67" x2="228" y2="67" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="3,3" />
  <g transform="translate(136, 46) scale(2.15)">
    <line x1="${g.boomStart[0]}" y1="${g.boomStart[1]}" x2="${g.boomEnd[0]}" y2="${g.boomEnd[1]}" stroke="${heli.primaryColor}" stroke-width="${heli.id === "mi17" ? 4.2 : 3.0}" stroke-linecap="round" />
    <line x1="${g.boomStart[0]}" y1="${g.boomStart[1]}" x2="${g.boomEnd[0]}" y2="${g.boomEnd[1]}" stroke="#0f172a" stroke-width="0.7" />
    <path d="${g.finPath}" fill="${heli.accentColor}" stroke="#0f172a" stroke-width="0.8" />
    ${tailSvg}
    ${gearSvg}
    <path d="${g.hullPath}" fill="${heli.primaryColor}" />
    <g clip-path="url(#${clipId})">
      <path d="${g.accentPath}" fill="${heli.accentColor}" />
      <rect x="-25" y="4.8" width="52" height="4" fill="${heli.bellyColor}" />
    </g>
    <path d="${g.hullPath}" fill="none" stroke="#0f172a" stroke-width="1.0" />
    <path d="${g.windowPath}" fill="#0284c7" stroke="#0f172a" stroke-width="0.65" />
    ${cabinWinSvg}
    <line x1="${g.mastX}" y1="-6" x2="${g.mastX}" y2="${g.mastTopY}" stroke="#1e293b" stroke-width="${heli.engineCount === 2 ? 2.2 : 1.7}" />
    <line x1="${g.mastX - g.rotorHalfSpan}" y1="${g.mastTopY}" x2="${g.mastX + g.rotorHalfSpan}" y2="${g.mastTopY}" stroke="#0f172a" stroke-width="${heli.mainBlades >= 4 ? 2.2 : 1.7}" stroke-linecap="round" />
  </g>
  <text x="8" y="14" font-family="system-ui, -apple-system, sans-serif" font-size="9.5" font-weight="700" fill="#0f172a">${escapeXmlStrict(heli.shortName)}</text>
  <text x="232" y="14" text-anchor="end" font-family="system-ui, -apple-system, sans-serif" font-size="8.5" font-weight="600" fill="#475569">${escapeXmlStrict(badgeText)}</text>
  <text x="8" y="79" font-family="system-ui, -apple-system, sans-serif" font-size="8.2" fill="#475569">MTOW ${heli.mtowKg.toLocaleString("en-US")} kg · Ceiling ${heli.serviceCeilingM.toLocaleString("en-US")} m · SL ROC ${heli.seaLevelRocMs.toFixed(1)} m/s</text>
</svg>
`;
}


export interface TopDownHeliDrawOptions {
  x: number;
  y: number;
  /** Radius in pixels representing the helicopter's actual rotor disc (rotorDiameterM / 2) */
  rotorRadiusPx: number;
  simTime: number;
  damaged?: boolean;
  rotorIntact?: boolean;
  headingRad?: number;
  coneLen?: number;
  coneColor?: string;
  dangerRing?: boolean;
  /** Scale shrink when plunging down into gorge after strike (0.55..1.0) */
  depthScale?: number;
}

/**
 * Draws the selected Nepal helicopter from directly above (Top-Down Orthographic X-Y Plan).
 * Accurately reflects rotor blade count (2/3/4/5), rotor diameter, Fenestron vs open tail
 * rotor, cabin width (slender R66/206 vs wide H130 vs broad heavy Mi-171E), and livery.
 */
export function drawHelicopterTopDown(
  ctx: CanvasRenderingContext2D,
  heli: HelicopterSpec,
  opts: TopDownHeliDrawOptions
): void {
  const depth = opts.depthScale ?? 1;
  const rotorR = Math.max(9, opts.rotorRadiusPx * depth);
  const rotorIntact = opts.rotorIntact !== false;
  const noseLen = rotorR * (heli.id === "mi17" ? 0.62 : heli.id === "aw139" ? 0.64 : 0.52);
  const cabinHalfW =
    rotorR *
    (heli.id === "mi17"
      ? 0.20
      : heli.id === "h130" || heli.id === "bell412" || heli.id === "aw139"
        ? 0.22
        : heli.id === "r66" || heli.id === "bell206"
          ? 0.15
          : 0.18);
  const boomLen = rotorR * 1.18;

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.rotate(opts.headingRad ?? 0);

  // Forward visibility / EFB sensor wedge
  if (opts.coneLen && opts.coneLen > 4 && !opts.damaged) {
    const grad = ctx.createLinearGradient(noseLen, 0, opts.coneLen, 0);
    grad.addColorStop(0, opts.coneColor ?? "rgba(16, 185, 129, 0.38)");
    grad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(noseLen * 0.7, 0);
    ctx.lineTo(opts.coneLen, -opts.coneLen * 0.30);
    ctx.lineTo(opts.coneLen, opts.coneLen * 0.30);
    ctx.closePath();
    ctx.fill();
  }

  // Danger pulse ring
  if (opts.dangerRing) {
    ctx.strokeStyle = "rgba(239, 68, 68, 0.92)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, rotorR + 4 + 3 * Math.sin(opts.simTime * 14), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Skids or wheel sponsons peeking out beneath fuselage
  if (heli.gearType === "skids") {
    ctx.strokeStyle = "rgba(15, 23, 42, 0.65)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-noseLen * 0.65, -cabinHalfW * 1.25);
    ctx.lineTo(noseLen * 0.85, -cabinHalfW * 1.25);
    ctx.moveTo(-noseLen * 0.65, cabinHalfW * 1.25);
    ctx.lineTo(noseLen * 0.85, cabinHalfW * 1.25);
    ctx.stroke();
  } else if (heli.gearType === "wheels_retractable") {
    ctx.fillStyle = heli.bellyColor;
    ctx.beginPath();
    ctx.ellipse(-noseLen * 0.25, -cabinHalfW * 1.12, noseLen * 0.32, cabinHalfW * 0.28, 0, 0, Math.PI * 2);
    ctx.ellipse(-noseLen * 0.25, cabinHalfW * 1.12, noseLen * 0.32, cabinHalfW * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tail boom & horizontal stabilizer
  ctx.strokeStyle = heli.primaryColor;
  ctx.lineWidth = Math.max(2.2, cabinHalfW * 0.55);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-noseLen * 0.4, 0);
  ctx.lineTo(-boomLen, 0);
  ctx.stroke();

  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-noseLen * 0.4, -cabinHalfW * 0.26);
  ctx.lineTo(-boomLen, -cabinHalfW * 0.14);
  ctx.moveTo(-noseLen * 0.4, cabinHalfW * 0.26);
  ctx.lineTo(-boomLen, cabinHalfW * 0.14);
  ctx.stroke();

  // Horizontal tailplane stabilizers
  const stabX = -boomLen * 0.78;
  const stabSpan = cabinHalfW * 1.45;
  ctx.fillStyle = heli.accentColor;
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 0.75;
  ctx.fillRect(stabX - 2.2, -stabSpan, 4.4, stabSpan * 2);
  ctx.strokeRect(stabX - 2.2, -stabSpan, 4.4, stabSpan * 2);

  // Tail fin / Fenestron shroud thickness
  ctx.fillStyle = heli.accentColor;
  ctx.fillRect(-boomLen - 3, heli.tailType === "fenestron" ? -2.4 : -1.4, 6, heli.tailType === "fenestron" ? 4.8 : 2.8);

  // Fuselage teardrop / transport hull
  ctx.fillStyle = heli.primaryColor;
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(noseLen, 0);
  ctx.bezierCurveTo(noseLen, -cabinHalfW, noseLen * 0.2, -cabinHalfW * 1.05, -noseLen * 0.75, -cabinHalfW * 0.72);
  ctx.lineTo(-noseLen * 0.88, 0);
  ctx.lineTo(-noseLen * 0.75, cabinHalfW * 0.72);
  ctx.bezierCurveTo(noseLen * 0.2, cabinHalfW * 1.05, noseLen, cabinHalfW, noseLen, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Center accent stripe + twin cowling detail
  ctx.fillStyle = heli.accentColor;
  ctx.fillRect(-noseLen * 0.65, -cabinHalfW * 0.28, noseLen * 1.15, cabinHalfW * 0.56);

  // Cockpit windshield top curve
  ctx.fillStyle = "#0284c7";
  ctx.beginPath();
  ctx.ellipse(noseLen * 0.48, 0, noseLen * 0.34, cabinHalfW * 0.68, 0, -Math.PI * 0.55, Math.PI * 0.55);
  ctx.fill();

  // Swept rotor disc circle (true diameter!) + spinning blades
  if (rotorIntact) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.08)";
    ctx.strokeStyle = "rgba(248, 250, 252, 0.55)";
    ctx.lineWidth = 1.0;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, rotorR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    const baseAng = opts.simTime * (12 + heli.mainBlades * 1.8);
    ctx.strokeStyle = "rgba(15, 23, 42, 0.86)";
    ctx.lineWidth = heli.mainBlades >= 4 ? 1.8 : 2.1;
    for (let i = 0; i < heli.mainBlades; i++) {
      const a = baseAng + (i * Math.PI * 2) / heli.mainBlades;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * rotorR, Math.sin(a) * rotorR);
      ctx.stroke();
    }
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Damaged rotor hub after wire strike
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, -4);
    ctx.lineTo(6, 5);
    ctx.moveTo(5, -5);
    ctx.lineTo(-5, 4);
    ctx.stroke();
  }

  ctx.restore();
}

export interface FrontHeliDrawOptions {
  x: number;
  y: number;
  scale: number;
  rollRad: number;
  simTime: number;
  damaged?: boolean;
  rotorIntact?: boolean;
  dangerRing?: boolean;
}

/**
 * Draws the selected Nepal helicopter head-on (Front/Cockpit Orthographic X-Z Plane).
 * Distinct fuselage width, twin-engine top cowlings, skids vs wheels, and rotor span.
 */
export function drawHelicopterFrontView(
  ctx: CanvasRenderingContext2D,
  heli: HelicopterSpec,
  opts: FrontHeliDrawOptions
): void {
  const g = PROFILES[heli.id];
  const s = opts.scale * g.scaleBias;
  const rotorIntact = opts.rotorIntact !== false;
  const bodyW =
    heli.id === "mi17"
      ? 12.5
      : heli.id === "h130" || heli.id === "bell412" || heli.id === "aw139"
        ? 9.8
        : heli.id === "r66" || heli.id === "bell206"
          ? 6.8
          : 8.2;
  const bodyH = heli.id === "mi17" ? 10.5 : heli.engineCount === 2 ? 8.2 : 7.0;
  const rotorSpan = g.rotorHalfSpan * 0.96;

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.rotate(opts.rollRad);

  if (opts.dangerRing) {
    ctx.strokeStyle = "rgba(239, 68, 68, 0.92)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, (16 + 5 * Math.sin(opts.simTime * 14)) * s, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.scale(s, s);

  // Tail fin visible rising behind fuselage
  ctx.fillStyle = heli.accentColor;
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-1.2, -bodyH);
  ctx.lineTo(0, -bodyH - 7.5);
  ctx.lineTo(1.2, -bodyH);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Landing gear head-on
  if (heli.gearType === "skids") {
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(-bodyW * 0.72, bodyH * 0.65);
    ctx.lineTo(-bodyW * 1.05, bodyH + 4.8);
    ctx.moveTo(bodyW * 0.72, bodyH * 0.65);
    ctx.lineTo(bodyW * 1.05, bodyH + 4.8);
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(-bodyW * 1.05, bodyH + 4.8, 1.4, 0, Math.PI * 2);
    ctx.arc(bodyW * 1.05, bodyH + 4.8, 1.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (heli.gearType === "wheels_fixed") {
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-bodyW * 0.85, bodyH * 0.55);
    ctx.lineTo(-bodyW * 1.15, bodyH + 5);
    ctx.moveTo(bodyW * 0.85, bodyH * 0.55);
    ctx.lineTo(bodyW * 1.15, bodyH + 5);
    ctx.moveTo(0, bodyH * 0.75);
    ctx.lineTo(0, bodyH + 4.2);
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-bodyW * 1.25, bodyH + 3, 2.4, 4.4);
    ctx.fillRect(bodyW * 1.05, bodyH + 3, 2.4, 4.4);
    ctx.fillRect(-1.1, bodyH + 2.8, 2.2, 3.8);
  } else {
    ctx.fillStyle = heli.bellyColor;
    ctx.beginPath();
    ctx.ellipse(-bodyW * 0.98, bodyH * 0.55, 2.6, 2.2, 0, 0, Math.PI * 2);
    ctx.ellipse(bodyW * 0.98, bodyH * 0.55, 2.6, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Twin-engine top cowling intakes if twin-engine
  if (heli.engineCount === 2) {
    ctx.fillStyle = heli.bellyColor;
    ctx.beginPath();
    ctx.arc(-bodyW * 0.34, -bodyH * 0.92, 2.4, 0, Math.PI * 2);
    ctx.arc(bodyW * 0.34, -bodyH * 0.92, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fuselage cross-section body
  ctx.fillStyle = heli.primaryColor;
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.ellipse(0, 0, bodyW, bodyH, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Lower accent band
  ctx.fillStyle = heli.accentColor;
  ctx.fillRect(-bodyW * 0.85, bodyH * 0.18, bodyW * 1.7, bodyH * 0.32);

  // Split cockpit windshield
  ctx.fillStyle = "#0284c7";
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.ellipse(0, -bodyH * 0.18, bodyW * 0.74, bodyH * 0.45, 0, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -bodyH * 0.63);
  ctx.lineTo(0, -bodyH * 0.18);
  ctx.stroke();

  // Landing light glow (when flying intact)
  if (!opts.damaged) {
    ctx.fillStyle = "rgba(254, 240, 138, 0.92)";
    ctx.beginPath();
    ctx.arc(0, bodyH * 0.64, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rotor mast & spinning blades
  const mastTop = -bodyH - 5.2;
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = heli.engineCount === 2 ? 2.2 : 1.8;
  ctx.beginPath();
  ctx.moveTo(0, -bodyH);
  ctx.lineTo(0, mastTop);
  ctx.stroke();

  if (rotorIntact) {
    const span = rotorSpan * (0.90 + 0.10 * Math.sin(opts.simTime * (32 + heli.mainBlades * 5)));
    ctx.strokeStyle = "rgba(15, 23, 42, 0.82)";
    ctx.lineWidth = heli.mainBlades >= 4 ? 2.4 : 1.9;
    ctx.beginPath();
    ctx.moveTo(-span, mastTop);
    ctx.lineTo(span, mastTop);
    ctx.stroke();
  } else {
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, mastTop + 3);
    ctx.lineTo(0, mastTop);
    ctx.lineTo(5, mastTop - 4);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}
