import type { MarkerCableSuiteEntry } from "../src/figures.js";
import { closingTimeSeconds } from "../src/physics.js";

export type WindDirection = "ltr" | "rtl";
export type FlightMode = "efb" | "visual";

export interface WindDescription {
  label: string;
  kmh: number;
  level: "calm" | "moderate" | "strong" | "severe";
}

export interface FogDescription {
  label: string;
  opacity: number;
  level: "dense" | "moderate" | "light";
}

export interface StrainDescription {
  label: string;
  severity: "low" | "moderate" | "high";
}

export interface PlainMarkerRow {
  shortName: string;
  subtitle: string;
  weightAnalogy: string;
  dragLevel: "low" | "moderate" | "high";
  dragLabel: string;
  swingLabel: string;
  strain: StrainDescription;
  verdict: string;
  isSpinner: boolean;
}

export interface HelicopterFrameState {
  xNorm: number; // 0..1 across gorge canvas
  yNorm: number; // 0 = high sky, 1 = river floor
  pitchRad: number;
  alertState: "cruising" | "efb_alert" | "safe_clearance" | "fog_danger" | "fog_caution";
  hudHeadline: string;
  hudDetail: string;
  tFogSec: number;
  tEfbSec: number;
}

export function describeWindStrength(windSpeedMs: number): WindDescription {
  const safe = Math.max(0, Number.isFinite(windSpeedMs) ? windSpeedMs : 0);
  const kmh = Math.round(safe * 3.6);
  if (safe <= 2) return { label: "Calm air", kmh, level: "calm" };
  if (safe <= 11) return { label: "Moderate valley breeze", kmh, level: "moderate" };
  if (safe <= 21) return { label: "Strong gorge wind", kmh, level: "strong" };
  return { label: "Severe mountain gust", kmh, level: "severe" };
}

export function describeFogVisibility(fogDistanceM: number): FogDescription {
  const clamped = Math.max(40, Math.min(500, Number.isFinite(fogDistanceM) ? fogDistanceM : 100));
  // Smooth non-linear drop: 40 m -> 0.88 dense fog, 100 m -> 0.68 thick fog, 250 m -> 0.22 mist, 500 m -> 0.03 clear
  const ratio = (clamped - 40) / (500 - 40);
  const opacity = Number((0.88 * Math.pow(1 - ratio, 1.75) + 0.03).toFixed(2));
  if (clamped <= 100) return { label: "Dense valley fog", opacity, level: "dense" };
  if (clamped <= 200) return { label: "Patchy gorge mist", opacity, level: "moderate" };
  if (clamped <= 340) return { label: "Light mountain haze", opacity, level: "light" };
  return { label: "Clear mountain air", opacity, level: "light" };
}

export function describeTowerStrain(gustMomentKNm: number): StrainDescription {
  if (gustMomentKNm >= 65) return { label: "Heavy strain", severity: "high" };
  if (gustMomentKNm >= 38) return { label: "Moderate strain", severity: "moderate" };
  return { label: "Lighter load", severity: "low" };
}

export function describeWeightAnalogy(massKg: number): string {
  if (massKg <= 30) return "≈ 1 heavy suitcase";
  if (massKg <= 85) return "≈ 1 adult";
  if (massKg <= 145) return "≈ 2 adults";
  if (massKg <= 230) return "≈ 3 adults";
  const adults = Math.max(3, Math.round(massKg / 70));
  return `≈ ${adults} adults`;
}

