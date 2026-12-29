import {
  clearanceCeilingMeters,
  haversineDistanceM,
  metersToFeet,
  midpoint
} from "../geo.js";
import { escapeXmlStrict } from "../sanitize.js";
import type { CableSpan } from "../types.js";
import { filterExportableSpans, type ExportOptions } from "./geojson.js";

export function exportSkyDemonGpx(
  spans: CableSpan[],
  options: ExportOptions = {},
  generatedAtIso: string = new Date().toISOString()
): string {
  const visible = filterExportableSpans(spans, options);

  const waypoints = visible.map((span) => {
    const mid = midpoint(span.anchor_a, span.anchor_b);
    const ceilingM = clearanceCeilingMeters(span);
    const altTag = ceilingM !== undefined ? `${metersToFeet(ceilingM)}FT` : "NOALT";
    const statusTag =
      span.status === "pending_removal"
        ? "PEND"
        : span.status === "provisional"
          ? "PROV"
          : "ACT";
    const lengthM = Math.round(haversineDistanceM(span.anchor_a, span.anchor_b));

    const compactName = `${span.id} ${altTag} ${statusTag}`;
    const eleElement =
      ceilingM !== undefined ? `\n    <ele>${ceilingM}</ele>` : "";

    return `  <wpt lat="${mid.lat}" lon="${mid.lon}">${eleElement}
    <name>${escapeXmlStrict(compactName)}</name>
    <desc>${escapeXmlStrict(`${span.name} (${span.district}) - ${lengthM}m ${span.category}`)}</desc>
    <sym>Danger Area</sym>
  </wpt>`;
  });

  const tracks = visible.map((span) => {
    const eleA =
      span.anchor_a.elev_m !== undefined
        ? `<ele>${Math.round(span.anchor_a.elev_m)}</ele>`
        : "";
    const eleB =
      span.anchor_b.elev_m !== undefined
        ? `<ele>${Math.round(span.anchor_b.elev_m)}</ele>`
        : "";

    return `  <trk>
    <name>${escapeXmlStrict(span.id)} ${escapeXmlStrict(span.name)}</name>
    <trkseg>
      <trkpt lat="${span.anchor_a.lat}" lon="${span.anchor_a.lon}">${eleA}</trkpt>
      <trkpt lat="${span.anchor_b.lat}" lon="${span.anchor_b.lon}">${eleB}</trkpt>
    </trkseg>
  </trk>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="nepal-ropeway-cable-obstacles" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>Nepal Ropeway and Cable Obstacles</name>
    <desc>Supplemental overhead cable obstacles. Not a certified navigation database.</desc>
    <time>${escapeXmlStrict(generatedAtIso)}</time>
  </metadata>
${waypoints.join("\n")}
${tracks.join("\n")}
</gpx>
`;
}
