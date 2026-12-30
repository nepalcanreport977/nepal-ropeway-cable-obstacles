# nepal-ropeway-cable-obstacles

Open-source engineering analysis, hardened obstacle data schema, credential/deduplication safeguards, cockpit EFB export pipeline, and interactive 3D flight-safety simulator for suspended material ropeways, *tuin* river crossings, temporary hydropower haul lines, and aerial cable obstacles in Nepal.

* **Live Interactive Web App (GitHub Pages):** `https://nepalcanreport977.github.io/nepal-ropeway-cable-obstacles/`
* **Stewarded by:** [Nepal Can Report](https://www.nepalcanreport.com) — an independent Nepali civic technology and public-safety initiative.

> **Safety Notice:** This repository contains **open-source software, audited engineering calculations, and synthetic demonstration fixtures only**. It is **not** a certified aeronautical navigation database and must not be used for primary flight navigation. See [`DISCLAIMER.md`](DISCLAIMER.md) and [`SECURITY.md`](SECURITY.md).

---

## Scope and motivation

Low-level VFR helicopter corridors in Nepal follow narrow Himalayan river gorges increasingly crossed by hydropower construction material ropeways, rural *tuin* lines, and freight cables—many stretching hundreds of meters across sloped valley walls without markers or registry records.

Following the fatal **27 December 2026 Dolakha helicopter cable strike** (Simrik Air H125 `9N-AKD` near Lamabagar/Kavrebhir) and the **28–29 December 2026 Civil Aviation Authority of Nepal (CAAN) directive** proposing a three-category nationwide action plan (removing unused/unauthorized cables, mapping operational wires for AIP/NOTAM publication, and requiring prior approval for new structures), this repository delivers an open, zero-server technical reference standard that CAAN, DoED, AOAN, helicopter operators, engineers, and journalists can audit, fork, and adapt without starting from scratch:

1. **Audited engineering evaluation (`docs/MITIGATION_ANALYSIS.md`, `src/physics.ts`):** Evaluates six mitigation strategies—secondary overhead marker cables (steel vs. UHMWPE with spheres vs. spinners), GPS/EFB 3D obstacle databases, active ground RF beacons, tower strobes, airborne wire sensors, and mechanical wire cutters (WSPS)—backed by executable, unit-tested physics models.
2. **Hardened obstacle registry core (`spec/`, `src/`):** Strict JSON Schema (draft 2020-12), Nepal terrain/geometry validator, direction-agnostic spatial deduplication for GPS jitter, digital ID OCR pre-screening (English + Devanagari) + Ed25519 signed actor attestations, fail-safe **Two-Key removal lock**, and zero-dependency cockpit exporters for **ForeFlight** (`.zip` Content Pack, KML, CSV), **SkyDemon/Garmin GPX**, and **GeoJSON**.
3. **Interactive Offline-First Web App & 3D Engineering Audit Sandbox (`web/`):** Runs 100% client-side in any modern phone, tablet, or laptop browser with zero backend servers.

---

## What is live in `v0.7.0`

### Tab 1 — Obstacle Map & Field Intake
* **Dual-Bank GPS + Satellite Tap Intake:** Symmetric **Anchor A (Bank 1)** and **Anchor B (Bank 2)** controls supporting `dual_gps` (live GNSS on both banks) or `one_bank_gps_sat_tap` (no magnetometer compass bearings used near steel winches), with `localStorage` draft auto-save while crossing valleys.
* **Inclined-Span Geometry ($\Delta E = \text{Elev}_B - \text{Elev}_A$):** Computes and displays horizontal length, true **3D chord length**, **slope angle ($\alpha^\circ$)**, and conservative clearance ceiling ($\max(\text{Elev}_A, \text{Elev}_B) + \text{buffer}_V$).
* **Pixel-Stamped Evidence Photos (WebP + Safari JPEG fallback):** Re-encodes photos on an HTML5 canvas to compact **WebP** (with automatic verified **JPEG** fallback on Safari/iOS), stamps Nepal Time (`UTC+05:45`) and coordinates below the image pixels, strips device EXIF metadata, and hashes with Web Crypto SHA-256.
* **Offline-First Storage & Resilient UX:** Batched `IndexedDB` startup snapshot, memoized GeoJSON corridor caching, `150 ms` debounced registry search, optimistic UI updates with automatic rollback on storage error, shimmer map skeleton loader, empty states, and a `CLOSED → OPEN → HALF_OPEN` tile **Circuit Breaker** with one-tap basemap failover (Esri Satellite ↔ OpenStreetMap).
* **Inline Two-Key Removal Simulator & Zero-Server EFB Exports:** Test Tier 1/2/3 verification and independent Two-Key removal directly in the Registry inspector, click **`Simulate Helicopter Flight in Audit Sandbox →`** on any mapped cable, or export ready-to-import ForeFlight `.zip` Content Packs, KML, CSV, SkyDemon GPX, and GeoJSON.

### Tab 2 — Interactive Engineering Audit Sandbox
* **Live Tab 1 ↔ Tab 2 Bridge:** Pick any bundled, newly reported, or imported Tab 1 obstacle from **`Load Obstacle from Tab 1 Map`**—its exact horizontal span, mid-span altitude, anchor slope ($\Delta E$), buffers, and category-appropriate steel rope diameter load directly into the physics engine and 3D animator.
* **10 Popular Nepal Helicopter Models (`src/helicopters.ts`, `web/helicopter-art.ts`):** Airbus H125 (AS350 B3e), AS350 B2, Bell 407GXi, Bell 505, Airbus H130 (Fenestron), Robinson R66, Bell 206B-3, Mil Mi-171E (wheeled twin), Bell 412EP, and Leonardo AW139—each with multi-source OEM specs, custom side-profile SVG preview, and distinct Side, Top-Down, and Front-View canvas art.
* **First-Principles Rotor Aerodynamics & Inclined 2-Wire Collision Physics (`src/physics.ts`):**
  * Non-ISA temperature (`-15 °C` to `+20 °C`), density altitude, Sutherland viscosity, blade-element skin-friction drag ($C_{d0}(Re_b, C_T/\sigma_r)$), Glauert induced power, fuselage parasite drag, tail-rotor losses, crosswind crabbing, and mountain downdraft sink.
  * Inclined parabolic elastic state equation ($\cos^3\alpha$), asymmetric upper/lower anchor peak tensions ($T_{\text{high}}, T_{\text{low}}$), Reynolds drag $C_D(Re)$, Karman Strouhal vortex shedding ($f_s$), Scruton damping, and coupled 2-DOF multi-axis wobbling for **both** the main steel haul rope and optional upper marker cable.
  * Swept-volume **2-wire collision & post-strike ballistic fall** detection—explicitly modeling single-wire strikes, **probable double collisions** (clearing the lower haul rope while climbing, striking the upper marker wire, and plunging into the lower steel rope below), simultaneous dual-wire snags, wire-sag inversions, duck-under hazards, and uncontrolled downdraft sink.
* **Unified 3D Orthographic Multi-View Canvas (`web/gorge-animator.ts`):** Switch live between **Scenic**, **Side (`Y–Z`)**, **Top (`X–Y`)**, **Front / Cockpit (`X–Z`)**, **2-Up** (Tablet/Laptop), and **Quad 2×2** (Laptop), with **`No Marker Wire (Unmarked)` / `Upper Marker ON`** toggle, realistic spark-burst & gravity crash fall, plain-English **Easy Read** comparison table (auto-stacked cards on phones), and 4 live downloadable SVG engineering figures.

---

## Roadmap — Phase 3 (Aligning with Nationwide Obstacle Mapping)

| Track | Scope | Alignment with CAAN's 3-Category Plan |
| :--- | :--- | :--- |
| **1. Auto-DEM Elevation Lookup** | Client-side elevation lookup (Copernicus 30 m / SRTM) to auto-fill Anchor A/B elevation and slope $\Delta E$ on satellite map taps. | Eliminates missing vertical profiles during rapid field mapping. |
| **2. GitHub-Native Community Intake** | Zero-server submission button pre-filling schema-validated GitHub Issue/PR payloads checked automatically by CI (`validate.yml`). | Transparent, zero-cost public audit trail for community and project reports. |
| **3. Bilingual Nepali / English (`नेपाली / EN`) UI** | Full Devanagari field-intake interface for ward offices, hydropower technicians, and rural residents near *tuin* crossings. | Enables nationwide grassroots reporting beyond aviation circles. |
| **4. Institutional Ed25519 Attestation & AIP/NOTAM Feed** | Connect existing `src/attestation.ts` signing and Two-Key lifecycle to CAAN / AOAN / DoED verification desks with server-side bot protection and rate limiting. | Separates Category 1 removals, Category 2 mapped AIP/NOTAM wires, and Category 3 pre-approved new spans. |

---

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
  geo.ts                   WGS84 distance, bearing, inclined slope/3D chord, 10-vertex corridor
  dedup.ts                 Direction-agnostic spatial deduplication with GPS jitter thresholds
  credentials.ts           Digital ID OCR pre-screening (English + Nepali, anti-handwriting)
  attestation.ts           Node Ed25519 actor attestation signing and SHA-256 history hash chain
  helicopters.ts           Verified catalog & rotor geometry of 10 Nepal helicopter models
  physics.ts               Inclined elastic catenary, Reynolds/Strouhal aeroelastics, blade-friction rotor power & 2-wire collision models
  figures.ts               Zero-dependency parameterized SVG generators backed by src/physics.ts
  generate-figures.ts      CLI runner exporting docs/figures/*.svg
  validator.ts             Nepal bounds, span sanity, spatial duplicate, and history checks
  lifecycle.ts             Attestation-enforced tier permissions and two-key removal lock
  pack-foreflight.ts       Zero-dependency DEFLATE PKZIP bundler for ForeFlight Content Packs
  exporters/               ForeFlight KML/CSV/manifest, SkyDemon GPX 1.1, RFC 7946 GeoJSON
  cli.ts, audit-cli.ts     Validation, EFB export, Content Pack packaging & audit table CLIs
web/                       Static MapLibre GL v6 + HTML5 Canvas web app (zero backend)
  index.html, styles.css, main.ts
  resilience.ts            Client-side CircuitBreaker, debounce, search filter, GeoJSON memoizer & Tab 1->2 bridge
  camera-stamp.ts          WebP/JPEG canvas pixel stamper, EXIF strip, Web Crypto SHA-256
  stamp-format.ts          Nepal Time (UTC+05:45) + LAT/LON footer stamp formatter
  db.ts                    Offline-first IndexedDB store with batched startup snapshot
  zip-browser.ts           Zero-dependency browser PKZIP builder (ForeFlight Content Pack)
  layout-mode.ts           3-tier Phone / Tablet / Laptop layout resolver
  draft-state.ts           Dual-bank capture_method resolver & localStorage draft persistence
  sandbox.ts               Tab 2 Engineering Audit Sandbox controller (live physics, Tab 1 bridge & lazy SVGs)
  sandbox-helpers.ts       Plain-English table descriptors, wind/fog & orthographic camera resolvers
  helicopter-art.ts        Distinct Side, Top-Down, Front & SVG profile art for 10 Nepal helicopters
  gorge-animator.ts        60fps unified 3D multi-view Canvas animator (Scenic, Side, Top, Front, 2-Up, Quad 2x2)
data/examples/
  sample-spans.json        Synthetic test records (excluded from exports by default)
tests/                     Vitest suite (300+ physics/slope/double-collision/security/resilience checks)
SECURITY.md                Threat model, OCR/Ed25519 architecture, and production requirements
DISCLAIMER.md              Legal and operational safety boundary
CONTRIBUTING.md            Guidelines for engineering and aviation review
```

---

## Quickstart

Requires Node.js 22+ (Node 24 or 26 LTS recommended).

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

Run the interactive web app locally:

```bash
npm run dev
# or preview the production build:
npm run preview:web
```

---

## How this was built (transparent human + AI collaboration)

We believe open safety software should be completely transparent about both its engineering assumptions and how the code was authored:

* **Engineering Direction, Domain Architecture & QA (Nepal Can Report):** Identified the Nepal-specific operational constraints and real-world failure modes—no magnetometer compasses near steel winches, symmetric dual-bank GPS + satellite-tap capture, Two-Key removal safety lock, unmarked *tuin*/ropeway slopes ($\Delta E$), 10 Nepal helicopter models, rotor blade-friction & density-altitude climb aerodynamics, aeroelastic 2-wire wobbling, probable double-collision fall mechanics, 3D orthographic views, and non-technical Easy-Read UX. Led every iterative visual, device, and physics audit, tested builds locally across viewports, and maintains repository stewardship.
* **AI Pair-Programming Collaborator (Google Gemini — Gemini 4 Neon on Web):** Collaborated interactively to draft, refactor, and harden the TypeScript codebase, Vite/MapLibre GL web app, HTML5 Canvas 3D orthographic simulator, SVG figure generators, aerodynamic/catenary physics equations, client-side resilience utilities, and automated Vitest test suites.
* **Open Verification Standard:** Nothing in this repository asks to be trusted on authority—human or AI. Every equation, OEM datasheet source, geometric assumption, and stress test is readable and executable in `src/physics.ts`, `src/helicopters.ts`, `docs/MITIGATION_ANALYSIS.md`, and `tests/`. Pilots, mechanical/structural engineers, and GIS developers are warmly invited to audit and open Issues or PRs.

---

## Contact and stewardship

Published and maintained by **[Nepal Can Report](https://www.nepalcanreport.com)** (an independent citizen civic-tech initiative, not affiliated with the Government of Nepal or CAAN). Use GitHub Issues for technical reviews, aviation feedback, or bug reports, or email `nepalcanreport@gmail.com` for institutional coordination and press inquiries.

## License

MIT — Copyright (c) 2026 Nepal Can Report. See [`LICENSE`](LICENSE).