export function describeMarkerPlainRow(
  entry: MarkerCableSuiteEntry,
  index: number
): PlainMarkerRow {
  const r = entry.result;
  const isSpinner = entry.label.toLowerCase().includes("spinner");
  const strain = describeTowerStrain(r.gustTowerMomentKNm);

  const dragLevel: "low" | "moderate" | "high" =
    r.totalWindDragN >= 2000 ? "high" : r.totalWindDragN >= 1300 ? "moderate" : "low";
  const dragLabel =
    dragLevel === "high" ? "Strong wind push" : dragLevel === "moderate" ? "Medium wind push" : "Lower wind push";

  const swingLabel =
    r.blowoutAngleDeg >= 70
      ? `Swings far sideways (${r.gustLateralSwingM.toFixed(1)} m)`
      : r.blowoutAngleDeg >= 50
        ? `Wide sideways swing (${r.gustLateralSwingM.toFixed(1)} m)`
        : `Moderate swing (${r.gustLateralSwingM.toFixed(1)} m)`;

  const names: Array<[string, string]> = [
    ["Heavy Steel Cable + Orange Balls", "10 mm steel rope · classic marker wire"],
    ["Synthetic Dyneema + Orange Balls", "10 mm UHMWPE · lighter rope, same drag"],
    ["Thin Dyneema + Orange Balls", "6 mm UHMWPE · cuts cable wind drag 40%"],
    ["Thin Dyneema + Light Spinners", "6 mm UHMWPE · reflective spinning vanes"]
  ];
  const [shortName, subtitle] = names[index] ?? [entry.label, "Secondary marker cable"];

  let verdict: string;
  if (strain.severity === "high") {
    verdict = "High bending load on temporary hydropower towers; still invisible in dense fog.";
  } else if (isSpinner) {
    verdict = "Lowest tower weight & strain, but blows nearly sideways in gusts and fails in fog.";
  } else if (r.blowoutAngleDeg >= 55) {
    verdict = "Cuts tower load, but wide sideways wind swing needs extra cliff clearance.";
  } else {
    verdict = "Balanced weight and sag, though still needs cockpit EFB backup for valley fog.";
  }

  return {
    shortName,
    subtitle,
    weightAnalogy: describeWeightAnalogy(r.totalMassKg),
    dragLevel,
    dragLabel,
    swingLabel,
    strain,
    verdict,
    isSpinner
  };
}

/**
 * Computes normalized helicopter trajectory across the valley gorge for a single
 * flight pass (progress01 in [0, 1]), grounded in closingTimeSeconds().
 */
