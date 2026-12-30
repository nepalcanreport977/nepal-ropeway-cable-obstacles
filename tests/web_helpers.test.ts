import { describe, expect, it } from "vitest";
import {
  buildStampLine,
  formatLatLonPair,
  formatNptTimestamp,
  isGpsAccuracyAcceptable,
  sanitizeDownloadFilename
} from "../web/stamp-format.js";
import { buildBrowserZipBytes } from "../web/zip-browser.js";

describe("Phase 2a web helpers (photo stamp formatting & browser PKZIP)", () => {
  it("formats coordinates and Nepal Time (UTC+05:45) accurately for photo footer stamps", () => {
    const pair = formatLatLonPair(27.912543, 86.211214);
    expect(pair.latStr).toBe("27.91254°N");
    expect(pair.lonStr).toBe("86.21121°E");

    // 2026-12-29T02:29:00Z + 5h45m = 2026-12-29 08:14 NPT
    const utc = new Date("2026-12-29T02:29:00Z");
    expect(formatNptTimestamp(utc)).toBe("2026-12-29 08:14 NPT");

    const line = buildStampLine({
      lat: 27.912543,
      lon: 86.211214,
      accuracyM: 14.2,
      elevM: 2140.4,
      capturedAt: utc,
      statusTag: "NRCO-PROV"
    });
    expect(line).toBe(
      "LAT 27.91254°N | LON 86.21121°E | ±14 m | ALT 2140 m | 2026-12-29 08:14 NPT | NRCO-PROV"
    );
  });

  it("enforces GPS accuracy cutoff and sanitizes download filenames", () => {
    expect(isGpsAccuracyAcceptable(12, 50)).toBe(true);
    expect(isGpsAccuracyAcceptable(50, 50)).toBe(true);
    expect(isGpsAccuracyAcceptable(51, 50)).toBe(false);
    expect(isGpsAccuracyAcceptable(undefined, 50)).toBe(false);
    expect(sanitizeDownloadFilename("../bad name/file?.zip")).toBe("bad_name_file_.zip");
  });

  it("builds a valid zero-dependency STORE PKZIP archive and blocks zip-slip paths", () => {
    expect(() => buildBrowserZipBytes([{ name: "../evil.txt", content: "x" }])).toThrow();
    expect(() => buildBrowserZipBytes([{ name: "/abs.txt", content: "x" }])).toThrow();
    expect(() => buildBrowserZipBytes([{ name: "layers\\evil.kml", content: "x" }])).toThrow();

    const zip = buildBrowserZipBytes([
      { name: "manifest.json", content: '{"name":"NRCO"}\n' },
      { name: "layers/nepal-cable-obstacles.kml", content: "<kml/>" },
      { name: "navdata/user_waypoints.csv", content: "NRCO-SYN-001,ACT,27.9,86.2,8071\n" }
    ]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    // PK\x03\x04 local file header magic
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    // Check EOCD signature at tail (last 22 bytes)
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(zip.length - 12, true)).toBe(3); // 3 entries
  });
});
