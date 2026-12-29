import {
  analyzeMarkerCable,
  closingTimeSeconds,
  compareRopeAgainstWsps,
  isaAtmosphere,
  type MarkerCableInput
} from "./physics.js";
import { escapeXmlStrict } from "./sanitize.js";

/**
 * Pure zero-dependency SVG figure generators backed directly by src/physics.ts.
 * Output follows Wikipedia / engineering journal conventions: crisp white
 * canvas, Okabe-Ito colorblind-safe palette, accessible <title>/<desc>,
 * explicit SVG text presentation attributes for maximum renderer portability,
 * and strict XML escaping with zero external resources or scripts.
 */

export interface GeneratedFigure {
  filename: string;
  svg: string;
}

const FONT = "Helvetica, Arial, DejaVu Sans, sans-serif";

// Okabe-Ito colorblind-safe palette + neutral engineering grays
const PALETTE = {
  bg: "#ffffff",
  border: "#d1d5db",
  grid: "#e5e7eb",
  axis: "#374151",
  ink: "#111827",
  subInk: "#4b5563",
  blue: "#0072B2",
  blueText: "#005A8D",
  green: "#009E73",
  darkGreen: "#046C4E",
  amber: "#E69F00",
  amberText: "#8A5A00",
  vermilion: "#D55E00",
  vermilionText: "#B44600",
  crimson: "#991B1B",
  slate: "#4B5563"
} as const;

type TextStyle =
  | "title"
  | "subtitle"
  | "panel"
  | "axis"
  | "tick"
  | "anno"
  | "annoBold"
  | "footnote";

const TEXT_PRESETS: Record<
  TextStyle,
  { size: number; weight: number; fill: string }
> = {
  title: { size: 15.5, weight: 700, fill: PALETTE.ink },
  subtitle: { size: 11.2, weight: 400, fill: PALETTE.subInk },
  panel: { size: 12.2, weight: 700, fill: PALETTE.ink },
  axis: { size: 11.8, weight: 600, fill: "#1f2937" },
  tick: { size: 10.5, weight: 400, fill: PALETTE.axis },
  anno: { size: 10.5, weight: 400, fill: "#1f2937" },
  annoBold: { size: 10.5, weight: 700, fill: PALETTE.ink },
  footnote: { size: 9.8, weight: 400, fill: PALETTE.subInk }
};

function fmt(n: number, decimals = 2): string {
  if (!Number.isFinite(n)) {
    throw new Error(`Non-finite SVG coordinate computed: ${n}`);
  }
  return Number(n.toFixed(decimals)).toString();
}

function svgText(
  x: number,
  y: number,
  content: string,
  style: TextStyle,
  opts: { anchor?: "start" | "middle" | "end"; fill?: string; transform?: string } = {}
): string {
  const preset = TEXT_PRESETS[style];
  const fill = opts.fill ?? preset.fill;
  const anchorAttr = opts.anchor ? ` text-anchor="${opts.anchor}"` : "";
  const transformAttr = opts.transform ? ` transform="${opts.transform}"` : "";
  const weightAttr = preset.weight !== 400 ? ` font-weight="${preset.weight}"` : "";
  return `  <text x="${fmt(x)}" y="${fmt(y)}" font-family="${FONT}" font-size="${preset.size}"${weightAttr} fill="${fill}"${anchorAttr}${transformAttr}>${escapeXmlStrict(content)}</text>`;
}

