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
  const clamped = Math.max(40, Math.min(250, Number.isFinite(fogDistanceM) ? fogDistanceM : 100));
  // Smooth mapping: 40 m -> 0.88 dense fog, 100 m -> 0.68 thick fog, 250 m -> 0.14 light haze
  const ratio = (clamped - 40) / (250 - 40);
  const opacity = Number((0.88 - ratio * 0.74).toFixed(2));
  if (clamped <= 100) return { label: "Dense valley fog", opacity, level: "dense" };
  if (clamped <= 170) return { label: "Patchy gorge mist", opacity, level: "moderate" };
  return { label: "Light mountain haze", opacity, level: "light" };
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
  }
): HelicopterFrameState {
  const p = Math.max(0, Math.min(1, progress01));
  const tFogSec = closingTimeSeconds(opts.fogDistanceM, opts.speedKnots);
  const tEfbSec = closingTimeSeconds(opts.efbAlertDistanceM, opts.speedKnots);

  // Horizontal travel from left ridge entry (0.06) to right exit (0.94)
  const xNorm = 0.06 + p * 0.88;

  if (opts.mode === "efb") {
    // Helicopter enters valley low-medium (y=0.45), triggers EFB alert early (~0.18),
    // smoothly climbs above the +150 m clearance ceiling (y=0.17) before mid-span (0.50).
    let yNorm = 0.44;
    let pitchRad = 0.04; // slight nose-down cruise
    let alertState: HelicopterFrameState["alertState"] = "cruising";
    let hudHeadline = `EFB ACTIVE · ${opts.speedKnots} kt`;
    let hudDetail = `Scanning ${opts.efbAlertDistanceM} m ahead`;

    if (p >= 0.14 && p < 0.44) {
      const climbT = (p - 0.14) / 0.30;
      const eased = climbT * climbT * (3 - 2 * climbT);
      yNorm = 0.44 - eased * 0.27;
      pitchRad = -0.14 * Math.sin(climbT * Math.PI); // gentle nose-up climb
      alertState = "efb_alert";
      hudHeadline = `EFB ALERT (${tEfbSec.toFixed(1)} s warning)`;
      hudDetail = `Climbing cleanly above EFB safety ceiling`;
    } else if (p >= 0.44 && p < 0.78) {
      yNorm = 0.17;
      pitchRad = 0.02;
      alertState = "safe_clearance";
      hudHeadline = "SAFE TRANSIT ABOVE CEILING";
      hudDetail = `${tEfbSec.toFixed(1)} s advance alert gave full climb margin`;
    } else if (p >= 0.78) {
      const descT = (p - 0.78) / 0.22;
      const eased = descT * descT * (3 - 2 * descT);
      yNorm = 0.17 + eased * 0.16;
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

  // Visual / Fog Only mode: cruises down the gorge at cable elevation (y=0.49).
  // Sees wire only inside fogDistanceM -> if tFog <= 2.5 s, inside reaction latency!
  const unrecoverable = tFogSec <= 2.5;
  let yNorm = 0.49;
  let pitchRad = 0.05;
  let alertState: HelicopterFrameState["alertState"] = "cruising";
  let hudHeadline = `VISUAL ONLY (NO EFB) · ${opts.speedKnots} kt`;
  let hudDetail = `Fog visibility ${opts.fogDistanceM} m (${tFogSec.toFixed(2)} s to wire)`;

  if (unrecoverable) {
    // Late discovery right before the cable (p ~ 0.42..0.60)
    if (p >= 0.40 && p <= 0.64) {
      alertState = "fog_danger";
      const jolt = Math.sin(((p - 0.40) / 0.24) * Math.PI);
      yNorm = 0.49 - jolt * 0.04;
      pitchRad = -0.18 * jolt;
      hudHeadline = `TOO LATE: ${tFogSec.toFixed(2)} s IN ${opts.fogDistanceM} m FOG`;
      hudDetail = "Inside 1.5–2.5 s reaction window — wire strike zone";
    }
  } else {
    // Higher visibility (>2.5 s): tight late visual pull-up
    if (p >= 0.34 && p < 0.68) {
      const pullT = (p - 0.34) / 0.34;
      const eased = Math.sin(pullT * Math.PI);
      yNorm = 0.49 - eased * 0.21;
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
