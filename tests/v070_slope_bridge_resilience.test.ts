import { describe, expect, it } from "vitest";
import sampleSpansJson from "../data/examples/sample-spans.json" with { type: "json" };
import { evaluateMarkerCableSuite, renderGorgeCrossSectionSvg, renderMarkerCableMechanicsSvg } from "../src/figures.js";
import { computeSpanSlopeMetrics, inferRopeDiameterForCategory } from "../src/geo.js";
import { getHelicopterById, NEPAL_HELICOPTERS } from "../src/helicopters.js";
import {
  analyzeMarkerCable,
  analyzeTwoWireEncounter,
  computeTwoWireGeometry
} from "../src/physics.js";
import type { CableSpan } from "../src/types.js";
import {
  CircuitBreaker,
  debounce,
  filterSpans,
  MemoizedSpanGeoJson,
  spanToSandboxConfig
} from "../web/resilience.js";

const SAMPLE_SPANS = sampleSpansJson as unknown as CableSpan[];

describe("v0.7.0 inclined-span physics, Tab 1 -> Tab 2 bridge, and client resilience", () => {
  it("computes inclined 3D chord, slope angle, and higher upper-bank anchor tension when Elev_B != Elev_A", () => {
    const level = analyzeMarkerCable({
      label: "Level 500 m",
      spanM: 500,
      altitudeM: 2200,
      elevationDiffM: 0,
      ropeMassKgPerM: 0.4,
      ropeDiameterM: 0.01,
      ropeAxialStiffnessN: 4.78e6,
      ropeMblN: 69_800,
      pretensionN: 14_000,
      markerCount: 16,
      markerMassKg: 5.5,
      markerFrontalAreaM2: Math.PI * 0.09,
      markerCd: 0.45,
      windSpeedMs: 25,
      towerExtensionM: 5
    });

    const sloped = analyzeMarkerCable({
      label: "Sloped 500 m (+170 m)",
      spanM: 500,
      altitudeM: 2200,
      elevationDiffM: 170,
      ropeMassKgPerM: 0.4,
      ropeDiameterM: 0.01,
      ropeAxialStiffnessN: 4.78e6,
      ropeMblN: 69_800,
      pretensionN: 14_000,
      markerCount: 16,
      markerMassKg: 5.5,
      markerFrontalAreaM2: Math.PI * 0.09,
      markerCd: 0.45,
      windSpeedMs: 25,
      towerExtensionM: 5
    });

    expect(level.chordLengthM).toBeCloseTo(500, 3);
    expect(level.slopeAngleDeg).toBeCloseTo(0, 3);

    // 3D chord length = sqrt(500^2 + 170^2) = 528.11 m, slope = +18.78 deg
    expect(sloped.chordLengthM).toBeCloseTo(Math.hypot(500, 170), 2);
    expect(sloped.slopeAngleDeg).toBeCloseTo(18.78, 1);
    expect(sloped.totalMassKg).toBeGreaterThan(level.totalMassKg);
    expect(sloped.totalWindDragN).toBeGreaterThan(level.totalWindDragN);
    // Higher bank anchor carries significantly higher resultant tension than lower bank!
    expect(sloped.gustUpperTensionN).toBeGreaterThan(sloped.gustLowerTensionN);
    expect(sloped.gustUpperTensionN).toBeGreaterThan(level.gustUpperTensionN);

    // Negative slope (-170 m) produces identical magnitude tensions & chord, opposite slope sign
    const negSloped = analyzeMarkerCable({
      label: "Sloped 500 m (-170 m)",
      spanM: 500,
      altitudeM: 2200,
      elevationDiffM: -170,
      ropeMassKgPerM: 0.4,
      ropeDiameterM: 0.01,
      ropeAxialStiffnessN: 4.78e6,
      ropeMblN: 69_800,
      pretensionN: 14_000,
      markerCount: 16,
      markerMassKg: 5.5,
      markerFrontalAreaM2: Math.PI * 0.09,
      markerCd: 0.45,
      windSpeedMs: 25,
      towerExtensionM: 5
    });
    expect(negSloped.slopeAngleDeg).toBeCloseTo(-sloped.slopeAngleDeg, 4);
    expect(negSloped.gustUpperTensionN).toBeCloseTo(sloped.gustUpperTensionN, 2);

    // Figures 2 & 4 render cleanly with inclined slope
    const f2 = renderMarkerCableMechanicsSvg({ spanM: 500, altitudeM: 2200, elevationDiffM: 170, windSpeedMs: 25 });
    const f4 = renderGorgeCrossSectionSvg({ elevationDiffM: 170, showMarkerCable: true });
    expect(f2).toContain("ΔE +170 m");
    expect(f2).not.toContain("NaN");
    expect(f4).not.toContain("NaN");
  });

  it("maps Tab 1 registered obstacles (including sloped anchor_a/anchor_b) cleanly into Tab 2 sandbox config", () => {
    const syn1 = SAMPLE_SPANS[0]!; // Elev A=2140, Elev B=2310 -> deltaH = +170 m
    const slope = computeSpanSlopeMetrics(syn1.anchor_a, syn1.anchor_b);
    expect(slope.deltaElevM).toBe(170);
    expect(slope.chordLengthM).toBeGreaterThan(slope.horizontalLengthM);
    expect(slope.slopeDeg).toBeGreaterThan(10);

    const cfg = spanToSandboxConfig(syn1);
    expect(cfg.spanId).toBe(syn1.id);
    expect(cfg.elevationDiffM).toBe(170);
    expect(cfg.altitudeM).toBe(2200); // round(2225 / 100) * 100
    expect(cfg.ropeDiameterMm).toBe(20); // material_ropeway
    expect(inferRopeDiameterForCategory("tuin")).toBe(12);
    expect(inferRopeDiameterForCategory("transmission_span")).toBe(24);
  });

  it("enforces CircuitBreaker CLOSED -> OPEN -> HALF_OPEN -> CLOSED transitions cleanly", async () => {
    let now = 1000;
    const cb = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 10_000, nowFn: () => now });
    expect(cb.getState()).toBe("CLOSED");
    expect(cb.canRequest()).toBe(true);

    expect(cb.recordFailure()).toBe("CLOSED");
    expect(cb.recordFailure()).toBe("CLOSED");
    expect(cb.recordFailure()).toBe("OPEN");
    expect(cb.canRequest()).toBe(false);
    expect(cb.getRemainingCooldownMs()).toBe(10_000);

    await expect(cb.execute(async () => "blocked")).rejects.toThrow(/Circuit breaker OPEN/);

    // Advance past cooldown -> HALF_OPEN allows probe
    now += 10_001;
    expect(cb.getState()).toBe("HALF_OPEN");
    expect(cb.canRequest()).toBe(true);

    // Failed probe immediately re-opens breaker
    expect(cb.recordFailure()).toBe("OPEN");
    now += 10_001;
    expect(cb.getState()).toBe("HALF_OPEN");

    // Successful probe closes breaker and resets count
    const ok = await cb.execute(async () => "tiles-ok");
    expect(ok).toBe("tiles-ok");
    expect(cb.getState()).toBe("CLOSED");
    expect(cb.getFailureCount()).toBe(0);
  });

  it("supports debounced search, case-insensitive registry filtering, and MemoizedSpanGeoJson cache hits", () => {
    const calls: string[] = [];
    const fn = debounce((q: string) => calls.push(q), 50);
    fn("do");
    fn("dol");
    fn("dolakha");
    expect(calls).toEqual([]);
    fn.flush();
    expect(calls).toEqual(["dolakha"]);
    fn("cancelled");
    fn.cancel();
    fn.flush();
    expect(calls).toEqual(["dolakha"]);

    const byDistrict = filterSpans(SAMPLE_SPANS, "all", "dolakha");
    expect(byDistrict.length).toBeGreaterThanOrEqual(1);
    const emptyRes = filterSpans(SAMPLE_SPANS, "archived", "nonexistent-valley");
    expect(emptyRes).toEqual([]);

    const cache = new MemoizedSpanGeoJson();
    const g1 = cache.get(SAMPLE_SPANS, { includeSynthetic: true, includeProvisional: true });
    const g2 = cache.get(SAMPLE_SPANS, { includeSynthetic: true, includeProvisional: true });
    expect(g1).toBe(g2);
    expect(cache.getStats()).toEqual({ hits: 1, misses: 1 });

    // Changing option invalidates cache cleanly
    const g3 = cache.get(SAMPLE_SPANS, { includeSynthetic: false, includeProvisional: true });
    expect(g3).not.toBe(g1);
    expect(cache.getStats()).toEqual({ hits: 1, misses: 2 });
  });

  it("passes strict physical invariants across 320 inclined-span, double-collision & rotor-aero conditions", () => {
    let total = 0;
    let clearCount = 0;
    let strikeCount = 0;
    let doubleCount = 0;
    let slopedCount = 0;

    const slopes = [-220, -100, 0, 110, 240];
    const envCases: Array<[number, number, number]> = [
      [800, 15, 0.5],
      [2200, 0, 1.5],
      [3000, 10, 2.5],
      [4000, 15, 3.5]
    ];
    const detectCases = [80, 180, 220, 450, 850, 1100, 140, 320];

    for (let hIdx = 0; hIdx < NEPAL_HELICOPTERS.length; hIdx++) {
      const heli = NEPAL_HELICOPTERS[hIdx]!;
      for (let eIdx = 0; eIdx < envCases.length; eIdx++) {
        const [alt, tempC, down] = envCases[eIdx]!;
        for (let dIdx = 0; dIdx < detectCases.length; dIdx++) {
          const detM = detectCases[dIdx]!;
          const deltaE = slopes[total % slopes.length]!;
          const spanM = [250, 500, 750, 1000][total % 4]!;
          const windMs = [0, 10, 22, 34][(total >> 1) % 4]!;
          const windSign: 1 | -1 = total % 2 === 0 ? 1 : -1;
          const showMk = total % 3 !== 0;
          const mastM = [2, 5, 8][total % 3]!;
          const ropeDia = [12, 16, 20, 24][total % 4]!;
          const iasKt = Math.min(heli.cruiseSpeedKt, [65, 80, 95, 110][total % 4]!);
          const alongMs = [-10, 0, 8][(total >> 2) % 3]!;

          const suite = evaluateMarkerCableSuite({
            spanM,
            altitudeM: alt,
            elevationDiffM: deltaE,
            tempOffsetC: tempC,
            windSpeedMs: windMs,
            towerExtensionM: mastM
          });
          const mkRes = suite.entries[total % 4]!.result;

          const geom = computeTwoWireGeometry({
            spanM,
            altitudeM: alt,
            elevationDiffM: deltaE,
            tempOffsetC: tempC,
            windSpeedMs: windMs,
            windDirSign: windSign,
            downdraftMs: down,
            ropeDiameterMm: ropeDia,
            towerExtensionM: mastM,
            showMarkerCable: showMk,
            markerVerticalSagM: mkRes.gustVerticalSagM,
            markerLateralSwingM: mkRes.gustLateralSwingM,
            markerAero: mkRes.aeroelastics
          });

          const enc = analyzeTwoWireEncounter({
            helicopter: heli,
            altitudeM: alt,
            tempOffsetC: tempC,
            indicatedAirspeedKt: iasKt,
            alongTrackWindMs: alongMs,
            downdraftMs: down,
            weightFraction: 0.9,
            detectionDistanceM: detM,
            spanM,
            elevationDiffM: deltaE,
            windSpeedMs: windMs,
            windDirSign: windSign,
            ropeDiameterMm: ropeDia,
            towerExtensionM: mastM,
            showMarkerCable: showMk,
            markerVerticalSagM: mkRes.gustVerticalSagM,
            markerLateralSwingM: mkRes.gustLateralSwingM,
            markerAero: mkRes.aeroelastics
          });

          total++;
          expect(Number.isFinite(geom.chordLengthM)).toBe(true);
          expect(geom.chordLengthM).toBeGreaterThanOrEqual(spanM - 1e-6);
          expect(geom.haulUpperTensionN).toBeGreaterThanOrEqual(geom.haulLowerTensionN - 1e-3);
          expect(Number.isFinite(enc.climb.netRocMs)).toBe(true);
          expect(Number.isFinite(enc.climb.aero.bladeFrictionPowerKw)).toBe(true);
          expect(enc.climb.aero.bladeFrictionPowerKw).toBeGreaterThan(5);
          expect(Math.abs(enc.climb.aero.crabAngleDeg)).toBeLessThanOrEqual(35);
          if (!showMk) {
            expect(enc.isDoubleStrike).toBe(false);
          }
          if (Math.abs(deltaE) > 0) {
            slopedCount++;
            expect(Math.abs(geom.slopeAngleDeg)).toBeGreaterThan(1);
          }
          if (enc.outcome === "clear") {
            expect(enc.willStrike).toBe(false);
            clearCount++;
          } else if (enc.isDoubleStrike) {
            expect(enc.willStrike).toBe(true);
            doubleCount++;
            strikeCount++;
          } else if (enc.willStrike) {
            strikeCount++;
          }
        }
      }
    }

    expect(total).toBe(320);
    expect(slopedCount).toBeGreaterThan(200);
    expect(clearCount).toBeGreaterThan(30);
    expect(strikeCount).toBeGreaterThan(50);
    expect(doubleCount).toBeGreaterThan(0);

    // Quick sanity check on H125 on sloped NRCO-SYN-001 (638m, +170m)
    const h125 = getHelicopterById("h125");
    const synCfg = spanToSandboxConfig(SAMPLE_SPANS[0]!);
    const synEnc = analyzeTwoWireEncounter({
      helicopter: h125,
      altitudeM: synCfg.altitudeM,
      tempOffsetC: 0,
      indicatedAirspeedKt: 90,
      alongTrackWindMs: 0,
      downdraftMs: 1.5,
      detectionDistanceM: 800,
      spanM: synCfg.spanM,
      elevationDiffM: synCfg.elevationDiffM,
      windSpeedMs: 20,
      windDirSign: 1,
      ropeDiameterMm: synCfg.ropeDiameterMm,
      towerExtensionM: 5,
      showMarkerCable: false
    });
    expect(synEnc.outcome).toBe("clear");
    expect(synEnc.wires.elevationDiffM).toBe(170);
  });
});
