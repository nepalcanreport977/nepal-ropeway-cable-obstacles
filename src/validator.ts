import {
  compareSpanPair,
  DEFAULT_DUPLICATE_THRESHOLDS,
  type DuplicateThresholds
} from "./dedup.js";
import { haversineDistanceM } from "./geo.js";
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
export const MIN_VERTICAL_BUFFER_M = 50;
export const STALE_ACTIVE_DAYS = 180;

const ID_PATTERN = /^NRCO-[A-Z0-9]{2,12}-[0-9]{3,6}$/;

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
    span.buffer_horizontal_m < MIN_HORIZONTAL_BUFFER_M
  ) {
    issues.push({
      spanId,
      field: "buffer_horizontal_m",
      severity: "error",
      message: `Horizontal buffer must be at least ${MIN_HORIZONTAL_BUFFER_M} m to cover gorge GPS multipath.`
    });
  }

  if (
    !Number.isFinite(span.buffer_vertical_m) ||
    span.buffer_vertical_m < MIN_VERTICAL_BUFFER_M
  ) {
    issues.push({
      spanId,
      field: "buffer_vertical_m",
      severity: "error",
      message: `Vertical buffer must be at least ${MIN_VERTICAL_BUFFER_M} m.`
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
  if (Number.isNaN(confirmedMs)) {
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

  if (!Array.isArray(span.history) || span.history.length === 0) {
    issues.push({
      spanId,
      field: "history",
      severity: "error",
      message: "Span must contain at least one audit history entry."
    });
  } else {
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

  if (span.status === "archived") {
    const confirmed = span.history.find((h) => h.action === "removal_confirmed");
    const flagged = span.history.find((h) => h.action === "flagged_removed");
    const rejected = span.history.find((h) => h.action === "rejected_provisional");

    if (!rejected) {
      if (!flagged || !confirmed) {
        issues.push({
          spanId,
          field: "history",
          severity: "error",
          message: "Archived active spans require both flagged_removed and removal_confirmed events."
        });
      } else if (flagged.actor_id === confirmed.actor_id) {
        issues.push({
          spanId,
          field: "history",
          severity: "error",
          message: "Two-key violation: the same actor both flagged and confirmed removal."
        });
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
    if (seenIds.has(span.id)) {
      issues.push({
        spanId: span.id,
        field: "id",
        severity: "error",
        message: `Duplicate span ID: ${span.id}`
      });
    }
    seenIds.add(span.id);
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
}
