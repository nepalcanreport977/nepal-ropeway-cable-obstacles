import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  exportForeFlightKml,
  exportForeFlightWaypointsCsv
} from "../src/exporters/foreflight.js";
import { exportGeoJson } from "../src/exporters/geojson.js";
import { exportSkyDemonGpx } from "../src/exporters/skydemon.js";
import type { CableSpan } from "../src/types.js";

const samplePath = resolve("data/examples/sample-spans.json");
const sampleSpans = JSON.parse(readFileSync(samplePath, "utf8")) as CableSpan[];

describe("cockpit exporters", () => {
  it("excludes synthetic spans by default", () => {
    const geo = exportGeoJson(sampleSpans) as { features: unknown[] };
    expect(geo.features).toHaveLength(0);
    expect(exportForeFlightWaypointsCsv(sampleSpans)).toBe("");
  });

  it("outputs closed RFC 7946 counter-clockwise corridor polygons", () => {
    const geo = exportGeoJson(sampleSpans, { includeSynthetic: true }) as {
      features: Array<{
        properties: { feature_kind: string };
        geometry: { coordinates: Array<Array<[number, number]>> };
      }>;
    };

    const corridors = geo.features.filter(
      (f) => f.properties.feature_kind === "buffer_corridor"
    );
    expect(corridors).toHaveLength(3);

    for (const corridor of corridors) {
      const ring = corridor.geometry.coordinates[0]!;
      expect(ring).toHaveLength(11);
      expect(ring[0]).toEqual(ring[ring.length - 1]);

      let twiceArea = 0;
      for (let i = 0; i < ring.length - 1; i++) {
        const [x1, y1] = ring[i]!;
        const [x2, y2] = ring[i + 1]!;
        twiceArea += x1 * y2 - x2 * y1;
      }
      expect(twiceArea).toBeGreaterThan(0);
    }
  });

  it("generates ForeFlight user_waypoints.csv with ALL-CAPS names and integer feet elevations", () => {
    const csv = exportForeFlightWaypointsCsv(sampleSpans, { includeSynthetic: true });
    const rows = csv.trim().split("\n");
    expect(rows).toHaveLength(3);

    const firstCols = rows[0]!.split(",");
    expect(firstCols).toHaveLength(5);
    expect(firstCols[0]).toBe("NRCO-SYN-001");
    expect(firstCols[4]).toBe("8071");
  });

  it("generates valid ForeFlight KML with distinct active, pending, and provisional styles", () => {
    const kml = exportForeFlightKml(sampleSpans, { includeSynthetic: true });
    expect(kml).toContain("<styleUrl>#wire_active</styleUrl>");
    expect(kml).toContain("<styleUrl>#wire_pending</styleUrl>");
    expect(kml).toContain("<styleUrl>#wire_provisional</styleUrl>");
    expect(kml).toContain("SYNTHETIC TEST DATA - NOT FOR FLIGHT");
  });

  it("generates SkyDemon GPX packing altitude and status into compact waypoint names", () => {
    const gpx = exportSkyDemonGpx(sampleSpans, { includeSynthetic: true }, "2026-12-29T00:00:00Z");
    expect(gpx).toContain("<name>NRCO-SYN-001 8071FT ACT</name>");
    expect(gpx).toContain("<name>NRCO-SYN-002 5446FT PEND</name>");
    expect(gpx).toContain("<trkseg>");
  });
});