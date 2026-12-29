# Contributing

Contributions from engineers, developers, GIS analysts, hydropower surveyors, and aviation personnel are welcome.

## Priority areas

1. **Calculation and assumptions peer review:** Audit `src/physics.ts` and `docs/MITIGATION_ANALYSIS.md` for mountain wind gusts, rime ice accretion, or regional ropeway cable specifications.
2. **Cockpit EFB format verification:** Test files from `npm run export:sample` in ForeFlight, SkyDemon, Garmin Pilot, or panel avionics and report rendering or import discrepancies.
3. **Phase 2 web viewer and intake:** Static MapLibre GL interface importing `src/` directly in the browser with one-bank GPS lock plus opposite-ridge satellite tap.
4. **DEM elevation lookup:** Optional Copernicus GLO-30 / SRTM elevation lookup for anchor coordinates lacking survey altitude.

## Conventions

- Keep `src/` free of runtime npm dependencies so browser and Node environments execute identical logic.
- Any modification to `src/lifecycle.ts` must preserve the fail-safe invariant: no single actor can archive an `active` span alone, and `tier3_public` can never initiate or confirm removal.
- Any numerical change in `docs/MITIGATION_ANALYSIS.md` must match `src/physics.ts` and pass `npm test`.
- Keep all example fixtures in `data/examples/` explicitly flagged `"synthetic": true`.

## Contact

For aviation testing feedback, institutional collaboration, or security concerns, email `nepalcanreport@gmail.com` or open an issue on GitHub (`https://github.com/nepalcanreport977/nepal-ropeway-cable-obstacles/issues`).
