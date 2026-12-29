import {
  buildCorridorPolygon,
  clearanceCeilingMeters,
  haversineDistanceM,
  metersToFeet
} from "../geo.js";
import type { CableSpan } from "../types.js";

export interface ExportOptions {
  includeSynthetic?: boolean;
  includeProvisional?: boolean;
}

export function filterExportableSpans(
  spans: CableSpan[],
  options: ExportOptions = {}
): CableSpan[] {
  const includeSynthetic = options.includeSynthetic ?? false;
  const includeProvisional = options.includeProvisional ?? true;

  return spans.filter((span) => {
    if (span.status === "archived") return false;
    if (span.synthetic && !includeSynthetic) return false;
    if (span.status === "provisional" && !includeProvisional) return false;
    return true;
  });
}

export function exportGeoJson(
  spans: CableSpan[],
  options: ExportOptions = {}
): Record<string, unknown> {
  const visible = filterExportableSpans(spans, options);
  const features: Array<Record<string, unknown>> = [];

  for (const span of visible) {
    const lengthM = Math.round(haversineDistanceM(span.anchor_a, span.anchor_b));
    const ceilingM = clearanceCeilingMeters(span);
    const baseProps = {
      id: span.id,
      name: span.name,
      district: span.district,
      category: span.category,
      status: span.status,
      synthetic: Boolean(span.synthetic),
      length_m: lengthM,
      buffer_horizontal_m: span.buffer_horizontal_m,
      buffer_vertical_m: span.buffer_vertical_m,
      clearance_ceiling_m: ceilingM ?? null,
      clearance_ceiling_ft: ceilingM !== undefined ? metersToFeet(ceilingM) : null,
      last_confirmed_at: span.last_confirmed_at
    };

    features.push({
      type: "Feature",
      id: `${span.id}-corridor`,
      properties: { ...baseProps, feature_kind: "buffer_corridor" },
      geometry: {
        type: "Polygon",
        coordinates: [
          buildCorridorPolygon(span.anchor_a, span.anchor_b, span.buffer_horizontal_m)
        ]
      }
    });

    features.push({
      type: "Feature",
      id: `${span.id}-wire`,
      properties: { ...baseProps, feature_kind: "wire_centerline" },
      geometry: {
        type: "LineString",
        coordinates: [
          [span.anchor_a.lon, span.anchor_a.lat],
          [span.anchor_b.lon, span.anchor_b.lat]
        ]
      }
    });
  }

  return {
    type: "FeatureCollection",
    features
  };
}
