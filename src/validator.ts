import {
  compareSpanPair,
  DEFAULT_DUPLICATE_THRESHOLDS,
  type DuplicateThresholds
} from "./dedup.js";
import { haversineDistanceM } from "./geo.js";
import { sanitizeText } from "./sanitize.js";
import type { AnchorPoint, CableSpan, ValidationIssue, ValidationReport } from "./types.js";

export const NEPAL_BOUNDS = {
  latMin: 26.34,
  latMax: 30.45,
  lonMin: 80.05,
  lonMax: 88.21,
  elevMinM: 55,
  elevMaxM: 8850
} as const;

export const MIN_SPAN_LENGTH_M = 20;
export const MAX_SPAN_LENGTH_M = 5000;
export const WARN_SPAN_LENGTH_M = 2500;
export const MIN_HORIZONTAL_BUFFER_M = 100;
export const MAX_HORIZONTAL_BUFFER_M = 2000;
export const MIN_VERTICAL_BUFFER_M = 50;
export const MAX_VERTICAL_BUFFER_M = 1000;
export const MAX_ESTIMATED_SAG_M = 500;
export const STALE_ACTIVE_DAYS = 180;

const ID_PATTERN = /^NRCO-[A-Z0-9]{2,12}-[0-9]{3,6}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;

const VALID_CATEGORIES = new Set([
  "material_ropeway",
  "tuin",
  "transmission_span",
  "zipline",
  "other"
]);
const VALID_STATUSES = new Set([
  "provisional",
  "active",
  "pending_removal",
  "archived"
]);
const VALID_CAPTURE_METHODS = new Set([
  "dual_gps",
  "one_bank_gps_sat_tap",
  "cad_survey",
  "flight_track"
]);
const VALID_ELEV_SOURCES = new Set(["gps", "dem", "survey", "unknown"]);
const VALID_TIERS = new Set(["tier1_aviation", "tier2_project", "tier3_public"]);
const VALID_VERIFIED_TIERS = new Set(["tier1_aviation", "tier2_project"]);
const VALID_ACTIONS = new Set([
  "created",
  "verified",
  "confirmed_active",
  "flagged_removed",
  "removal_confirmed",
  "reinstated",
  "rejected_provisional"
]);
const VALID_EVIDENCE_TYPES = new Set([
  "live_photo",
  "survey_sheet",
  "dismantled_anchor_photo",
  "flight_observation"
]);

