import { safeJsonParse, sanitizeText } from "../src/sanitize.js";
import type { CaptureMethod, WireCategory } from "../src/types.js";

export const DRAFT_STORAGE_KEY = "nrco_phase2_draft_v1";

const VALID_CATEGORIES = new Set<WireCategory>([
  "material_ropeway",
  "tuin",
  "transmission_span",
  "zipline",
  "other"
]);

export interface DraftFormState {
  name: string;
  district: string;
  category: WireCategory;
  bufH: string;
  bufV: string;
  aLat: string;
  aLon: string;
  aElev: string;
  aViaGps: boolean;
  aAccuracyM?: number;
  bLat: string;
  bLon: string;
  bElev: string;
  bViaGps: boolean;
  bAccuracyM?: number;
}

/**
 * Selects the schema capture_method automatically based on whether one or both
 * anchors were captured with a live GNSS fix.
 */
export function resolveCaptureMethod(
  anchorAViaGps: boolean,
  anchorBViaGps: boolean
): CaptureMethod {
  return anchorAViaGps && anchorBViaGps ? "dual_gps" : "one_bank_gps_sat_tap";
}

export function hasAnyDraftContent(draft: DraftFormState): boolean {
  return Boolean(
    draft.name.trim() ||
      draft.district.trim() ||
      draft.aLat.trim() ||
      draft.aLon.trim() ||
      draft.bLat.trim() ||
      draft.bLon.trim()
  );
}

function cleanStr(value: unknown, maxLen: number): string {
  return typeof value === "string" ? sanitizeText(value, maxLen) : "";
}

function cleanOptNum(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

export function serializeDraftState(draft: DraftFormState): string {
  return JSON.stringify(draft);
}

export function parseDraftState(raw: string): DraftFormState | null {
  try {
    const obj = safeJsonParse<Record<string, unknown>>(raw, 32 * 1024);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    const rawCat = cleanStr(obj.category, 32) as WireCategory;
    return {
      name: cleanStr(obj.name, 80),
      district: cleanStr(obj.district, 48),
      category: VALID_CATEGORIES.has(rawCat) ? rawCat : "material_ropeway",
      bufH: cleanStr(obj.bufH, 10) || "300",
      bufV: cleanStr(obj.bufV, 10) || "150",
      aLat: cleanStr(obj.aLat, 20),
      aLon: cleanStr(obj.aLon, 20),
      aElev: cleanStr(obj.aElev, 12),
      aViaGps: obj.aViaGps === true,
      aAccuracyM: cleanOptNum(obj.aAccuracyM),
      bLat: cleanStr(obj.bLat, 20),
      bLon: cleanStr(obj.bLon, 20),
      bElev: cleanStr(obj.bElev, 12),
      bViaGps: obj.bViaGps === true,
      bAccuracyM: cleanOptNum(obj.bAccuracyM)
    };
  } catch {
    return null;
  }
}

export function saveDraftToStorage(draft: DraftFormState): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (!hasAnyDraftContent(draft)) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      return;
    }
    localStorage.setItem(DRAFT_STORAGE_KEY, serializeDraftState(draft));
  } catch {
    // Ignore storage quota / private-tab errors cleanly
  }
}

export function loadDraftFromStorage(): DraftFormState | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = parseDraftState(raw);
    return parsed && hasAnyDraftContent(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearDraftStorage(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}
