# nepal-ropeway-cable-obstacles

Open-source engineering analysis, hardened data schema, credential/deduplication safeguards, and cockpit EFB export pipeline for suspended material ropeways, *tuin* river crossings, temporary construction haul lines, and aerial cable obstacles in Nepal.

## Scope and motivation

Low-level VFR helicopter routes in Nepal follow narrow Himalayan river gorges that are increasingly crossed by hydropower construction ropeways and rural freight cables. Unlike municipal utility lines on roadside poles, these spans cross hundreds of meters of open valley airspace and often remain suspended after construction ends.

Following the 27 December 2026 Dolakha helicopter collision and the 29 December 2026 CAAN directive calling for nationwide cable mapping, this repository provides a Phase 1 reference standard:

1. **Audited engineering comparison (`docs/MITIGATION_ANALYSIS.md`):** Evaluates six mitigation strategies—secondary overhead marker cables (steel vs. UHMWPE with spheres vs. spinners), electronic GPS/EFB obstacle databases, active ground RF beacons, tower strobes, airborne wire sensors, and mechanical wire cutters (WSPS)—backed by executable calculations in `src/physics.ts`.
2. **Hardened obstacle registry core (`spec/`, `src/`):** Strict JSON Schema, Nepal boundary and geometry validator, direction-agnostic spatial deduplication for GPS jitter, digital ID OCR pre-screening + Ed25519 signed actor attestations, fail-safe two-key removal lock, and zero-dependency exporters for ForeFlight (including `.zip` Content Pack bundling), SkyDemon/Garmin GPX, and GeoJSON.

This repository is intended as an open technical blueprint that CAAN, DoED, AOAN, or operator safety committees can audit, fork, and deploy without starting from scratch.

## Repository layout

```text
docs/
  MITIGATION_ANALYSIS.md   Encyclopedic engineering evaluation of all six alternatives
  figures/                 Deterministic SVG figures generated directly from src/physics.ts
spec/
  span.schema.json         JSON Schema (draft 2020-12) for cable obstacle records
  LIFECYCLE.md             Trust tiers, photo verification, and two-key removal lock
src/
  types.ts                 Core domain and attestation interfaces
  sanitize.ts              Safe JSON parser, BiDi/control-char stripping, CSV formula guard
  geo.ts                   WGS84 distance, bearing, 10-vertex CCW corridor polygon, conversions
  dedup.ts                 Direction-agnostic spatial deduplication with GPS jitter thresholds
  credentials.ts           Digital ID OCR pre-screening (English + Nepali, anti-handwriting)
  attestation.ts           Node Ed25519 actor attestation signing and SHA-256 history hash chain
  helicopters.ts           Verified catalog of 10 popular helicopter models operated in Nepal
  physics.ts               Audited catenary, Reynolds/Strouhal aeroelastics, blade-friction rotor power & 2-wire collision models
  figures.ts               Zero-dependency SVG plot/schematic generators backed by src/physics.ts
  generate-figures.ts      CLI runner exporting docs/figures/*.svg
  validator.ts             Nepal bounds, span sanity, spatial duplicate, and history checks
  lifecycle.ts             Attestation-enforced tier permissions and two-key removal lock
  pack-foreflight.ts       Zero-dependency DEFLATE PKZIP bundler for ForeFlight Content Packs
  exporters/
    foreflight.ts          ForeFlight-safe KML layer, user_waypoints.csv (ft), manifest.json
    skydemon.ts            GPX 1.1 waypoints (altitude in <name>) and span tracks
    geojson.ts             RFC 7946 GeoJSON centerlines + CCW buffer polygons
  cli.ts                   Dataset validation, EFB export, and Content Pack packaging CLI
  audit-cli.ts             Prints the full calculation audit table for docs/MITIGATION_ANALYSIS.md
web/                     Phase 2a static MapLibre GL v6 app (field intake, stamping, EFB export)
  index.html, styles.css, main.ts
  stamp-format.ts        Nepal Time (UTC+05:45) + LAT/LON footer stamp formatter
  camera-stamp.ts        HTML5 canvas pixel stamper, EXIF strip, Web Crypto SHA-256
  db.ts                  Offline-first IndexedDB storage queue (with memory fallback)
  zip-browser.ts         Zero-dependency browser PKZIP builder (ForeFlight Content Pack)
  layout-mode.ts         3-tier Phone / Tablet / Laptop layout resolver
  draft-state.ts         Dual-bank capture_method resolver & localStorage draft persistence
  sandbox.ts             Phase 2b Engineering Audit Sandbox controller (live physics + SVGs)
  sandbox-helpers.ts     Plain-English comparison descriptors, wind/fog & flight-pass models
  helicopter-art.ts      Distinct Canvas & SVG illustrations for all 10 Nepal helicopter models
  gorge-animator.ts      60fps HTML5 Canvas unified 3D multi-view animation (Scenic, Side Y-Z, Top X-Y, Front X-Z, 2-Up, Quad 2x2)
data/examples/
  sample-spans.json        Synthetic test records (excluded from exports by default)
tests/                     Vitest suite (physics, validation, lifecycle, exports, security, dedup)
SECURITY.md                Threat model, OCR/Ed25519 architecture, and production requirements
DISCLAIMER.md              Legal and operational safety boundary
CONTRIBUTING.md            Guidelines for engineering and aviation review
```