function svgWrapper(
  width: number,
  height: number,
  idPrefix: string,
  title: string,
  desc: string,
  body: string
): string {
  const safeTitle = escapeXmlStrict(title);
  const safeDesc = escapeXmlStrict(desc);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="${idPrefix}-title ${idPrefix}-desc">
  <title id="${idPrefix}-title">${safeTitle}</title>
  <desc id="${idPrefix}-desc">${safeDesc}</desc>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="1" rx="3" />
${body}
</svg>
`;
}

/**
 * Figure 1: Detection Distance vs. Time to Impact (Fog vs. Cockpit EFB Alert).
 */
export function renderFogVsEfbSvg(): string {
  const W = 880;
  const H = 485;
  const x0 = 72;
  const x1 = 738;
  const y0 = 78;
  const y1 = 404;
  const plotW = x1 - x0;
  const plotH = y1 - y0;

  const dMax = 1000;
  const tMax = 35;
  const sx = (d: number) => x0 + (d / dMax) * plotW;
  const sy = (t: number) => y1 - (t / tMax) * plotH;

  const parts: string[] = [];
  parts.push(
    svgText(24, 30, "Detection Distance vs. Time to Impact in Himalayan Valley Corridors", "title")
  );
  parts.push(
    svgText(
      24,
      49,
      "Rotorcraft closing time t = d / v across valley fog visibility (50-150 m) versus cockpit EFB alert radii (800-1,000 m)",
      "subtitle"
    )
  );

  // Vertical visibility bands
  parts.push(
    `  <rect x="${fmt(sx(50))}" y="${y0}" width="${fmt(sx(150) - sx(50))}" height="${plotH}" fill="#f3f4f6" />`
  );
  parts.push(
    `  <line x1="${fmt(sx(50))}" y1="${y0}" x2="${fmt(sx(50))}" y2="${y1}" stroke="#9ca3af" stroke-dasharray="4,3" stroke-width="1" />`
  );
  parts.push(
    `  <line x1="${fmt(sx(150))}" y1="${y0}" x2="${fmt(sx(150))}" y2="${y1}" stroke="#9ca3af" stroke-dasharray="4,3" stroke-width="1" />`
  );
  parts.push(svgText(sx(100), y0 + 16, "Valley fog", "annoBold", { anchor: "middle", fill: "#4b5563" }));
  parts.push(svgText(sx(100), y0 + 30, "(50-150 m)", "footnote", { anchor: "middle" }));

  parts.push(
    `  <rect x="${fmt(sx(800))}" y="${y0}" width="${fmt(sx(1000) - sx(800))}" height="${plotH}" fill="#ecfdf5" />`
  );
  parts.push(
    `  <line x1="${fmt(sx(800))}" y1="${y0}" x2="${fmt(sx(800))}" y2="${y1}" stroke="${PALETTE.green}" stroke-dasharray="4,3" stroke-width="1" />`
  );
  parts.push(
    svgText(sx(885), y0 + 16, "EFB alert radius", "annoBold", {
      anchor: "middle",
      fill: PALETTE.darkGreen
    })
  );
  parts.push(
    svgText(sx(885), y0 + 30, "(800-1,000 m)", "footnote", {
      anchor: "middle",
      fill: PALETTE.darkGreen
    })
  );

  // Gridlines & ticks
  for (let t = 0; t <= tMax; t += 5) {
    const yy = sy(t);
    if (t > 0) {
      parts.push(
        `  <line x1="${x0}" y1="${fmt(yy)}" x2="${x1}" y2="${fmt(yy)}" stroke="${PALETTE.grid}" stroke-width="1" />`
      );
    }
    parts.push(
      `  <line x1="${x0 - 5}" y1="${fmt(yy)}" x2="${x0}" y2="${fmt(yy)}" stroke="${PALETTE.axis}" stroke-width="1" />`
    );
    parts.push(svgText(x0 - 9, yy + 3.5, String(t), "tick", { anchor: "end" }));
  }
  for (let d = 0; d <= dMax; d += 100) {
    const xx = sx(d);
    if (d > 0) {
      parts.push(
        `  <line x1="${fmt(xx)}" y1="${y0}" x2="${fmt(xx)}" y2="${y1}" stroke="${PALETTE.grid}" stroke-width="1" />`
      );
    }
    parts.push(
      `  <line x1="${fmt(xx)}" y1="${y1}" x2="${fmt(xx)}" y2="${y1 + 5}" stroke="${PALETTE.axis}" stroke-width="1" />`
    );
    parts.push(svgText(xx, y1 + 19, String(d), "tick", { anchor: "middle" }));
  }

  // Pilot recognition + rotor thrust latency band (1.5 - 2.5 s)
  const yBandTop = sy(2.5);
  const yBandBot = sy(1.5);
  parts.push(
    `  <rect x="${x0}" y="${fmt(yBandTop)}" width="${plotW}" height="${fmt(yBandBot - yBandTop)}" fill="${PALETTE.vermilion}" fill-opacity="0.22" />`
  );
  parts.push(
    `  <line x1="${x0}" y1="${fmt(yBandTop)}" x2="${x1}" y2="${fmt(yBandTop)}" stroke="${PALETTE.vermilion}" stroke-width="1" stroke-dasharray="3,2" />`
  );
  parts.push(
    svgText(sx(560), yBandTop - 5, "Pilot recognition + rotor thrust latency (1.5-2.5 s)", "annoBold", {
      anchor: "middle",
      fill: PALETTE.vermilionText
    })
  );

  // Speed curves computed directly from closingTimeSeconds()
  const curves: Array<{ kt: number; label: string; color: string; textColor: string; dash?: string }> = [
    { kt: 60, label: "60 kt", color: PALETTE.green, textColor: PALETTE.darkGreen },
    { kt: 80, label: "80 kt", color: PALETTE.blue, textColor: PALETTE.blueText },
    { kt: 100, label: "100 kt", color: PALETTE.amber, textColor: PALETTE.amberText },
    { kt: 135, label: "135 kt", color: PALETTE.vermilion, textColor: PALETTE.vermilionText, dash: "7,3" }
  ];

  for (const c of curves) {
    const tEnd = closingTimeSeconds(dMax, c.kt);
    const dashAttr = c.dash ? ` stroke-dasharray="${c.dash}"` : "";
    parts.push(
      `  <line x1="${fmt(sx(0))}" y1="${fmt(sy(0))}" x2="${fmt(sx(dMax))}" y2="${fmt(sy(tEnd))}" stroke="${c.color}" stroke-width="2.4"${dashAttr} />`
    );
    parts.push(
      svgText(x1 + 10, sy(tEnd) + 4, `${c.label} (${tEnd.toFixed(1)} s)`, "annoBold", {
        fill: c.textColor
      })
    );
  }

  // Callout 1: upper-left open sky, leader connected cleanly to box bottom edge
  const tFog100 = closingTimeSeconds(100, 100);
  const tEfb800 = closingTimeSeconds(800, 100);
  const box1X = sx(185);
  const box1Y = sy(28.8);
  const box1W = 220;
  const box1H = 38;
  parts.push(
    `  <line x1="${fmt(sx(100))}" y1="${fmt(sy(tFog100) - 5)}" x2="${fmt(box1X + 42)}" y2="${fmt(box1Y + box1H)}" stroke="${PALETTE.vermilion}" stroke-width="1.2" stroke-dasharray="3,2" />`
  );
  parts.push(
    `  <circle cx="${fmt(sx(100))}" cy="${fmt(sy(tFog100))}" r="4.5" fill="${PALETTE.vermilion}" stroke="#ffffff" stroke-width="1.5" />`
  );
  parts.push(
    `  <rect x="${fmt(box1X)}" y="${fmt(box1Y)}" width="${box1W}" height="${box1H}" rx="3" fill="#ffffff" stroke="${PALETTE.vermilion}" stroke-width="1.1" />`
  );
  parts.push(
    svgText(box1X + 10, box1Y + 15, `100 kt in 100 m fog: ${tFog100.toFixed(2)} s`, "annoBold", {
      fill: PALETTE.vermilionText
    })
  );
  parts.push(svgText(box1X + 10, box1Y + 29, "Inside reaction window (unrecoverable)", "footnote"));

  // Callout 2: lower-right open area below 135 kt curve, fully inside plot x1
  const box2X = sx(615);
  const box2Y = sy(8.6);
  const box2W = 224;
  const box2H = 38;
  parts.push(
    `  <line x1="${fmt(sx(800))}" y1="${fmt(sy(tEfb800) + 5)}" x2="${fmt(box2X + 130)}" y2="${fmt(box2Y)}" stroke="${PALETTE.blue}" stroke-width="1.2" stroke-dasharray="3,2" />`
  );
  parts.push(
    `  <circle cx="${fmt(sx(800))}" cy="${fmt(sy(tEfb800))}" r="4.5" fill="${PALETTE.blue}" stroke="#ffffff" stroke-width="1.5" />`
  );
  parts.push(
    `  <rect x="${fmt(box2X)}" y="${fmt(box2Y)}" width="${box2W}" height="${box2H}" rx="3" fill="#ffffff" stroke="${PALETTE.blue}" stroke-width="1.1" />`
  );
  parts.push(
    svgText(box2X + 10, box2Y + 15, `100 kt at 800 m EFB: ${tEfb800.toFixed(2)} s`, "annoBold", {
      fill: PALETTE.blueText
    })
  );
  parts.push(svgText(box2X + 10, box2Y + 29, "Adequate time for climb or turn-back", "footnote"));

  // Axes & labels
  parts.push(
    `  <polyline points="${x0},${y0} ${x0},${y1} ${x1},${y1}" fill="none" stroke="${PALETTE.axis}" stroke-width="1.3" />`
  );
  parts.push(svgText((x0 + x1) / 2, y1 + 42, "Detection distance, d (m)", "axis", { anchor: "middle" }));
  parts.push(
    svgText(22, (y0 + y1) / 2, "Time to impact, t (s)", "axis", {
      anchor: "middle",
      transform: `rotate(-90 22 ${fmt((y0 + y1) / 2)})`
    })
  );
  parts.push(
    svgText(
      24,
      H - 14,
      "Source: src/physics.ts (closingTimeSeconds). At 80-100 kt in 50-100 m fog, closing time is 0.97-2.43 s; at 800-1,000 m EFB alert, 15.55-24.30 s.",
      "footnote"
    )
  );

  return svgWrapper(
    W,
    H,
    "fig1",
    "Detection Distance vs. Time to Impact in Himalayan Valley Corridors",
    "Chart comparing rotorcraft closing time at 60, 80, 100, and 135 knots against fog visibility (50 to 150 m), cockpit EFB alert radius (800 to 1000 m), and the 1.5 to 2.5 second pilot reaction latency band.",
    parts.join("\n")
  );
}

const MARKER_CONFIGS: Array<
  Omit<
    MarkerCableInput,
    "spanM" | "altitudeM" | "markerCount" | "windSpeedMs" | "towerExtensionM"
  > & {
    shortLabel: [string, string];
    color: string;
    dash?: string;
  }
> = [
  {
    label: "10 mm steel + 16 spheres (H0=14 kN)",
    shortLabel: ["10mm Steel", "+ Spheres"],
    ropeMassKgPerM: 0.4,
    ropeDiameterM: 0.01,
    ropeAxialStiffnessN: 4.78e6,
    ropeMblN: 69_800,
    pretensionN: 14_000,
    markerMassKg: 5.5,
    markerFrontalAreaM2: Math.PI * 0.3 * 0.3,
    markerCd: 0.45,
    color: PALETTE.slate
  },
  {
    label: "10 mm UHMWPE + 16 spheres (H0=14 kN)",
    shortLabel: ["10mm UHMWPE", "+ Spheres"],
    ropeMassKgPerM: 0.061,
    ropeDiameterM: 0.01,
    ropeAxialStiffnessN: 2.82e6,
    ropeMblN: 105_000,
    pretensionN: 14_000,
    markerMassKg: 5.5,
    markerFrontalAreaM2: Math.PI * 0.3 * 0.3,
    markerCd: 0.45,
    color: PALETTE.blue,
    dash: "6,4"
  },
  {
    label: "6 mm UHMWPE + 16 spheres (H0=6 kN)",
    shortLabel: ["6mm UHMWPE", "+ Spheres"],
    ropeMassKgPerM: 0.023,
    ropeDiameterM: 0.006,
    ropeAxialStiffnessN: 1.06e6,
    ropeMblN: 40_800,
    pretensionN: 6_000,
    markerMassKg: 5.5,
    markerFrontalAreaM2: Math.PI * 0.3 * 0.3,
    markerCd: 0.45,
    color: PALETTE.amber
  },
  {
    label: "6 mm UHMWPE + 16 spinners (H0=6 kN)",
    shortLabel: ["6mm UHMWPE", "+ Spinners"],
    ropeMassKgPerM: 0.023,
    ropeDiameterM: 0.006,
    ropeAxialStiffnessN: 1.06e6,
    ropeMblN: 40_800,
    pretensionN: 6_000,
    markerMassKg: 0.6,
    markerFrontalAreaM2: 0.0375,
    markerCd: 0.8,
    color: PALETTE.green
  }
];

/**
 * Figure 2: 2-Panel Secondary Marker Cable Mechanics (Wind Blowout & Tower Moment).
 */
export function renderMarkerCableMechanicsSvg(): string {
  const W = 960;
  const H = 515;
  const atm = isaAtmosphere(2200);
  const parts: string[] = [];

  parts.push(
    svgText(24, 30, "Secondary Overhead Marker Cable: Wind Blowout vs. Tower Overturning Moment", "title")
  );
  parts.push(
    svgText(
      24,
      49,
      `500 m gorge span at 2,200 m MSL (ISA ρ = ${atm.densityKgM3.toFixed(4)} kg/m³), 16 markers (29.41 m spacing), Δh = 5 m tower extension`,
      "subtitle"
    )
  );

  // ---- PANEL (a): Wind Blowout Curve ----
  const ax0 = 66;
  const ax1 = 448;
  const ay0 = 92;
  const ay1 = 382;
  const aW = ax1 - ax0;
  const aH = ay1 - ay0;
  const vMax = 30;
  const swingMax = 20;
  const sax = (v: number) => ax0 + (v / vMax) * aW;
  const say = (s: number) => ay1 - (s / swingMax) * aH;

  parts.push(svgText(ax0, ay0 - 12, "(a) Mid-Span Lateral Wind Swing vs. Crosswind Speed", "panel"));

  for (let s = 0; s <= swingMax; s += 4) {
    const yy = say(s);
    if (s > 0) {
      parts.push(
        `  <line x1="${ax0}" y1="${fmt(yy)}" x2="${ax1}" y2="${fmt(yy)}" stroke="${PALETTE.grid}" stroke-width="1" />`
      );
    }
    parts.push(
      `  <line x1="${ax0 - 4}" y1="${fmt(yy)}" x2="${ax0}" y2="${fmt(yy)}" stroke="${PALETTE.axis}" stroke-width="1" />`
    );
    parts.push(svgText(ax0 - 8, yy + 3.5, String(s), "tick", { anchor: "end" }));
  }
  for (let v = 0; v <= vMax; v += 5) {
    const xx = sax(v);
    if (v > 0) {
      parts.push(
        `  <line x1="${fmt(xx)}" y1="${ay0}" x2="${fmt(xx)}" y2="${ay1}" stroke="${PALETTE.grid}" stroke-width="1" />`
      );
    }
    parts.push(
      `  <line x1="${fmt(xx)}" y1="${ay1}" x2="${fmt(xx)}" y2="${ay1 + 4}" stroke="${PALETTE.axis}" stroke-width="1" />`
    );
    parts.push(svgText(xx, ay1 + 17, String(v), "tick", { anchor: "middle" }));
  }

  parts.push(
    `  <line x1="${fmt(sax(25))}" y1="${ay0}" x2="${fmt(sax(25))}" y2="${ay1}" stroke="${PALETTE.vermilion}" stroke-dasharray="4,3" stroke-width="1.2" />`
  );
  parts.push(
    svgText(sax(25) - 5, ay0 + 14, "25 m/s gust", "annoBold", {
      anchor: "end",
      fill: PALETTE.vermilionText
    })
  );

  const windSteps = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 25, 26, 28, 30];
  const results25 = MARKER_CONFIGS.map((cfg) =>
    analyzeMarkerCable({
      ...cfg,
      spanM: 500,
      altitudeM: 2200,
      markerCount: 16,
      windSpeedMs: 25,
      towerExtensionM: 5
    })
  );

  for (const cfg of MARKER_CONFIGS) {
    const pts = windSteps
      .map((v) => {
        const res = analyzeMarkerCable({
          ...cfg,
          spanM: 500,
          altitudeM: 2200,
          markerCount: 16,
          windSpeedMs: v,
          towerExtensionM: 5
        });
        return `${fmt(sax(v))},${fmt(say(res.gustLateralSwingM))}`;
      })
      .join(" ");
    const dashAttr = cfg.dash ? ` stroke-dasharray="${cfg.dash}"` : "";
    parts.push(
      `  <polyline points="${pts}" fill="none" stroke="${cfg.color}" stroke-width="2.2"${dashAttr} />`
    );
  }

  results25.forEach((res, idx) => {
    const cfg = MARKER_CONFIGS[idx]!;
    parts.push(
      `  <circle cx="${fmt(sax(25))}" cy="${fmt(say(res.gustLateralSwingM))}" r="3.6" fill="${cfg.color}" stroke="#ffffff" stroke-width="1.2" />`
    );
  });

  // Panel (a) legend
  const legX = ax0 + 8;
  const legY = ay0 + 8;
  parts.push(
    `  <rect x="${legX}" y="${legY}" width="234" height="96" rx="3" fill="#ffffff" fill-opacity="0.95" stroke="${PALETTE.border}" stroke-width="1" />`
  );
  MARKER_CONFIGS.forEach((cfg, idx) => {
    const ly = legY + 17 + idx * 18;
    const dashAttr = cfg.dash ? ` stroke-dasharray="${cfg.dash}"` : "";
    parts.push(
      `  <line x1="${legX + 8}" y1="${ly}" x2="${legX + 28}" y2="${ly}" stroke="${cfg.color}" stroke-width="2.2"${dashAttr} />`
    );
    parts.push(svgText(legX + 34, ly + 3.5, cfg.label, "footnote", { fill: PALETTE.ink }));
  });
  parts.push(svgText(legX + 8, legY + 89, "Note: 10 mm ropes overlap (equal diameter).", "footnote"));

  parts.push(
    `  <polyline points="${ax0},${ay0} ${ax0},${ay1} ${ax1},${ay1}" fill="none" stroke="${PALETTE.axis}" stroke-width="1.3" />`
  );
  parts.push(svgText((ax0 + ax1) / 2, ay1 + 38, "Crosswind speed, V (m/s)", "axis", { anchor: "middle" }));
  parts.push(
    svgText(20, (ay0 + ay1) / 2, "Mid-span lateral swing (m)", "axis", {
      anchor: "middle",
      transform: `rotate(-90 20 ${fmt((ay0 + ay1) / 2)})`
    })
  );

  // ---- PANEL (b): Grouped Bar Chart of Tower Moment ----
  const bx0 = 528;
  const bx1 = 934;
  const by0 = 92;
  const by1 = 382;
  const bW = bx1 - bx0;
  const bH = by1 - by0;
  const mMax = 100;
  const sby = (m: number) => by1 - (m / mMax) * bH;

  parts.push(svgText(bx0, by0 - 12, "(b) Added Tower Overturning Moment (Δh = 5 m)", "panel"));

  for (let m = 0; m <= mMax; m += 20) {
    const yy = sby(m);
    if (m > 0) {
      parts.push(
        `  <line x1="${bx0}" y1="${fmt(yy)}" x2="${bx1}" y2="${fmt(yy)}" stroke="${PALETTE.grid}" stroke-width="1" />`
      );
    }
    parts.push(
      `  <line x1="${bx0 - 4}" y1="${fmt(yy)}" x2="${bx0}" y2="${fmt(yy)}" stroke="${PALETTE.axis}" stroke-width="1" />`
    );
    parts.push(svgText(bx0 - 8, yy + 3.5, String(m), "tick", { anchor: "end" }));
  }

  // Panel (b) legend in open upper-right above lower UHMWPE bars
  parts.push(
    `  <rect x="${bx1 - 196}" y="${by0 + 6}" width="190" height="24" rx="3" fill="#ffffff" stroke="${PALETTE.border}" stroke-width="1" />`
  );
  parts.push(
    `  <rect x="${bx1 - 188}" y="${by0 + 13}" width="12" height="10" fill="#93c5fd" stroke="${PALETTE.blue}" stroke-width="1" />`
  );
  parts.push(svgText(bx1 - 172, by0 + 22, "Still air", "footnote", { fill: PALETTE.ink }));
  parts.push(
    `  <rect x="${bx1 - 116}" y="${by0 + 13}" width="12" height="10" fill="${PALETTE.vermilion}" />`
  );
  parts.push(svgText(bx1 - 100, by0 + 22, "25 m/s gust", "footnote", { fill: PALETTE.ink }));

  const groupW = bW / 4;
  const barW = 30;
  results25.forEach((res, idx) => {
    const cfg = MARKER_CONFIGS[idx]!;
    const cx = bx0 + groupW * (idx + 0.5);

    const hStill = by1 - sby(res.stillTowerMomentKNm);
    const hGust = by1 - sby(res.gustTowerMomentKNm);

    parts.push(
      `  <rect x="${fmt(cx - barW - 2)}" y="${fmt(sby(res.stillTowerMomentKNm))}" width="${barW}" height="${fmt(hStill)}" fill="#93c5fd" stroke="${PALETTE.blue}" stroke-width="1" />`
    );
    parts.push(
      svgText(cx - barW / 2 - 2, sby(res.stillTowerMomentKNm) - 5, res.stillTowerMomentKNm.toFixed(0), "tick", {
        anchor: "middle"
      })
    );

    parts.push(
      `  <rect x="${fmt(cx + 2)}" y="${fmt(sby(res.gustTowerMomentKNm))}" width="${barW}" height="${fmt(hGust)}" fill="${PALETTE.vermilion}" />`
    );
    parts.push(
      svgText(cx + barW / 2 + 2, sby(res.gustTowerMomentKNm) - 5, res.gustTowerMomentKNm.toFixed(1), "annoBold", {
        anchor: "middle",
        fill: PALETTE.vermilionText
      })
    );

    parts.push(svgText(cx, by1 + 15, cfg.shortLabel[0], "tick", { anchor: "middle" }));
    parts.push(svgText(cx, by1 + 28, cfg.shortLabel[1], "tick", { anchor: "middle" }));
  });

  // Drag split callout box below Panel (b)
  const steelRes = results25[0]!;
  const cablePct = Math.round((steelRes.cableDragN / steelRes.totalWindDragN) * 100);
  const spherePct = 100 - cablePct;
  parts.push(
    `  <rect x="${bx0}" y="${by1 + 42}" width="${bW}" height="38" rx="3" fill="#f9fafb" stroke="${PALETTE.border}" stroke-width="1" />`
  );
  parts.push(
    svgText(
      bx0 + 10,
      by1 + 57,
      `25 m/s drag split (10 mm steel, ${Math.round(steelRes.totalWindDragN).toLocaleString("en-US")} N total):`,
      "annoBold"
    )
  );
  parts.push(
    svgText(
      bx0 + 10,
      by1 + 72,
      `Bare 500 m rope = ${Math.round(steelRes.cableDragN).toLocaleString("en-US")} N (${cablePct}%) vs. 16 spheres = ${Math.round(steelRes.markerDragN)} N (${spherePct}%) — 2.7× ratio.`,
      "footnote"
    )
  );

  parts.push(
    `  <polyline points="${bx0},${by0} ${bx0},${by1} ${bx1},${by1}" fill="none" stroke="${PALETTE.axis}" stroke-width="1.3" />`
  );
  parts.push(
    svgText(bx0 - 44, (by0 + by1) / 2, "Overturning moment (kN·m)", "axis", {
      anchor: "middle",
      transform: `rotate(-90 ${bx0 - 44} ${fmt((by0 + by1) / 2)})`
    })
  );
  parts.push(
    svgText(
      24,
      H - 14,
      "Source: src/physics.ts (analyzeMarkerCable, elastic cubic state equation). Ice accretion and dynamic galloping excluded (lower-bound loads).",
      "footnote"
    )
  );

  return svgWrapper(
    W,
    H,
    "fig2",
    "Secondary Overhead Marker Cable: Wind Blowout vs. Tower Overturning Moment",
    "Two-panel engineering plot comparing mid-span lateral wind swing (0 to 30 m/s) and added 5 m tower overturning moments for 10 mm steel and 6 mm or 10 mm UHMWPE marker cables.",
    parts.join("\n")
  );
}

/**
 * Figure 3: WSPS Qualification Limit vs. Material Ropeway Cable Strength.
 */
export function renderWspsComparisonSvg(): string {
  const W = 780;
  const H = 455;
  const x0 = 80;
  const x1 = 744;
  const y0 = 80;
  const y1 = 368;
  const plotW = x1 - x0;
  const plotH = y1 - y0;
  const yMax = 450;
  const sy = (kn: number) => y1 - (kn / yMax) * plotH;

  const c16 = compareRopeAgainstWsps(16);
  const c20 = compareRopeAgainstWsps(20);
  const c24 = compareRopeAgainstWsps(24);

  const bars = [
    {
      label1: '3/8" (9.5 mm)',
      label2: "WSPS ref guy wire",
      kn: 48.0,
      ratio: 1.0,
      color: PALETTE.green
    },
    {
      label1: "16 mm rope",
      label2: "6×19 IWRC haul",
      kn: c16.estimatedMblKN,
      ratio: c16.mblRatioVsWsps,
      color: PALETTE.amber
    },
    {
      label1: "20 mm rope",
      label2: "6×19 IWRC haul",
      kn: c20.estimatedMblKN,
      ratio: c20.mblRatioVsWsps,
      color: PALETTE.vermilion
    },
    {
      label1: "24 mm rope",
      label2: "6×19 IWRC haul",
      kn: c24.estimatedMblKN,
      ratio: c24.mblRatioVsWsps,
      color: PALETTE.crimson
    }
  ];

  const parts: string[] = [];
  parts.push(
    svgText(24, 30, "Wire Strike Protection System (WSPS) Limit vs. Material Ropeway Strength", "title")
  );
  parts.push(
    svgText(
      24,
      49,
      "Minimum breaking load (MBL) of 6×19 IWRC steel haul ropes (1,960 N/mm²) compared against light-helicopter WSPS cutter limit",
      "subtitle"
    )
  );

  for (let kn = 0; kn <= yMax; kn += 50) {
    const yy = sy(kn);
    if (kn > 0) {
      parts.push(
        `  <line x1="${x0}" y1="${fmt(yy)}" x2="${x1}" y2="${fmt(yy)}" stroke="${PALETTE.grid}" stroke-width="1" />`
      );
    }
    parts.push(
      `  <line x1="${x0 - 5}" y1="${fmt(yy)}" x2="${x0}" y2="${fmt(yy)}" stroke="${PALETTE.axis}" stroke-width="1" />`
    );
    parts.push(svgText(x0 - 9, yy + 3.5, String(kn), "tick", { anchor: "end" }));
  }

  const yLim = sy(48.0);
  parts.push(
    `  <line x1="${x0}" y1="${fmt(yLim)}" x2="${x1}" y2="${fmt(yLim)}" stroke="${PALETTE.green}" stroke-width="1.8" stroke-dasharray="6,4" />`
  );

  const slotW = plotW / bars.length;
  const barW = 78;

  bars.forEach((b, idx) => {
    const cx = x0 + slotW * (idx + 0.5);
    const topY = sy(b.kn);
    const barH = y1 - topY;
    parts.push(
      `  <rect x="${fmt(cx - barW / 2)}" y="${fmt(topY)}" width="${barW}" height="${fmt(barH)}" fill="${b.color}" rx="2" />`
    );
    parts.push(svgText(cx, topY - 17, `${b.kn.toFixed(1)} kN`, "annoBold", { anchor: "middle" }));
    parts.push(svgText(cx, topY - 4, `(${b.ratio.toFixed(2)}× WSPS)`, "footnote", { anchor: "middle" }));
    parts.push(svgText(cx, y1 + 17, b.label1, "annoBold", { anchor: "middle" }));
    parts.push(svgText(cx, y1 + 31, b.label2, "footnote", { anchor: "middle" }));
  });

  // Unobstructed callout box in open upper-left sky pointing to 48 kN line
  parts.push(
    `  <rect x="96" y="102" width="286" height="40" rx="3" fill="#ffffff" stroke="${PALETTE.green}" stroke-width="1.1" />`
  );
  parts.push(
    svgText(106, 118, "WSPS shear qualification limit ≈ 48 kN", "annoBold", {
      fill: PALETTE.darkGreen
    })
  );
  parts.push(svgText(106, 133, '3/8" 7-strand guy wire (≥30 kt fuselage nose strike)', "footnote"));
  parts.push(
    `  <line x1="238" y1="142" x2="238" y2="${fmt(yLim - 4)}" stroke="${PALETTE.green}" stroke-width="1.2" stroke-dasharray="3,2" />`
  );
  parts.push(`  <circle cx="238" cy="${fmt(yLim)}" r="3.5" fill="${PALETTE.green}" />`);

  parts.push(
    `  <polyline points="${x0},${y0} ${x0},${y1} ${x1},${y1}" fill="none" stroke="${PALETTE.axis}" stroke-width="1.3" />`
  );
  parts.push(
    svgText(22, (y0 + y1) / 2, "Minimum breaking load, MBL (kN)", "axis", {
      anchor: "middle",
      transform: `rotate(-90 22 ${fmt((y0 + y1) / 2)})`
    })
  );
  parts.push(
    svgText(
      24,
      H - 14,
      "Source: src/physics.ts (EN 12385-4 6×19 IWRC scaling). Cutters also leave the 10.69 m H125 main rotor disc unprotected.",
      "footnote"
    )
  );

  return svgWrapper(
    W,
    H,
    "fig3",
    "Wire Strike Protection System (WSPS) Limit vs. Material Ropeway Cable Strength",
    "Bar chart showing that 16 mm, 20 mm, and 24 mm hydropower material ropeway steel cables carry 3.72x to 8.38x the 48 kN minimum breaking load limit of standard light-helicopter WSPS cutters.",
    parts.join("\n")
  );
}

/**
 * Figure 4: Valley Gorge Cross-Section Schematic (Marker Wire vs. 3D EFB Buffer).
 */
export function renderGorgeCrossSectionSvg(): string {
  const W = 880;
  const H = 500;
  const parts: string[] = [];

  parts.push(
    svgText(
      24,
      30,
      "Valley Gorge Cross-Section: Dual-Cable Marker Wire vs. 3D EFB Clearance Envelope",
      "title"
    )
  );
  parts.push(
    svgText(
      24,
      49,
      'Schematic showing the "duck-under" hazard on raised marker wires versus conservative GPS/EFB obstacle clearance (+150 m V, ±300 m H)',
      "subtitle"
    )
  );

  const fx0 = 36;
  const fx1 = 844;
  const fy0 = 66;
  const fy1 = 426;
  parts.push(
    `  <rect x="${fx0}" y="${fy0}" width="${fx1 - fx0}" height="${fy1 - fy0}" fill="#f8fafc" stroke="${PALETTE.border}" stroke-width="1" />`
  );

  // 3D EFB Safety Buffer Box (above highest anchor + 150 m)
  const boxX0 = 132;
  const boxX1 = 748;
  const boxY0 = 122;
  const boxY1 = 368;
  parts.push(
    `  <rect x="${boxX0}" y="${boxY0}" width="${boxX1 - boxX0}" height="${boxY1 - boxY0}" fill="${PALETTE.blue}" fill-opacity="0.09" stroke="${PALETTE.blue}" stroke-width="1.6" stroke-dasharray="7,4" />`
  );
  parts.push(
    `  <line x1="${fx0}" y1="${boxY0}" x2="${fx1}" y2="${boxY0}" stroke="${PALETTE.blue}" stroke-width="1.4" stroke-dasharray="3,3" />`
  );
  parts.push(
    `  <rect x="${fx0 + 10}" y="${boxY0 - 21}" width="310" height="18" rx="2" fill="#ffffff" fill-opacity="0.95" />`
  );
  parts.push(
    svgText(fx0 + 16, boxY0 - 8, "EFB clearance ceiling = max(elev_A, elev_B) + 150 m", "annoBold", {
      fill: PALETTE.blueText
    })
  );

  // Valley slopes and river floor
  parts.push(
    `  <polygon points="${fx0},256 186,266 268,324 385,404 495,404 612,304 688,238 ${fx1},214 ${fx1},${fy1} ${fx0},${fy1}" fill="#e5e7eb" stroke="#6b7280" stroke-width="1.4" />`
  );
  parts.push(
    `  <path d="M 385,404 Q 440,416 495,404 L 495,${fy1} L 385,${fy1} Z" fill="#bfdbfe" stroke="${PALETTE.blue}" stroke-width="1" />`
  );
  parts.push(svgText(440, 420, "River gorge floor", "footnote", { anchor: "middle", fill: "#1e3a8a" }));

  // Anchor A (left bank)
  const ax = 196;
  const aBaseY = 266;
  const aHubY = 240;
  const aTopY = 204;
  parts.push(
    `  <rect x="${ax - 6}" y="${aHubY}" width="12" height="${aBaseY - aHubY}" fill="#4b5563" stroke="#111827" stroke-width="1" />`
  );
  parts.push(
    `  <line x1="${ax}" y1="${aTopY}" x2="${ax}" y2="${aHubY}" stroke="${PALETTE.vermilion}" stroke-width="2.5" />`
  );
  parts.push(svgText(ax - 12, aBaseY + 18, "Anchor A", "annoBold", { anchor: "end" }));
  parts.push(svgText(ax - 12, aBaseY + 31, "(Live GPS fix)", "footnote", { anchor: "end" }));

  // Anchor B (right bank)
  const bx = 682;
  const bBaseY = 238;
  const bHubY = 212;
  const bTopY = 176;
  parts.push(
    `  <rect x="${bx - 6}" y="${bHubY}" width="12" height="${bBaseY - bHubY}" fill="#4b5563" stroke="#111827" stroke-width="1" />`
  );
  parts.push(
    `  <line x1="${bx}" y1="${bTopY}" x2="${bx}" y2="${bHubY}" stroke="${PALETTE.vermilion}" stroke-width="2.5" />`
  );
  parts.push(svgText(bx + 12, bBaseY + 18, "Anchor B", "annoBold"));
  parts.push(svgText(bx + 12, bBaseY + 31, "(Satellite map tap)", "footnote"));

  // Load-bearing haul cable and upper marker cable
  parts.push(
    `  <path d="M ${ax},${aHubY} Q 439,352 ${bx},${bHubY}" fill="none" stroke="#1f2937" stroke-width="2.4" />`
  );
  parts.push(
    `  <path d="M ${ax},${aTopY} Q 439,268 ${bx},${bTopY}" fill="none" stroke="${PALETTE.vermilion}" stroke-width="1.6" stroke-dasharray="5,3" />`
  );

  const quadPt = (
    t: number,
    xA: number,
    yA: number,
    xC: number,
    yC: number,
    xB: number,
    yB: number
  ) => ({
    x: (1 - t) * (1 - t) * xA + 2 * (1 - t) * t * xC + t * t * xB,
    y: (1 - t) * (1 - t) * yA + 2 * (1 - t) * t * yC + t * t * yB
  });
  for (const t of [0.16, 0.33, 0.5, 0.67, 0.84]) {
    const p = quadPt(t, ax, aTopY, 439, 268, bx, bTopY);
    parts.push(
      `  <circle cx="${fmt(p.x)}" cy="${fmt(p.y)}" r="5.5" fill="${PALETTE.vermilion}" stroke="#ffffff" stroke-width="1.1" />`
    );
  }

  // Labels placed completely clear of both cables
  parts.push(
    svgText(
      405,
      192,
      "Upper marker cable + 600 mm orange spheres (+5 m mast)",
      "annoBold",
      { anchor: "middle", fill: PALETTE.vermilionText }
    )
  );
  parts.push(
    svgText(466, 315, "Unmarked load-bearing steel haul rope (16-24 mm)", "annoBold", {
      anchor: "middle",
      fill: PALETTE.ink
    })
  );

  const heliGlyph = (cx: number, cy: number, color: string) => `  <g transform="translate(${cx},${cy})">
    <line x1="-18" y1="-8" x2="18" y2="-8" stroke="${color}" stroke-width="2" />
    <line x1="0" y1="-8" x2="0" y2="-3" stroke="${color}" stroke-width="1.8" />
    <ellipse cx="0" cy="0" rx="11" ry="5" fill="${color}" />
    <line x1="-10" y1="0" x2="-22" y2="-2" stroke="${color}" stroke-width="2" />
    <line x1="-22" y1="-6" x2="-22" y2="2" stroke="${color}" stroke-width="1.6" />
    <line x1="-7" y1="6" x2="8" y2="6" stroke="${color}" stroke-width="1.4" />
  </g>`;

  // Helicopter 1: Safe EFB transit above +150 m ceiling
  parts.push(heliGlyph(440, 96, PALETTE.green));
  parts.push(
    svgText(468, 93, "EFB-alerted transit above +150 m ceiling", "annoBold", {
      fill: PALETTE.darkGreen
    })
  );
  parts.push(
    svgText(468, 107, "Clear of terrain, tower, QNH drift, and rotor margin", "footnote", {
      fill: PALETTE.darkGreen
    })
  );

  // Helicopter 2: Duck-under hazard cleanly between upper and lower wires
  parts.push(heliGlyph(326, 260, PALETTE.crimson));
  parts.push(
    `  <line x1="340" y1="264" x2="394" y2="288" stroke="${PALETTE.crimson}" stroke-width="1.6" stroke-dasharray="3,2" />`
  );
  parts.push(
    `  <rect x="278" y="328" width="256" height="32" rx="3" fill="#ffffff" stroke="${PALETTE.crimson}" stroke-width="1" />`
  );
  parts.push(
    svgText(286, 341, '"Duck-under" risk in marginal visibility:', "annoBold", {
      fill: PALETTE.crimson
    })
  );
  parts.push(svgText(286, 354, "Descending below spheres enters unseen haul rope", "footnote"));

  // Vertical buffer dimension line on right side
  const dimX = 716;
  parts.push(
    `  <line x1="${dimX}" y1="${boxY0 + 3}" x2="${dimX}" y2="${bBaseY - 3}" stroke="${PALETTE.blue}" stroke-width="1.4" />`
  );
  parts.push(
    `  <line x1="${dimX - 5}" y1="${boxY0 + 3}" x2="${dimX + 5}" y2="${boxY0 + 3}" stroke="${PALETTE.blue}" stroke-width="1.4" />`
  );
  parts.push(
    `  <line x1="${dimX - 5}" y1="${bBaseY - 3}" x2="${dimX + 5}" y2="${bBaseY - 3}" stroke="${PALETTE.blue}" stroke-width="1.4" />`
  );
  parts.push(
    `  <rect x="${dimX + 8}" y="150" width="112" height="44" rx="2" fill="#ffffff" fill-opacity="0.95" stroke="${PALETTE.blue}" stroke-width="0.9" />`
  );
  parts.push(svgText(dimX + 14, 164, "+150 m Vertical", "annoBold", { fill: PALETTE.blueText }));
  parts.push(svgText(dimX + 14, 177, "DEM + tower +", "footnote"));
  parts.push(svgText(dimX + 14, 189, "QNH + clearance", "footnote"));

  // Horizontal buffer dimension bar
  const hDimY = 386;
  parts.push(
    `  <line x1="${boxX0}" y1="${hDimY}" x2="${boxX1}" y2="${hDimY}" stroke="${PALETTE.blue}" stroke-width="1.4" />`
  );
  parts.push(
    `  <line x1="${boxX0}" y1="${hDimY - 5}" x2="${boxX0}" y2="${hDimY + 5}" stroke="${PALETTE.blue}" stroke-width="1.4" />`
  );
  parts.push(
    `  <line x1="${boxX1}" y1="${hDimY - 5}" x2="${boxX1}" y2="${hDimY + 5}" stroke="${PALETTE.blue}" stroke-width="1.4" />`
  );
  parts.push(
    `  <rect x="272" y="${hDimY - 10}" width="336" height="18" rx="2" fill="#ffffff" />`
  );
  parts.push(
    svgText(440, hDimY + 3, "±300 m Horizontal EFB Corridor (multipath + tap + reaction)", "annoBold", {
      anchor: "middle",
      fill: PALETTE.blueText
    })
  );

  // Bottom Legend Bar
  const ly = 450;
  parts.push(
    `  <line x1="36" y1="${ly}" x2="66" y2="${ly}" stroke="#1f2937" stroke-width="2.4" />`
  );
  parts.push(svgText(72, ly + 3.5, "Load-bearing steel ropeway", "footnote", { fill: PALETTE.ink }));
  parts.push(
    `  <line x1="242" y1="${ly}" x2="272" y2="${ly}" stroke="${PALETTE.vermilion}" stroke-width="1.8" stroke-dasharray="5,3" />`
  );
  parts.push(`  <circle cx="257" cy="${ly}" r="4" fill="${PALETTE.vermilion}" />`);
  parts.push(svgText(278, ly + 3.5, "Upper marker cable + spheres", "footnote", { fill: PALETTE.ink }));
  parts.push(
    `  <rect x="458" y="${ly - 6}" width="24" height="12" fill="${PALETTE.blue}" fill-opacity="0.12" stroke="${PALETTE.blue}" stroke-dasharray="4,2" />`
  );
  parts.push(svgText(488, ly + 3.5, "3D EFB warning box (src/geo.ts)", "footnote", { fill: PALETTE.ink }));

  parts.push(
    svgText(
      24,
      H - 12,
      "Not to scale vertically. Buffer budget matches src/lifecycle.ts defaults (300 m horizontal, 150 m vertical) and docs/MITIGATION_ANALYSIS.md.",
      "footnote"
    )
  );

  return svgWrapper(
    W,
    H,
    "fig4",
    "Valley Gorge Cross-Section: Dual-Cable Marker Wire vs. 3D EFB Clearance Envelope",
    "Schematic cross-section of a Himalayan valley gorge showing a sagging steel material ropeway, an overhead marker cable with spheres, the duck-under hazard, and the +150 m vertical by +/-300 m horizontal EFB buffer.",
    parts.join("\n")
  );
}

export function renderAllFigures(): GeneratedFigure[] {
  return [
    { filename: "fig1-fog-vs-efb-reaction.svg", svg: renderFogVsEfbSvg() },
    { filename: "fig2-marker-cable-mechanics.svg", svg: renderMarkerCableMechanicsSvg() },
    { filename: "fig3-wsps-vs-ropeway-mbl.svg", svg: renderWspsComparisonSvg() },
    { filename: "fig4-gorge-cross-section.svg", svg: renderGorgeCrossSectionSvg() }
  ];
}