export function computeHelicopterPassState(
  progress01: number,
  opts: {
    mode: FlightMode;
    speedKnots: number;
    fogDistanceM: number;
    efbAlertDistanceM: number;
    safeClearanceYNorm?: number;
    wireStrikeYNorm?: number;
    cautionPullupYNorm?: number;
  }
): HelicopterFrameState {
  const p = Math.max(0, Math.min(1, progress01));
  const tFogSec = closingTimeSeconds(opts.fogDistanceM, opts.speedKnots);
  const tEfbSec = closingTimeSeconds(opts.efbAlertDistanceM, opts.speedKnots);

  const safeY = opts.safeClearanceYNorm ?? 0.20;
  const strikeY = opts.wireStrikeYNorm ?? 0.62;
  const cautionTopY = opts.cautionPullupYNorm ?? Math.max(safeY + 0.06, strikeY - 0.22);
  const entryY = Math.min(strikeY - 0.06, Math.max(safeY + 0.16, 0.52));

  // Horizontal travel from left ridge entry (0.06) to right exit (0.94)
  const xNorm = 0.06 + p * 0.88;

  if (opts.mode === "efb") {
    // Helicopter enters valley at entryY, triggers EFB alert early (~0.12),
    // smoothly climbs cleanly above the dynamic EFB ceiling (safeY) before mid-span.
    let yNorm = entryY;
    let pitchRad = 0.04;
    let alertState: HelicopterFrameState["alertState"] = "cruising";
    let hudHeadline = `EFB ACTIVE · ${opts.speedKnots} kt`;
    let hudDetail = `Scanning ${opts.efbAlertDistanceM} m ahead`;

    if (p >= 0.12 && p < 0.40) {
      const climbT = (p - 0.12) / 0.28;
      const eased = climbT * climbT * (3 - 2 * climbT);
      yNorm = entryY - eased * (entryY - safeY);
      pitchRad = -0.14 * Math.sin(climbT * Math.PI);
      alertState = "efb_alert";
      hudHeadline = `EFB ALERT (${tEfbSec.toFixed(1)} s warning)`;
      hudDetail = `Climbing cleanly above EFB safety ceiling`;
    } else if (p >= 0.40 && p < 0.78) {
      yNorm = safeY;
      pitchRad = 0.02;
      alertState = "safe_clearance";
      hudHeadline = "SAFE TRANSIT ABOVE CEILING";
      hudDetail = `${tEfbSec.toFixed(1)} s advance alert gave full climb margin`;
    } else if (p >= 0.78) {
      const descT = (p - 0.78) / 0.22;
      const eased = descT * descT * (3 - 2 * descT);
      yNorm = safeY + eased * Math.min(0.16, entryY - safeY);
      pitchRad = 0.06;
      alertState = "safe_clearance";
      hudHeadline = "SPAN CLEARED SAFELY";
      hudDetail = "Resuming valley corridor transit";
    }

    return {
      xNorm,
      yNorm,
      pitchRad,
      alertState,
      hudHeadline,
      hudDetail,
      tFogSec,
      tEfbSec
    };
  }

  // Visual / Fog Only mode: cruises down the gorge at steel haul-rope elevation (strikeY).
  // Sees wire only inside fogDistanceM -> if tFog <= 2.5 s, inside reaction latency!
  const unrecoverable = tFogSec <= 2.5;
  let yNorm = strikeY;
  let pitchRad = 0.04;
  let alertState: HelicopterFrameState["alertState"] = "cruising";
  let hudHeadline = `VISUAL ONLY (NO EFB) · ${opts.speedKnots} kt`;
  let hudDetail = `Fog visibility ${opts.fogDistanceM} m (${tFogSec.toFixed(2)} s to wire)`;

  if (unrecoverable) {
    if (p >= 0.38 && p <= 0.64) {
      alertState = "fog_danger";
      const jolt = Math.sin(((p - 0.38) / 0.26) * Math.PI);
      yNorm = strikeY - jolt * 0.03;
      pitchRad = -0.18 * jolt;
      hudHeadline = `TOO LATE: ${tFogSec.toFixed(2)} s IN ${opts.fogDistanceM} m FOG`;
      hudDetail = "Inside 1.5–2.5 s reaction window — wire strike zone";
    }
  } else {
    if (p >= 0.32 && p < 0.70) {
      const pullT = (p - 0.32) / 0.38;
      const eased = Math.sin(pullT * Math.PI);
      yNorm = strikeY - eased * (strikeY - cautionTopY);
      pitchRad = pullT < 0.5 ? -0.16 : 0.05;
      alertState = "fog_caution";
      hudHeadline = `TIGHT VISUAL CLIMB (${tFogSec.toFixed(2)} s)`;
      hudDetail = "Narrow margin — EFB still gives much earlier warning";
    }
  }

  return {
    xNorm,
    yNorm,
    pitchRad,
    alertState,
    hudHeadline,
    hudDetail,
    tFogSec,
    tEfbSec
  };
}


export type CameraViewMode = "scenic" | "side" | "top" | "front" | "dual" | "quad";

/**
 * Ensures multi-panel views never squeeze into tiny unreadable boxes on narrow devices:
 * - Phone: single view only (quad/dual -> side)
 * - Tablet: single view or 2-Up Side+Top (quad -> dual)
 * - Laptop: all 6 modes including Quad 2x2
 */
export function resolveEffectiveCameraMode(
  requested: CameraViewMode,
  activeLayout: "phone" | "tablet-portrait" | "tablet-landscape" | "laptop"
): CameraViewMode {
  if (activeLayout === "phone") {
    return requested === "quad" || requested === "dual" ? "side" : requested;
  }
  if (activeLayout === "tablet-portrait" || activeLayout === "tablet-landscape") {
    return requested === "quad" ? "dual" : requested;
  }
  return requested;
}

export function cameraModeLabel(mode: CameraViewMode): string {
  switch (mode) {
    case "scenic":
      return "Scenic Gorge";
    case "side":
      return "Side Profile (Y–Z)";
    case "top":
      return "Top Plan (X–Y)";
    case "front":
      return "Front / Cockpit (X–Z)";
    case "dual":
      return "2-Up (Side + Top)";
    case "quad":
      return "Quad 2×2 (All Views)";
  }
}
