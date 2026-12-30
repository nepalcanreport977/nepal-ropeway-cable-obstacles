import {
  buildCorridorPolygon,
  clearanceCeilingMeters,
  haversineDistanceM,
  metersToFeet,
  midpoint
} from "../geo.js";
import { escapeXmlStrict, sanitizeCsvCell } from "../sanitize.js";
import type { CableSpan, SpanStatus } from "../types.js";
import { filterExportableSpans, type ExportOptions } from "./geojson.js";

export interface ForeFlightManifestMeta {
  name: string;
  abbreviation: string;
  version: number;
  organizationName: string;
  effectiveDate?: string;
  expirationDate?: string;
}

/**
 * Generates a KML Custom Map Layer restricted to the KML elements ForeFlight
 * parses (Document, Style, StyleMap[normal], LineStyle, PolyStyle, Placemark,
 * MultiGeometry, LineString, Polygon, LinearRing). KML colors use AABBGGRR.
 */
export function exportForeFlightKml(
  spans: CableSpan[],
  options: ExportOptions = {}
): string {
  const visible = filterExportableSpans(spans, options);

  const placemarks = visible.map((span) => {
    const styleId = styleIdForStatus(span.status);
    const lengthM = Math.round(haversineDistanceM(span.anchor_a, span.anchor_b));
    const ceilingM = clearanceCeilingMeters(span);
    const ceilingText =
      ceilingM !== undefined
        ? `${metersToFeet(ceilingM)} ft MSL (${ceilingM} m)`
        : "Elevation unknown";

    const polygonCoords = buildCorridorPolygon(
      span.anchor_a,
      span.anchor_b,
      span.buffer_horizontal_m
    )
      .map(([lon, lat]) => `${lon},${lat},0`)
      .join(" ");

    const lineCoords = `${span.anchor_a.lon},${span.anchor_a.lat},0 ${span.anchor_b.lon},${span.anchor_b.lat},0`;

    const desc = [
      `Status: ${span.status.toUpperCase()}`,
      `Category: ${span.category}`,
      `District: ${span.district}`,
      `Span: ${lengthM} m`,
      `Clearance ceiling: ${ceilingText}`,
      `Buffer: +/-${span.buffer_horizontal_m} m H, +${span.buffer_vertical_m} m V`,
      `Last confirmed: ${span.last_confirmed_at}`,
      span.synthetic ? "SYNTHETIC TEST DATA - NOT FOR FLIGHT" : ""
    ]
      .filter(Boolean)
      .join(" | ");

    return `    <Placemark>
      <name>${escapeXmlStrict(span.id)} ${escapeXmlStrict(span.name)}</name>
      <description>${escapeXmlStrict(desc)}</description>
      <styleUrl>#${styleId}</styleUrl>
      <MultiGeometry>
        <LineString>
          <tessellate>1</tessellate>
          <coordinates>${lineCoords}</coordinates>
        </LineString>
        <Polygon>
          <outerBoundaryIs>
            <LinearRing>
              <coordinates>${polygonCoords}</coordinates>
            </LinearRing>
          </outerBoundaryIs>
        </Polygon>
      </MultiGeometry>
    </Placemark>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Nepal Ropeway and Cable Obstacles</name>
    <description>Supplemental overhead cable obstacle layer. Not a certified navigation database.</description>
    <Style id="wire_active_normal">
      <LineStyle><color>ff1c1ce6</color><width>3</width></LineStyle>
      <PolyStyle><color>401c1ce6</color></PolyStyle>
    </Style>
    <StyleMap id="wire_active">
      <Pair><key>normal</key><styleUrl>#wire_active_normal</styleUrl></Pair>
    </StyleMap>
    <Style id="wire_pending_normal">
      <LineStyle><color>ff0098ff</color><width>2.5</width></LineStyle>
      <PolyStyle><color>330098ff</color></PolyStyle>
    </Style>
    <StyleMap id="wire_pending">
      <Pair><key>normal</key><styleUrl>#wire_pending_normal</styleUrl></Pair>
    </StyleMap>
    <Style id="wire_provisional_normal">
      <LineStyle><color>ffea3393</color><width>2.5</width></LineStyle>
      <PolyStyle><color>38ea3393</color></PolyStyle>
    </Style>
    <StyleMap id="wire_provisional">
      <Pair><key>normal</key><styleUrl>#wire_provisional_normal</styleUrl></Pair>
    </StyleMap>
${placemarks.join("\n")}
  </Document>
</kml>
`;
}

export function exportForeFlightWaypointsCsv(
  spans: CableSpan[],
  options: ExportOptions = {}
): string {
  const visible = filterExportableSpans(spans, options);

  const lines = visible.map((span) => {
    const mid = midpoint(span.anchor_a, span.anchor_b);
    const wpName = toForeFlightWaypointName(span.id);
    const statusTag = statusShortCode(span.status);
    const ceilingM = clearanceCeilingMeters(span);
    const elevFt = ceilingM !== undefined ? String(metersToFeet(ceilingM)) : "";
    const description = sanitizeCsvCell(
      `${statusTag} ${span.category} ${span.name} (${span.district})`
    );

    return `${wpName},${description},${mid.lat},${mid.lon},${elevFt}`;
  });

  return lines.length > 0 ? lines.join("\n") + "\n" : "";
}

export function buildForeFlightManifest(meta: ForeFlightManifestMeta): string {
  const payload: Record<string, unknown> = {
    name: meta.name,
    abbreviation: meta.abbreviation,
    version: meta.version,
    organizationName: meta.organizationName
  };
  if (meta.effectiveDate) payload.effectiveDate = meta.effectiveDate;
  if (meta.expirationDate) payload.expirationDate = meta.expirationDate;
  return JSON.stringify(payload, null, 2) + "\n";
}

export function toForeFlightWaypointName(id: string): string {
  const cleaned = id.toUpperCase().replace(/[^A-Z0-9_-]/g, "_");
  if (cleaned.length >= 3 && /[A-Z]/.test(cleaned)) {
    return cleaned;
  }
  return `NRCO_${cleaned}`.slice(0, 24);
}

function styleIdForStatus(status: SpanStatus): string {
  if (status === "pending_removal") return "wire_pending";
  if (status === "provisional") return "wire_provisional";
  return "wire_active";
}

function statusShortCode(status: SpanStatus): string {
  if (status === "pending_removal") return "PEND-REM";
  if (status === "provisional") return "PROV";
  return "ACTIVE";
}