## Quickstart

Requires Node.js 22+ (Node 24 or 26 LTS recommended).

```bash
npm install
npm run typecheck
npm test
npm run audit:calcs
npm run generate:figures
npm run validate:sample
npm run pack:foreflight
```

`npm run pack:foreflight` validates the sample dataset and writes exports to `dist/sample-exports/`:
- `nepal-cable-obstacles.geojson` (QGIS / MapLibre)
- `skydemon-cable-obstacles.gpx` (SkyDemon / Garmin GPX 1.1)
- `content-pack/layers/nepal-cable-obstacles.kml` (ForeFlight Custom Map Layer)
- `content-pack/navdata/user_waypoints.csv` (ForeFlight bulk waypoints, elevation in integer feet)
- `content-pack/manifest.json` (ForeFlight Content Pack metadata with compact timestamp)
- `nrco-foreflight-pack.zip` (clean, ready-to-import ForeFlight Content Pack containing only `manifest.json`, `layers/`, and `navdata/`)

Records marked `"synthetic": true` are excluded from exports unless `--include-synthetic` is passed explicitly.

## Phase 2 — Interactive Web App & Engineering Audit Sandbox (GitHub Pages)

Phase 2a adds a static, zero-backend browser application under `web/` built with Vite 8 and MapLibre GL JS v6 (importing `src/` directly with zero runtime dependencies added to the core library):

- **Live URL (after enabling GitHub Pages → Actions):** `https://nepalcanreport977.github.io/nepal-ropeway-cable-obstacles/`
- **3-Mode Responsive Layout (`Auto` · `Phone` · `Tablet` · `Laptop`):** Auto-adapts to phones (`≤639 px`, `Full Map` / `Split View` / `Form & List` switcher, 44 px touch targets, 16 px iOS-safe inputs, auto-fullscreen map while tapping Anchor A/B), tablets/iPads (`640–899 px` portrait 2-column card grid; `900–1099 px` balanced 52/48 landscape split), and laptops (`≥1100 px` wide map + docked sidebar).
- **Tab 1 — Obstacle Map & Field Intake:** Satellite/OSM switcher, national-zoom midpoint markers + 300 m × 150 m corridors, symmetric Anchor A & Anchor B **Live GPS + Tap Map** controls (auto-tagging `dual_gps` vs. `one_bank_gps_sat_tap` with `localStorage` draft auto-save while crossing valleys), live in-app camera capture with bottom pixel-stamped coordinates (Nepal Time `UTC+05:45`, device EXIF stripped, SHA-256 hashed), offline `IndexedDB` queue, spatial duplicate blocking/warnings, inline two-key removal simulator, and zero-server EFB exports (ForeFlight `.zip` Content Pack, KML, CSV, SkyDemon GPX, GeoJSON, and JSON import/export).
- **Tab 2 — Interactive Engineering Audit Sandbox (Phase 2b):** Live sliders (span length, altitude, wind gust, tower mast extension, helicopter groundspeed, fog visibility, EFB alert radius & buffers, steel haul-rope diameter, winter solar beacon PSH/autonomy), scenario presets + Dolakha baseline reset, live 4-configuration marker cable audit table, and all four live interactive SVG figures computed directly from `src/physics.ts` and `src/figures.ts` with one-click SVG downloads.

Run the web app locally:

```bash
npm install
npm run typecheck:web
npm run dev
npm run build:web
```

## Safety notice

This repository contains **software, engineering calculations, and synthetic test fixtures only**. It is not a certified aeronautical navigation database. See `DISCLAIMER.md` and `SECURITY.md`.

## Contact and stewardship

Published and maintained by [Nepal Can Report](https://www.nepalcanreport.com) (an independent citizen initiative, not affiliated with the Government of Nepal or CAAN). Use GitHub Issues for technical reviews, bug reports, or EFB format feedback, or email `nepalcanreport@gmail.com` for coordination and press inquiries.

## License

MIT — Copyright (c) 2026 Nepal Can Report. See `LICENSE`.
