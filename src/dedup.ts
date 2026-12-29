import { haversineDistanceM, initialBearingDeg, midpoint } from "./geo.js";
import type { AnchorPoint, CableSpan } from "./types.js";

/**
 * Direction-agnostic spatial deduplication for suspended cables.
 *
 * Accounts for Himalayan canyon GNSS multipath error (15-40 m), opposite-bank
 * satellite tap jitter (25-60 m), and the common case where Reporter B stands
 * on the opposite riverbank from Reporter A (swapping anchor_a and anchor_b).
 */

export type DuplicateSeverity = "exact_duplicate" | "probable_duplicate";

export interface DuplicateThresholds {
  /** Both endpoints within this radius (direct or swapped) -> exact duplicate */
  exactEndpointM: number;
  /** Both endpoints within this radius (direct or swapped) -> probable duplicate */
  probableEndpointM: number;
  /** Midpoint separation limit for axial-aligned duplicate detection */
  midpointM: number;
  /** Maximum acute bearing difference (degrees, modulo 180) for axial alignment */
  maxBearingDiffDeg: number;
  /** Minimum shorter/longer span length ratio for axial alignment (0..1) */
  minLengthRatio: number;
  /** Maximum elevation discrepancy (m) when both spans carry elevation */
  maxElevationDiffM: number;
}

export const DEFAULT_DUPLICATE_THRESHOLDS: DuplicateThresholds = {
  exactEndpointM: 50,
  probableEndpointM: 120,
  midpointM: 100,
  maxBearingDiffDeg: 15,
  minLengthRatio: 0.75,
  maxElevationDiffM: 80
};

export interface SpanGeometryCandidate {
  id?: string;
  anchor_a: AnchorPoint;
  anchor_b: AnchorPoint;
}

export interface DuplicateMatch {
  existingSpanId: string;
  severity: DuplicateSeverity;
  endpointMaxErrorM: number;
  midpointDistanceM: number;
  bearingDiffDeg: number;
  reversedAnchors: boolean;
  reason: string;
}

export function acuteBearingDiffDeg(b1: number, b2: number): number {
  const raw = Math.abs(b1 - b2) % 180;
  return raw > 90 ? 180 - raw : raw;
}

function spanMeanElevation(a: AnchorPoint, b: AnchorPoint): number | undefined {
  const vals = [a.elev_m, b.elev_m].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (vals.length === 0) return undefined;
  return vals.reduce((s, v) => s + v, 0) / vals.length;
}

export function compareSpanPair(
  candidate: SpanGeometryCandidate,
  existing: CableSpan,
  thresholds: DuplicateThresholds = DEFAULT_DUPLICATE_THRESHOLDS
): DuplicateMatch | null {
  const directMax = Math.max(
    haversineDistanceM(candidate.anchor_a, existing.anchor_a),
    haversineDistanceM(candidate.anchor_b, existing.anchor_b)
  );
  const swappedMax = Math.max(
    haversineDistanceM(candidate.anchor_a, existing.anchor_b),
    haversineDistanceM(candidate.anchor_b, existing.anchor_a)
  );

  const reversedAnchors = swappedMax < directMax;
  const endpointMaxErrorM = Math.min(directMax, swappedMax);

  const midCand = midpoint(candidate.anchor_a, candidate.anchor_b);
  const midExist = midpoint(existing.anchor_a, existing.anchor_b);
  const midpointDistanceM = haversineDistanceM(midCand, midExist);

  const bearingCand = initialBearingDeg(candidate.anchor_a, candidate.anchor_b);
  const bearingExist = initialBearingDeg(existing.anchor_a, existing.anchor_b);
  const bearingDiffDeg = acuteBearingDiffDeg(bearingCand, bearingExist);

  const elevCand = spanMeanElevation(candidate.anchor_a, candidate.anchor_b);
  const elevExist = spanMeanElevation(existing.anchor_a, existing.anchor_b);
  if (
    elevCand !== undefined &&
    elevExist !== undefined &&
    Math.abs(elevCand - elevExist) > thresholds.maxElevationDiffM
  ) {
    // Stacked cables at distinctly different vertical tiers (e.g. ridge vs river level)
    return null;
  }

  if (endpointMaxErrorM <= thresholds.exactEndpointM) {
    return {
      existingSpanId: existing.id,
      severity: "exact_duplicate",
      endpointMaxErrorM: Math.round(endpointMaxErrorM),
      midpointDistanceM: Math.round(midpointDistanceM),
      bearingDiffDeg: Math.round(bearingDiffDeg * 10) / 10,
      reversedAnchors,
      reason: `Anchors match ${existing.id} within ${Math.round(endpointMaxErrorM)} m (${reversedAnchors ? "opposite-bank order" : "same-bank order"}).`
    };
  }

  if (endpointMaxErrorM <= thresholds.probableEndpointM) {
    return {
      existingSpanId: existing.id,
      severity: "probable_duplicate",
      endpointMaxErrorM: Math.round(endpointMaxErrorM),
      midpointDistanceM: Math.round(midpointDistanceM),
      bearingDiffDeg: Math.round(bearingDiffDeg * 10) / 10,
      reversedAnchors,
      reason: `Anchors fall within ${Math.round(endpointMaxErrorM)} m GPS-jitter radius of ${existing.id}.`
    };
  }

  // Secondary check: same corridor midpoint + parallel bearing + similar length
  const lenCand = haversineDistanceM(candidate.anchor_a, candidate.anchor_b);
  const lenExist = haversineDistanceM(existing.anchor_a, existing.anchor_b);
  const lengthRatio =
    Math.max(lenCand, lenExist) > 0
      ? Math.min(lenCand, lenExist) / Math.max(lenCand, lenExist)
      : 0;

  if (
    midpointDistanceM <= thresholds.midpointM &&
    bearingDiffDeg <= thresholds.maxBearingDiffDeg &&
    lengthRatio >= thresholds.minLengthRatio
  ) {
    return {
      existingSpanId: existing.id,
      severity: "probable_duplicate",
      endpointMaxErrorM: Math.round(endpointMaxErrorM),
      midpointDistanceM: Math.round(midpointDistanceM),
      bearingDiffDeg: Math.round(bearingDiffDeg * 10) / 10,
      reversedAnchors,
      reason: `Aligned corridor matches ${existing.id} (midpoint ${Math.round(midpointDistanceM)} m apart, bearing diff ${bearingDiffDeg.toFixed(1)} deg).`
    };
  }

  return null;
}

export function findSpatialDuplicates(
  candidate: SpanGeometryCandidate,
  existingSpans: CableSpan[],
  thresholds: DuplicateThresholds = DEFAULT_DUPLICATE_THRESHOLDS,
  includeArchived = false
): DuplicateMatch[] {
  const matches: DuplicateMatch[] = [];
  for (const existing of existingSpans) {
    if (candidate.id && existing.id === candidate.id) continue;
    if (!includeArchived && existing.status === "archived") continue;
    const m = compareSpanPair(candidate, existing, thresholds);
    if (m) matches.push(m);
  }
  return matches.sort((a, b) => a.endpointMaxErrorM - b.endpointMaxErrorM);
}