export function validateSpan(
  span: CableSpan,
  referenceNow: Date = new Date()
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!span || typeof span !== "object") {
    return [
      {
        spanId: "<invalid>",
        field: "root",
        severity: "error",
        message: "Span record must be a non-null object."
      }
    ];
  }

  const spanId = typeof span.id === "string" && span.id ? span.id : "<missing-id>";

  if (typeof span.id !== "string" || !ID_PATTERN.test(span.id)) {
    issues.push({
      spanId,
      field: "id",
      severity: "error",
      message: "ID must match NRCO-<REGION>-<NUMBER> (e.g. NRCO-DLK-001)."
    });
  }

  if (typeof span.name !== "string" || span.name.trim().length < 3 || span.name.length > 80) {
    issues.push({
      spanId,
      field: "name",
      severity: "error",
      message: "Span name must be between 3 and 80 characters."
    });
  }

  if (
    typeof span.district !== "string" ||
    span.district.trim().length < 2 ||
    span.district.length > 48
  ) {
    issues.push({
      spanId,
      field: "district",
      severity: "error",
      message: "District must be between 2 and 48 characters."
    });
  }

  if (typeof span.category !== "string" || !VALID_CATEGORIES.has(span.category)) {
    issues.push({
      spanId,
      field: "category",
      severity: "error",
      message: `Invalid wire category '${String(span.category)}'.`
    });
  }

  if (typeof span.status !== "string" || !VALID_STATUSES.has(span.status)) {
    issues.push({
      spanId,
      field: "status",
      severity: "error",
      message: `Invalid span status '${String(span.status)}'.`
    });
  }

  if (
    typeof span.capture_method !== "string" ||
    !VALID_CAPTURE_METHODS.has(span.capture_method)
  ) {
    issues.push({
      spanId,
      field: "capture_method",
      severity: "error",
      message: `Invalid capture_method '${String(span.capture_method)}'.`
    });
  }

  if (!span.anchor_a || !span.anchor_b) {
    issues.push({
      spanId,
      field: "anchor_a",
      severity: "error",
      message: "Both anchor_a and anchor_b must be present."
    });
    return issues;
  }

  validateAnchor(spanId, "anchor_a", span.anchor_a, issues);
  validateAnchor(spanId, "anchor_b", span.anchor_b, issues);

  const lengthM = haversineDistanceM(span.anchor_a, span.anchor_b);
  if (lengthM < MIN_SPAN_LENGTH_M) {
    issues.push({
      spanId,
      field: "anchor_b",
      severity: "error",
      message: `Span length (${Math.round(lengthM)} m) is below ${MIN_SPAN_LENGTH_M} m; likely duplicate bank pin.`
    });
  } else if (lengthM > MAX_SPAN_LENGTH_M) {
    issues.push({
      spanId,
      field: "anchor_b",
      severity: "error",
      message: `Span length (${Math.round(lengthM)} m) exceeds ${MAX_SPAN_LENGTH_M} m sanity limit.`
    });
  } else if (lengthM > WARN_SPAN_LENGTH_M) {
    issues.push({
      spanId,
      field: "anchor_b",
      severity: "warning",
      message: `Unusually long span (${Math.round(lengthM)} m); verify opposite-bank pin.`
    });
  }

  if (
    !Number.isFinite(span.buffer_horizontal_m) ||
    span.buffer_horizontal_m < MIN_HORIZONTAL_BUFFER_M ||
    span.buffer_horizontal_m > MAX_HORIZONTAL_BUFFER_M
  ) {
    issues.push({
      spanId,
      field: "buffer_horizontal_m",
      severity: "error",
      message: `Horizontal buffer must be between ${MIN_HORIZONTAL_BUFFER_M} m and ${MAX_HORIZONTAL_BUFFER_M} m.`
    });
  }

  if (
    !Number.isFinite(span.buffer_vertical_m) ||
    span.buffer_vertical_m < MIN_VERTICAL_BUFFER_M ||
    span.buffer_vertical_m > MAX_VERTICAL_BUFFER_M
  ) {
    issues.push({
      spanId,
      field: "buffer_vertical_m",
      severity: "error",
      message: `Vertical buffer must be between ${MIN_VERTICAL_BUFFER_M} m and ${MAX_VERTICAL_BUFFER_M} m.`
    });
  }

  if (
    span.estimated_sag_m !== undefined &&
    (!Number.isFinite(span.estimated_sag_m) ||
      span.estimated_sag_m < 0 ||
      span.estimated_sag_m > MAX_ESTIMATED_SAG_M)
  ) {
    issues.push({
      spanId,
      field: "estimated_sag_m",
      severity: "error",
      message: `estimated_sag_m must be between 0 and ${MAX_ESTIMATED_SAG_M} m.`
    });
  }

  if (
    span.expected_removal_date !== undefined &&
    (typeof span.expected_removal_date !== "string" ||
      !ISO_DATE_PATTERN.test(span.expected_removal_date) ||
      Number.isNaN(Date.parse(span.expected_removal_date)))
  ) {
    issues.push({
      spanId,
      field: "expected_removal_date",
      severity: "error",
      message: "expected_removal_date must be a valid YYYY-MM-DD date."
    });
  }

  if (span.anchor_a.elev_m === undefined && span.anchor_b.elev_m === undefined) {
    issues.push({
      spanId,
      field: "anchor_a.elev_m",
      severity: "warning",
      message: "Both anchors lack elevation; run DEM enrichment before cockpit release."
    });
  }

  const confirmedMs = Date.parse(span.last_confirmed_at);
  if (typeof span.last_confirmed_at !== "string" || Number.isNaN(confirmedMs)) {
    issues.push({
      spanId,
      field: "last_confirmed_at",
      severity: "error",
      message: "last_confirmed_at must be a valid ISO-8601 timestamp."
    });
  } else if (span.status === "active") {
    const ageDays = (referenceNow.getTime() - confirmedMs) / (1000 * 60 * 60 * 24);
    if (ageDays > STALE_ACTIVE_DAYS) {
      issues.push({
        spanId,
        field: "last_confirmed_at",
        severity: "warning",
        message: `Active span has not been re-confirmed in ${Math.floor(ageDays)} days.`
      });
    }
  }

  if (span.removal_flag !== undefined) {
    const rf = span.removal_flag;
    if (!rf || typeof rf !== "object") {
      issues.push({
        spanId,
        field: "removal_flag",
        severity: "error",
        message: "removal_flag must be an object."
      });
    } else {
      if (typeof rf.actor_id !== "string" || sanitizeText(rf.actor_id, 64).length < 2) {
        issues.push({
          spanId,
          field: "removal_flag.actor_id",
          severity: "error",
          message: "removal_flag.actor_id must be at least 2 characters."
        });
      }
      if (!VALID_VERIFIED_TIERS.has(rf.actor_tier)) {
        issues.push({
          spanId,
          field: "removal_flag.actor_tier",
          severity: "error",
          message: "removal_flag.actor_tier must be tier1_aviation or tier2_project."
        });
      }
      if (typeof rf.at !== "string" || Number.isNaN(Date.parse(rf.at))) {
        issues.push({
          spanId,
          field: "removal_flag.at",
          severity: "error",
          message: "removal_flag.at must be a valid ISO-8601 timestamp."
        });
      }
      if (typeof rf.ground_photo_proof !== "boolean") {
        issues.push({
          spanId,
          field: "removal_flag.ground_photo_proof",
          severity: "error",
          message: "removal_flag.ground_photo_proof must be a boolean."
        });
      }
    }
  }

  if (!Array.isArray(span.history) || span.history.length === 0) {
    issues.push({
      spanId,
      field: "history",
      severity: "error",
      message: "Span must contain at least one audit history entry."
    });
  } else {
    let expectedPrevHash = "GENESIS";
    const hasSealedEntries = span.history.some((ev) => ev && typeof ev.event_hash === "string");

    for (let idx = 0; idx < span.history.length; idx++) {
      const ev = span.history[idx];
      if (!ev || typeof ev !== "object") {
        issues.push({
          spanId,
          field: `history[${idx}]`,
          severity: "error",
          message: "History entry must be an object."
        });
        continue;
      }
      if (typeof ev.at !== "string" || Number.isNaN(Date.parse(ev.at))) {
        issues.push({
          spanId,
          field: `history[${idx}].at`,
          severity: "error",
          message: "History entry timestamp must be valid ISO-8601."
        });
      }
      if (typeof ev.actor_id !== "string" || sanitizeText(ev.actor_id, 64).length < 2) {
        issues.push({
          spanId,
          field: `history[${idx}].actor_id`,
          severity: "error",
          message: "History entry actor_id must be at least 2 characters."
        });
      }
      if (!VALID_TIERS.has(ev.actor_tier)) {
        issues.push({
          spanId,
          field: `history[${idx}].actor_tier`,
          severity: "error",
          message: `Invalid history actor_tier '${String(ev.actor_tier)}'.`
        });
      }
      if (!VALID_ACTIONS.has(ev.action)) {
        issues.push({
          spanId,
          field: `history[${idx}].action`,
          severity: "error",
          message: `Invalid history action '${String(ev.action)}'.`
        });
      }
      if (ev.evidence !== undefined) {
        if (!ev.evidence || typeof ev.evidence !== "object") {
          issues.push({
            spanId,
            field: `history[${idx}].evidence`,
            severity: "error",
            message: "History evidence must be an object."
          });
        } else {
          if (!VALID_EVIDENCE_TYPES.has(ev.evidence.type)) {
            issues.push({
              spanId,
              field: `history[${idx}].evidence.type`,
              severity: "error",
              message: `Invalid evidence type '${String(ev.evidence.type)}'.`
            });
          }
          if (
            typeof ev.evidence.captured_at !== "string" ||
            Number.isNaN(Date.parse(ev.evidence.captured_at))
          ) {
            issues.push({
              spanId,
              field: `history[${idx}].evidence.captured_at`,
              severity: "error",
              message: "Evidence captured_at must be a valid ISO-8601 timestamp."
            });
          }
          if (
            ev.evidence.sha256 !== undefined &&
            (typeof ev.evidence.sha256 !== "string" || !SHA256_PATTERN.test(ev.evidence.sha256))
          ) {
            issues.push({
              spanId,
              field: `history[${idx}].evidence.sha256`,
              severity: "error",
              message: "Evidence sha256 must be a 64-character lowercase hex digest."
            });
          }
        }
      }

      if (hasSealedEntries) {
        if (typeof ev.event_hash !== "string" || !SHA256_PATTERN.test(ev.event_hash)) {
          issues.push({
            spanId,
            field: `history[${idx}].event_hash`,
            severity: "error",
            message: "Sealed history chain has missing or malformed event_hash."
          });
        } else if ((ev.prev_hash ?? "GENESIS") !== expectedPrevHash) {
          issues.push({
            spanId,
            field: `history[${idx}].prev_hash`,
            severity: "error",
            message: "Sealed history chain prev_hash linkage is broken."
          });
        } else {
          expectedPrevHash = ev.event_hash;
        }
      }
    }

    const creatorEvent = span.history[0];
    if (
      creatorEvent &&
      creatorEvent.actor_tier === "tier3_public" &&
      creatorEvent.evidence?.type !== "live_photo"
    ) {
      issues.push({
        spanId,
        field: "history[0].evidence",
        severity: "error",
        message: "Public submissions must include live_photo evidence."
      });
    }
  }

  if (span.status === "pending_removal" && !span.removal_flag) {
    issues.push({
      spanId,
      field: "removal_flag",
      severity: "error",
      message: "Spans in pending_removal state must carry a removal_flag record."
    });
  }

  if (span.status === "archived" && Array.isArray(span.history)) {
    // Evaluate the LATEST removal cycle (prevents bypassing two-key checks via
    // an earlier flag -> reinstate -> single-actor flag+confirm cycle).
    let lastConfirmedIdx = -1;
    let lastRejectedIdx = -1;
    for (let i = span.history.length - 1; i >= 0; i--) {
      const act = span.history[i]?.action;
      if (lastConfirmedIdx === -1 && act === "removal_confirmed") lastConfirmedIdx = i;
      if (lastRejectedIdx === -1 && act === "rejected_provisional") lastRejectedIdx = i;
    }

    const rejectedIsLatest = lastRejectedIdx > lastConfirmedIdx;
    if (rejectedIsLatest) {
      const rejEvent = span.history[lastRejectedIdx]!;
      if (rejEvent.actor_tier !== "tier1_aviation") {
        issues.push({
          spanId,
          field: "history",
          severity: "error",
          message: "Only tier1_aviation moderators can archive via rejected_provisional."
        });
      }
    } else {
      let matchingFlagIdx = -1;
      for (let i = lastConfirmedIdx - 1; i >= 0; i--) {
        const act = span.history[i]?.action;
        if (act === "reinstated") break;
        if (act === "flagged_removed") {
          matchingFlagIdx = i;
          break;
        }
      }

      const confirmed = lastConfirmedIdx >= 0 ? span.history[lastConfirmedIdx] : undefined;
      const flagged = matchingFlagIdx >= 0 ? span.history[matchingFlagIdx] : undefined;

      if (!flagged || !confirmed) {
        issues.push({
          spanId,
          field: "history",
          severity: "error",
          message: "Archived active spans require both flagged_removed and removal_confirmed events."
        });
      } else {
        if (
          !VALID_VERIFIED_TIERS.has(flagged.actor_tier) ||
          !VALID_VERIFIED_TIERS.has(confirmed.actor_tier)
        ) {
          issues.push({
            spanId,
            field: "history",
            severity: "error",
            message: "Two-key violation: public tier cannot flag or confirm removal."
          });
        }
        const flagId = sanitizeText(flagged.actor_id, 64).toLowerCase();
        const confId = sanitizeText(confirmed.actor_id, 64).toLowerCase();
        if (flagId === confId) {
          issues.push({
            spanId,
            field: "history",
            severity: "error",
            message: "Two-key violation: the same actor both flagged and confirmed removal."
          });
        }
      }
    }
  }

  return issues;
}

