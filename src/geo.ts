import type { AnchorPoint, CableSpan } from "./types.js";

const EARTH_RADIUS_M = 6_371_008.8;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const FEET_PER_METER = 3.28084;

export interface LatLon {
  lat: number;
  lon: number;
}

export function haversineDistanceM(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLon = (b.lon - a.lon) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function initialBearingDeg(a: LatLon, b: LatLon): number {
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const dLon = (b.lon - a.lon) * DEG_TO_RAD;

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  return ((Math.atan2(y, x) * RAD_TO_DEG) + 360) % 360;
}

export function destinationPoint(
  origin: LatLon,
  bearingDeg: number,
  distanceM: number
): LatLon {
  const angularDist = distanceM / EARTH_RADIUS_M;
  const bearingRad = bearingDeg * DEG_TO_RAD;
  const lat1 = origin.lat * DEG_TO_RAD;
  const lon1 = origin.lon * DEG_TO_RAD;

  const sinLat2 =
    Math.sin(lat1) * Math.cos(angularDist) +
    Math.cos(lat1) * Math.sin(angularDist) * Math.cos(bearingRad);
  const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));

  const y = Math.sin(bearingRad) * Math.sin(angularDist) * Math.cos(lat1);
  const x = Math.cos(angularDist) - Math.sin(lat1) * Math.sin(lat2);
  const lon2 = lon1 + Math.atan2(y, x);

  return {
    lat: roundCoord(lat2 * RAD_TO_DEG),
    lon: roundCoord((((lon2 * RAD_TO_DEG) + 540) % 360) - 180)
  };
}

export function midpoint(a: LatLon, b: LatLon): LatLon {
  return {
    lat: roundCoord((a.lat + b.lat) / 2),
    lon: roundCoord((a.lon + b.lon) / 2)
  };
}

export function metersToFeet(meters: number): number {
  return Math.round(meters * FEET_PER_METER);
}

export function clearanceCeilingMeters(span: CableSpan): number | undefined {
  const elevs = [span.anchor_a.elev_m, span.anchor_b.elev_m].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (elevs.length === 0) return undefined;
  return Math.round(Math.max(...elevs) + span.buffer_vertical_m);
}

/**
 * Closed 10-vertex chamfered capsule around the cable centerline in [lon, lat] order.
 * Low vertex count keeps EFB map rendering fast while maintaining full buffer radius
 * beyond both valley anchors.
 */
export function buildCorridorPolygon(
  a: AnchorPoint,
  b: AnchorPoint,
  halfWidthM: number
): Array<[number, number]> {
  const bearingAB = initialBearingDeg(a, b);
  const bearingBA = (bearingAB + 180) % 360;

  const capOffsets = [90, 45, 0, -45, -90];
  const ring: Array<[number, number]> = [];

  for (const offset of capOffsets) {
    const pt = destinationPoint(b, (bearingAB + offset + 360) % 360, halfWidthM);
    ring.push([pt.lon, pt.lat]);
  }
  for (const offset of capOffsets) {
    const pt = destinationPoint(a, (bearingBA + offset + 360) % 360, halfWidthM);
    ring.push([pt.lon, pt.lat]);
  }
  if (ring.length > 0 && ring[0]) {
    ring.push([ring[0][0], ring[0][1]]);
  }
  return ring;
}

function roundCoord(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
