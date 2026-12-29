import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  buildForeFlightManifest,
  exportForeFlightKml,
  exportForeFlightWaypointsCsv
} from "./exporters/foreflight.js";
import { exportGeoJson } from "./exporters/geojson.js";
import { exportSkyDemonGpx } from "./exporters/skydemon.js";
import { buildZipBuffer } from "./pack-foreflight.js";
import { assertSafeFilePath, MAX_JSON_BYTES, safeJsonParse } from "./sanitize.js";
import type { CableSpan } from "./types.js";
import { validateDataset } from "./validator.js";

interface CliArgs {
  input: string;
  out: string;
  validateOnly: boolean;
  includeSynthetic: boolean;
  packForeFlight: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  let input = "";
  let out = "dist/exports";
  let validateOnly = false;
  let includeSynthetic = false;
  let packForeFlight = false;

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--input" && argv[i + 1]) {
      input = argv[++i]!;
    } else if (token === "--out" && argv[i + 1]) {
      out = argv[++i]!;
    } else if (token === "--validate-only") {
      validateOnly = true;
    } else if (token === "--include-synthetic") {
      includeSynthetic = true;
    } else if (token === "--pack-foreflight") {
      packForeFlight = true;
    }
  }

  if (!input) {
    console.error(
      "Usage: tsx src/cli.ts --input <spans.json> [--out <dir>] [--validate-only] [--include-synthetic] [--pack-foreflight]"
    );
    process.exit(1);
  }

  assertSafeFilePath(input);
  assertSafeFilePath(out);

  return { input, out, validateOnly, includeSynthetic, packForeFlight };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const inputPath = resolve(args.input);
  const stats = statSync(inputPath);
  if (stats.size > MAX_JSON_BYTES) {
    console.error(`Input file exceeds maximum allowed size (${MAX_JSON_BYTES} bytes).`);
    process.exit(1);
  }

  const raw = readFileSync(inputPath, "utf8");
  const spans = safeJsonParse<CableSpan[]>(raw);

  if (!Array.isArray(spans)) {
    console.error("Input JSON must be an array of span objects.");
    process.exit(1);
  }

  const report = validateDataset(spans);
  for (const w of report.warnings) {
    console.warn(`[WARN] ${w.spanId} (${w.field}): ${w.message}`);
  }
  for (const e of report.errors) {
    console.error(`[ERROR] ${e.spanId} (${e.field}): ${e.message}`);
  }

  if (!report.valid) {
    console.error(`Validation failed with ${report.errors.length} error(s).`);
    process.exit(1);
  }

  console.log(
    `Validated ${spans.length} span(s) (${report.warnings.length} warning(s)).`
  );

  if (args.validateOnly) return;

  const outDir = resolve(args.out);
  const packLayersDir = join(outDir, "content-pack", "layers");
  const packNavdataDir = join(outDir, "content-pack", "navdata");

  mkdirSync(packLayersDir, { recursive: true });
  mkdirSync(packNavdataDir, { recursive: true });

  const exportOpts = { includeSynthetic: args.includeSynthetic };
  const geojson = exportGeoJson(spans, exportOpts);
  const kml = exportForeFlightKml(spans, exportOpts);
  const csv = exportForeFlightWaypointsCsv(spans, exportOpts);
  const gpx = exportSkyDemonGpx(spans, exportOpts);
  const manifest = buildForeFlightManifest({
    name: args.includeSynthetic
      ? "Nepal Ropeway & Cable Obstacles (SYNTHETIC SAMPLE)"
      : "Nepal Ropeway & Cable Obstacles",
    abbreviation: "NRCO.NP",
    version: 1,
    organizationName: "Nepal Can Report (nepalcanreport.com)",
    effectiveDate: new Date().toISOString().slice(0, 10).replace(/-/g, "") + "T00:00:00"
  });

  writeFileSync(
    join(outDir, "nepal-cable-obstacles.geojson"),
    JSON.stringify(geojson, null, 2) + "\n"
  );
  writeFileSync(join(outDir, "skydemon-cable-obstacles.gpx"), gpx);
  writeFileSync(join(packLayersDir, "nepal-cable-obstacles.kml"), kml);
  writeFileSync(join(packNavdataDir, "user_waypoints.csv"), csv);
  writeFileSync(join(outDir, "content-pack", "manifest.json"), manifest);

  if (args.packForeFlight) {
    const zipBuf = buildZipBuffer([
      { name: "manifest.json", content: manifest },
      { name: "layers/nepal-cable-obstacles.kml", content: kml },
      { name: "navdata/user_waypoints.csv", content: csv }
    ]);
    const zipPath = join(outDir, "nrco-foreflight-pack.zip");
    writeFileSync(zipPath, zipBuf);
    console.log(`Packaged clean ForeFlight Content Pack: ${zipPath}`);
  }

  console.log(`Wrote EFB exports to ${outDir}`);
}

main();