export function validateDataset(
  spans: CableSpan[],
  referenceNow: Date = new Date(),
  duplicateThresholds: DuplicateThresholds = DEFAULT_DUPLICATE_THRESHOLDS
): ValidationReport {
  const issues: ValidationIssue[] = [];
  const seenIds = new Set<string>();

  for (const span of spans) {
    if (span && typeof span.id === "string") {
      if (seenIds.has(span.id)) {
        issues.push({
          spanId: span.id,
          field: "id",
          severity: "error",
          message: `Duplicate span ID: ${span.id}`
        });
      }
      seenIds.add(span.id);
    }
    issues.push(...validateSpan(span, referenceNow));
  }

  // Pairwise spatial duplicate audit across non-archived spans
  for (let i = 0; i < spans.length; i++) {
    const a = spans[i]!;
    if (!a || a.status === "archived" || !a.anchor_a || !a.anchor_b) continue;
    for (let j = i + 1; j < spans.length; j++) {
      const b = spans[j]!;
      if (!b || b.status === "archived" || !b.anchor_a || !b.anchor_b) continue;
      const match = compareSpanPair(b, a, duplicateThresholds);
      if (!match) continue;

      issues.push({
        spanId: b.id,
        field: "anchor_a",
        severity: match.severity === "exact_duplicate" ? "error" : "warning",
        message: `Spatial ${match.severity}: ${match.reason}`
      });
    }
  }

  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}

