/**
 * Pure formatting helpers for live field-photo coordinate stamps.
 * Uses Nepal Time (UTC+05:45, no daylight saving time).
 */

export const GPS_MAX_ACCURACY_M = 50;
export const NPT_OFFSET_MINUTES = 5 * 60 + 45;

export interface PhotoStampMeta {
  lat: number;
  lon: number;
  accuracyM?: number;
  elevM?: number;
  capturedAt: Date;
  statusTag?: string;
}

export function formatCoord(value: number, posHemi: string, negHemi: string): string {
  const hemi = value >= 0 ? posHemi : negHemi;
  return `${Math.abs(value).toFixed(5)}°${hemi}`;
}

export function formatLatLonPair(lat: number, lon: number): { latStr: string; lonStr: string } {
  return {
    latStr: formatCoord(lat, "N", "S"),
    lonStr: formatCoord(lon, "E", "W")
  };
}

export function formatNptTimestamp(date: Date): string {
  const shifted = new Date(date.getTime() + NPT_OFFSET_MINUTES * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const min = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min} NPT`;
}

export function buildStampLine(meta: PhotoStampMeta): string {
  const { latStr, lonStr } = formatLatLonPair(meta.lat, meta.lon);
  const parts: string[] = [`LAT ${latStr}`, `LON ${lonStr}`];
  if (typeof meta.accuracyM === "number" && Number.isFinite(meta.accuracyM)) {
    parts.push(`±${Math.round(meta.accuracyM)} m`);
  }
  if (typeof meta.elevM === "number" && Number.isFinite(meta.elevM)) {
    parts.push(`ALT ${Math.round(meta.elevM)} m`);
  }
  parts.push(formatNptTimestamp(meta.capturedAt));
  parts.push(meta.statusTag ?? "NRCO-PROV");
  return parts.join(" | ");
}

export function isGpsAccuracyAcceptable(
  accuracyM: number | undefined,
  maxMeters: number = GPS_MAX_ACCURACY_M
): boolean {
  return typeof accuracyM === "number" && Number.isFinite(accuracyM) && accuracyM >= 0 && accuracyM <= maxMeters;
}

export function sanitizeDownloadFilename(name: string): string {
  const clean = name.replace(/\.\./g, "_").replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^[._]+/, "").replace(/_{2,}/g, "_");
  return clean.length > 0 ? clean : "nrco-export";
}
