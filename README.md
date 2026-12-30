# nepal-ropeway-cable-obstacles

Open-source engineering analysis, obstacle data schema, credential and deduplication safeguards, cockpit EFB export pipeline, and interactive 3D flight-safety simulator for suspended material ropeways, *tuin* river crossings, temporary hydropower haul lines, and aerial cable obstacles in Nepal.

* **Live Web App (GitHub Pages):** `https://nepalcanreport977.github.io/nepal-ropeway-cable-obstacles/`
* **Maintained by:** [Nepal Can Report](https://www.nepalcanreport.com), an independent Nepali civic technology and public-safety initiative.

> **Safety Notice:** This repository contains open-source software, engineering calculations, and synthetic demonstration fixtures only. It is not a certified aeronautical navigation database and must not be used for primary flight navigation. See [`DISCLAIMER.md`](DISCLAIMER.md) and [`SECURITY.md`](SECURITY.md).

---

## Scope and motivation

Low-level VFR helicopter corridors in Nepal follow narrow Himalayan river gorges frequently crossed by hydropower construction ropeways, rural *tuin* lines, and freight cables. Many stretch hundreds of meters across sloped valley walls without visual markers or published obstacle records.

Following the fatal 27 December 2026 Dolakha helicopter cable strike (Simrik Air H125 `9N-AKD` near Lamabagar/Kavrebhir) and the 28-29 December 2026 Civil Aviation Authority of Nepal (CAAN) directive outlining a three-category national action plan (removing unused or unauthorized cables, mapping operational wires for AIP/NOTAM publication, and requiring prior approval for new spans), this repository provides an open, zero-server technical reference that CAAN, DoED, AOAN, helicopter operators, engineers, and journalists can audit, fork, and adapt:

1. **Engineering evaluation (`docs/MITIGATION_ANALYSIS.md`, `src/physics.ts`):** Evaluates six mitigation strategies (secondary overhead marker cables comparing steel vs. UHMWPE with spheres vs. spinners, GPS/EFB 3D obstacle databases, active ground RF beacons, tower strobes, airborne wire sensors, and mechanical wire cutters) backed by executable, unit-tested physics models.
2. **Obstacle registry core (`spec/`, `src/`):** JSON Schema (draft 2020-12), Nepal terrain and geometry validator, direction-agnostic spatial deduplication for GPS jitter, digital ID OCR pre-screening (English and Devanagari), Ed25519 signed actor attestations, a Two-Key removal lock, and zero-dependency cockpit exporters for ForeFlight (`.zip` Content Pack, KML, CSV), SkyDemon/Garmin GPX, and GeoJSON.
3. **Offline-first web app & 3D flight audit sandbox (`web/`):** Runs entirely client-side in modern phone, tablet, and laptop browsers with no backend server required.

---

## Current capabilities (`v0.7.0`)

### Obstacle Map & Field Intake
* **Dual-Bank GPS + Satellite Tap Intake:** Symmetric Anchor A (Bank 1) and Anchor B (Bank 2) controls supporting `dual_gps` (live GNSS on both banks) or `one_bank_gps_sat_tap` (avoiding magnetometer compass bearings near steel winches), with `localStorage` draft auto-save while crossing valleys.
* **Inclined-Span Geometry ($\Delta E = \text{Elev}_B - \text{Elev}_A$):** Computes horizontal span length, true 3D chord length, slope angle ($\alpha^\circ$), and conservative clearance ceiling ($\max(\text{Elev}_A, \text{Elev}_B) + \text{buffer}_V$).
* **Pixel-Stamped Evidence Photos (WebP + Safari JPEG fallback):** Re-encodes photos on an HTML5 canvas to WebP (with verified JPEG fallback on Safari/iOS), stamps Nepal Time (`UTC+05:45`) and coordinates beneath the image pixels, strips device EXIF metadata, and computes a Web Crypto SHA-256 digest.
* **Offline-First Storage & Resilient UX:** Batched `IndexedDB` startup snapshot, memoized GeoJSON corridor caching, 150 ms debounced registry search, optimistic UI updates with rollback on storage error, topographic skeleton loader, and a `CLOSED -> OPEN -> HALF_OPEN` tile circuit breaker with one-tap basemap failover (Esri Satellite / OpenStreetMap).
* **Inline Two-Key Simulator & Browser EFB Exports:** Test Tier 1/2/3 verification and independent Two-Key removal directly in the registry inspector, send any mapped cable straight into the flight simulator, or export ForeFlight `.zip` Content Packs, KML, CSV, SkyDemon GPX, and GeoJSON locally.

### Flight Audit Sandbox
* **Map-to-Simulator Bridge:** Load any bundled, newly reported, or imported obstacle directly into the physics engine with its horizontal span, mid-span altitude, anchor slope ($\Delta E$), buffers, and category-matched steel rope diameter.
* **10 Helicopter Models Operated in Nepal (`src/helicopters.ts`, `web/helicopter-art.ts`):** Airbus H125 (AS350 B3e), AS350 B2, Bell 407GXi, Bell 505, Airbus H130 (Fenestron), Robinson R66, Bell 206B-3, Mil Mi-171E, Bell 412EP, and Leonardo AW139, each with OEM datasheet parameters, side-profile SVG preview, and distinct Side, Top-Down, and Front-View canvas geometry.
* **Rotor Aerodynamics & Inclined 2-Wire Collision Physics (`src/physics.ts`):**
  * Non-ISA temperature (`-15 °C` to `+20 °C`), density altitude, Sutherland viscosity, blade-element skin-friction drag ($C_{d0}(Re_b, C_T/\sigma_r)$), Glauert induced power, fuselage parasite drag, tail-rotor losses, crosswind crabbing, and mountain downdraft sink.
  * Inclined parabolic elastic catenary ($\cos^3\alpha$), asymmetric upper/lower anchor peak tensions ($T_{\text{high}}, T_{\text{low}}$), Reynolds drag $C_D(Re)$, Karman Strouhal vortex shedding ($f_s$), Scruton damping, and coupled 2-DOF oscillation for both the main steel haul rope and optional upper marker cable.
  * Swept-volume 2-wire collision and post-strike ballistic fall detection modeling single-wire strikes, probable double collisions (clearing the lower haul rope while climbing, striking the upper marker wire, and dropping into the steel haul rope below), simultaneous dual-wire snags, wire-sag inversions, and downdraft sink.
* **3D Orthographic Multi-View Canvas (`web/gorge-animator.ts`):** Switch live between Scenic, Side (`Y-Z`), Top (`X-Y`), Front (`X-Z`), 2-Up (tablet/laptop), and Quad 2x2 (laptop) projections, toggle unmarked vs. overhead marker wires, inspect plain-language or engineering comparison tables, and download four live SVG figures.

---

## Roadmap

| Track | Scope | Alignment with CAAN's 3-Category Plan |
| :--- | :--- | :--- |
| **1. Auto-DEM Elevation Lookup** | Client-side elevation lookup (Copernicus 30 m / SRTM) to auto-fill Anchor A/B elevation and slope $\Delta E$ on satellite map taps. | Reduces missing vertical profiles during rapid field mapping. |
| **2. GitHub-Native Community Intake** | Zero-server submission flow pre-filling schema-validated Issue/PR payloads checked automatically by CI (`validate.yml`). | Provides a public, auditable trail for community and project reports. |
| **3. Bilingual Nepali / English (`नेपाली / EN`) UI** | Full Devanagari field-intake interface for ward offices, hydropower technicians, and rural residents near *tuin* crossings. | Supports nationwide grassroots reporting beyond aviation circles. |
| **4. Institutional Ed25519 Attestation & AIP/NOTAM Feed** | Connect `src/attestation.ts` signing and Two-Key lifecycle to CAAN / AOAN / DoED verification desks with server-side rate limiting. | Separates removals, mapped AIP/NOTAM wires, and pre-approved new spans. |

---

## Repository layout

```text
docs/
  MITIGATION_ANALYSIS.md   Engineering evaluation of six cable-strike mitigation options
  figures/                 Deterministic SVG figures generated from src/physics.ts
spec/
  span.schema.json         JSON Schema (draft 2020-12) for cable obstacle records
  LIFECYCLE.md             Trust tiers, photo verification, and two-key removal lock
src/
  types.ts                 Core domain and attestation interfaces
  sanitize.ts              Safe JSON parser, BiDi/control-char stripping, CSV formula guard
  geo.ts                   WGS84 distance, bearing, inclined slope/3D chord, 10-vertex corridor
  dedup.ts                 Direction-agnostic spatial deduplication with GPS jitter thresholds
  credentials.ts           Digital ID OCR pre-screening (English + Nepali)
  attestation.ts           Node Ed25519 actor attestation signing and SHA-256 history hash chain
  helicopters.ts           OEM catalog and rotor geometry for 10 Nepal helicopter models
  physics.ts               Inclined elastic catenary, Reynolds/Strouhal aeroelastics, rotor power, and 2-wire collision models
  figures.ts               Zero-dependency parameterized SVG generators backed by src/physics.ts
  generate-figures.ts      CLI runner exporting docs/figures/*.svg
  validator.ts             Nepal bounds, span sanity, spatial duplicate, and history checks
  lifecycle.ts             Attestation-enforced tier permissions and two-key removal lock
  pack-foreflight.ts       Zero-dependency DEFLATE PKZIP bundler for ForeFlight Content Packs
  exporters/               ForeFlight KML/CSV/manifest, SkyDemon GPX 1.1, RFC 7946 GeoJSON
  cli.ts, audit-cli.ts     Validation, EFB export, Content Pack packaging, and audit table CLIs
web/                       Static MapLibre GL v6 + HTML5 Canvas web app (zero backend)
  index.html, styles.css, main.ts, motion.ts
  resilience.ts            CircuitBreaker, debounce, search filter, GeoJSON memoizer, and map-to-sandbox bridge
  camera-stamp.ts          WebP/JPEG canvas pixel stamper, EXIF strip, Web Crypto SHA-256
  stamp-format.ts          Nepal Time (UTC+05:45) + LAT/LON footer stamp formatter
  db.ts                    Offline-first IndexedDB store with batched startup snapshot
  zip-browser.ts           Zero-dependency browser PKZIP builder (ForeFlight Content Pack)
  layout-mode.ts           3-tier Phone / Tablet / Laptop layout resolver
  draft-state.ts           Dual-bank capture_method resolver and localStorage draft persistence
  sandbox.ts               Flight Audit Sandbox controller (live physics, obstacle bridge, lazy SVGs)
  sandbox-helpers.ts       Plain-English table descriptors, wind/fog, and orthographic camera resolvers
  helicopter-art.ts        Side, Top-Down, Front, and SVG profile art for 10 Nepal helicopters
  gorge-animator.ts        60fps unified 3D multi-view Canvas animator
data/examples/
  sample-spans.json        Synthetic test records (excluded from exports by default)
tests/                     Vitest suite covering physics, slope, double-collision, security, and resilience
SECURITY.md                Threat model, OCR/Ed25519 architecture, and production requirements
DISCLAIMER.md              Legal and operational safety boundary
CONTRIBUTING.md            Guidelines for engineering and aviation review
```

---

## Quickstart

Requires Node.js 22+ (Node 24 LTS recommended).

```bash
npm install
npm run typecheck
npm run typecheck:web
npm test
npm run audit:calcs
npm run generate:figures
npm run validate:sample
npm run pack:foreflight
npm run build:web
```

`npm run pack:foreflight` validates the sample dataset and writes cockpit-ready exports to `dist/sample-exports/` (including `nrco-foreflight-pack.zip`). Records marked `"synthetic": true` are excluded from exports unless `--include-synthetic` is passed explicitly.

Run the web app locally:

```bash
npm run dev
# or preview the production build:
npm run preview:web
```

---

## Verification and open review

Every physics equation, OEM datasheet source, geometric assumption, and lifecycle guard in this repository is executable and open to inspection in `src/physics.ts`, `src/helicopters.ts`, `docs/MITIGATION_ANALYSIS.md`, and `tests/`. Pilots, structural and mechanical engineers, and GIS developers are invited to audit the assumptions and open Issues or pull requests via [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Contact

Maintained by **[Nepal Can Report](https://www.nepalcanreport.com)** (an independent civic-tech initiative, not affiliated with the Government of Nepal or CAAN). Use GitHub Issues for technical reviews, aviation feedback, or bug reports, or email `nepalcanreport@gmail.com` for institutional coordination.

## License

MIT. Copyright (c) 2026 Nepal Can Report. See [`LICENSE`](LICENSE).