function validateAnchor(
  spanId: string,
  fieldPrefix: string,
  anchor: AnchorPoint,
  issues: ValidationIssue[]
): void {
  if (
    !Number.isFinite(anchor.lat) ||
    anchor.lat < NEPAL_BOUNDS.latMin ||
    anchor.lat > NEPAL_BOUNDS.latMax
  ) {
    issues.push({
      spanId,
      field: `${fieldPrefix}.lat`,
      severity: "error",
      message: `Latitude ${anchor.lat} is outside Nepal bounds (${NEPAL_BOUNDS.latMin}..${NEPAL_BOUNDS.latMax}).`
    });
  }

  if (
    !Number.isFinite(anchor.lon) ||
    anchor.lon < NEPAL_BOUNDS.lonMin ||
    anchor.lon > NEPAL_BOUNDS.lonMax
  ) {
    issues.push({
      spanId,
      field: `${fieldPrefix}.lon`,
      severity: "error",
      message: `Longitude ${anchor.lon} is outside Nepal bounds (${NEPAL_BOUNDS.lonMin}..${NEPAL_BOUNDS.lonMax}).`
    });
  }

  if (anchor.elev_m !== undefined) {
    if (
      !Number.isFinite(anchor.elev_m) ||
      anchor.elev_m < NEPAL_BOUNDS.elevMinM ||
      anchor.elev_m > NEPAL_BOUNDS.elevMaxM
    ) {
      issues.push({
        spanId,
        field: `${fieldPrefix}.elev_m`,
        severity: "error",
        message: `Elevation ${anchor.elev_m} m is outside Nepal terrain bounds (${NEPAL_BOUNDS.elevMinM}..${NEPAL_BOUNDS.elevMaxM} m).`
      });
    }
  }

  if (
    anchor.elev_source !== undefined &&
    !VALID_ELEV_SOURCES.has(anchor.elev_source)
  ) {
    issues.push({
      spanId,
      field: `${fieldPrefix}.elev_source`,
      severity: "error",
      message: `Invalid elev_source '${String(anchor.elev_source)}'.`
    });
  }
}
