import { describe, expect, it } from "vitest";
import {
  evaluateMarkerCableSuite,
  renderFogVsEfbSvg,
  renderGorgeCrossSectionSvg,
  renderMarkerCableMechanicsSvg,
  renderWspsComparisonSvg
} from "../src/figures.js";
import {
  hasAnyDraftContent,
  parseDraftState,
  resolveCaptureMethod,
  serializeDraftState,
  type DraftFormState
} from "../web/draft-state.js";

describe("Phase 2b parameterized engineering figures & dual-bank draft state", () => {
  it("recomputes all 4 engineering SVGs cleanly for custom high-altitude scenarios", () => {
    const f1 = renderFogVsEfbSvg({ speedKnots: 85, fogDistanceM: 80, efbAlertDistanceM: 1000 });
    expect(f1).toContain("85 kt in 80 m fog");
    expect(f1).toContain("85 kt at 1000 m EFB");
    expect(f1).not.toContain("NaN");
    expect(f1).not.toMatch(/<script\b/i);

    const suite = evaluateMarkerCableSuite({
      spanM: 800,
      altitudeM: 3500,
      windSpeedMs: 30,
      towerExtensionM: 8
    });
    expect(suite.markerCount).toBe(26); // ceil(800/30) = 27 bays -> 26 interior markers
    expect(suite.entries).toHaveLength(4);

    const f2 = renderMarkerCableMechanicsSvg({
      spanM: 800,
      altitudeM: 3500,
      windSpeedMs: 30,
      towerExtensionM: 8
    });
    expect(f2).toContain("800 m gorge span at 3,500 m MSL");
    expect(f2).toContain("30 m/s gust");
    expect(f2).toContain("Δh = 8 m");
    expect(f2).not.toContain("NaN");

    const f3 = renderWspsComparisonSvg({ customRopeDiameterMm: 28 });
    expect(f3).toContain("28 mm (custom)");
    expect(f3).not.toContain("NaN");

    const f4 = renderGorgeCrossSectionSvg({
      horizontalBufferM: 450,
      verticalBufferM: 200,
      towerExtensionM: 7,
      ropeDiameterMm: 22,
      showMarkerCable: true
    });
    const f4Unmarked = renderGorgeCrossSectionSvg({
      horizontalBufferM: 300,
      verticalBufferM: 150,
      ropeDiameterMm: 20,
      showMarkerCable: false
    });
    expect(f4Unmarked).toContain("Unmarked Steel Cable");
    expect(f4Unmarked).not.toContain("600 mm orange spheres");
    expect(f4).toContain("+200 m Vertical");
    expect(f4).toContain("±450 m Horizontal");
    expect(f4).toContain("+7 m mast");
    expect(f4).toContain("22 mm");
  });

  it("handles 0 m/s wind cleanly without division-by-zero or NaN", () => {
    const f2Still = renderMarkerCableMechanicsSvg({ windSpeedMs: 0 });
    expect(f2Still).toContain("0 m/s drag split");
    expect(f2Still).not.toContain("NaN");
    expect(f2Still).not.toContain("Infinity");
  });

  it("resolves dual_gps vs one_bank_gps_sat_tap and safely round-trips draft state", () => {
    expect(resolveCaptureMethod(true, true)).toBe("dual_gps");
    expect(resolveCaptureMethod(true, false)).toBe("one_bank_gps_sat_tap");
    expect(resolveCaptureMethod(false, true)).toBe("one_bank_gps_sat_tap");
    expect(resolveCaptureMethod(false, false)).toBe("one_bank_gps_sat_tap");

    const sample: DraftFormState = {
      name: "Marshyangdi Haul Wire",
      district: "Lamjung",
      category: "material_ropeway",
      bufH: "350",
      bufV: "180",
      aLat: "28.241000",
      aLon: "84.381000",
      aElev: "1120",
      aViaGps: true,
      aAccuracyM: 12.4,
      bLat: "",
      bLon: "",
      bElev: "",
      bViaGps: false
    };
    expect(hasAnyDraftContent(sample)).toBe(true);
    const restored = parseDraftState(serializeDraftState(sample));
    expect(restored).toEqual(sample);

    // Rejects prototype pollution or malformed JSON cleanly
    expect(parseDraftState('{"__proto__":{"polluted":true}}')).toBeNull();
    expect(parseDraftState("{broken json")).toBeNull();
  });
});


import {
  computeHelicopterPassState,
  describeFogVisibility,
  describeMarkerPlainRow,
  describeTowerStrain,
  describeWeightAnalogy,
  describeWindStrength
} from "../web/sandbox-helpers.js";

describe("Phase 2b animated gorge physics & plain-English table helpers", () => {
  it("classifies wind strength, fog opacity, weight analogies, and tower strain cleanly", () => {
    expect(describeWindStrength(0).level).toBe("calm");
    expect(describeWindStrength(10).level).toBe("moderate");
    expect(describeWindStrength(18).level).toBe("strong");
    expect(describeWindStrength(25)).toMatchObject({ kmh: 90, level: "severe" });

    const denseFog = describeFogVisibility(60);
    const lightFog = describeFogVisibility(240);
    expect(denseFog.level).toBe("dense");
    expect(lightFog.level).toBe("light");
    expect(denseFog.opacity).toBeGreaterThan(lightFog.opacity);

    expect(describeTowerStrain(80.7).severity).toBe("high");
    expect(describeTowerStrain(42).severity).toBe("moderate");
    expect(describeTowerStrain(35.8).severity).toBe("low");

    expect(describeWeightAnalogy(21)).toContain("suitcase");
    expect(describeWeightAnalogy(288)).toContain("4 adults");

    const suite = evaluateMarkerCableSuite();
    const steelPlain = describeMarkerPlainRow(suite.entries[0]!, 0);
    const spinnerPlain = describeMarkerPlainRow(suite.entries[3]!, 3);
    expect(steelPlain.strain.severity).toBe("high");
    expect(spinnerPlain.isSpinner).toBe(true);
    expect(spinnerPlain.strain.severity).toBe("low");
  });

  it("computes safe EFB climb versus fog strike danger zone along helicopter pass", () => {
    const efbClimb = computeHelicopterPassState(0.55, {
      mode: "efb",
      speedKnots: 100,
      fogDistanceM: 100,
      efbAlertDistanceM: 800
    });
    expect(efbClimb.alertState).toBe("safe_clearance");
    expect(efbClimb.yNorm).toBeLessThan(0.25);

    const fogStrike = computeHelicopterPassState(0.50, {
      mode: "visual",
      speedKnots: 100,
      fogDistanceM: 100,
      efbAlertDistanceM: 800
    });
    expect(fogStrike.alertState).toBe("fog_danger");
    expect(fogStrike.tFogSec).toBeCloseTo(1.94, 2);

    const clearVisual = computeHelicopterPassState(0.50, {
      mode: "visual",
      speedKnots: 60,
      fogDistanceM: 220,
      efbAlertDistanceM: 800
    });
    expect(clearVisual.alertState).toBe("fog_caution");
    expect(clearVisual.tFogSec).toBeGreaterThan(2.5);
  });
});


import { getHelicopterById, NEPAL_HELICOPTERS } from "../src/helicopters.js";
import { analyzeHelicopterClimb, isaAtmosphere } from "../src/physics.js";
import { renderHelicopterProfileSvg } from "../web/helicopter-art.js";

describe("10 Nepal helicopter models & first-principles density-altitude climb model", () => {
  it("provides 10 verified Nepal helicopter models with valid distinct SVG profiles", () => {
    expect(NEPAL_HELICOPTERS).toHaveLength(10);
    const ids = new Set(NEPAL_HELICOPTERS.map((h) => h.id));
    expect(ids.size).toBe(10);

    for (const h of NEPAL_HELICOPTERS) {
      expect(h.seaLevelRocMs).toBeGreaterThan(4);
      expect(h.serviceCeilingM).toBeGreaterThan(4000);
      expect(h.rotorDiameterM).toBeGreaterThan(9);
      const svg = renderHelicopterProfileSvg(h);
      expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(svg).toContain(h.shortName);
      expect(svg).not.toMatch(/<script\b/i);
    }
  });

  it("models non-ISA temperature, density altitude, tailwind, and downdraft impact on climb clearance", () => {
    const cold = isaAtmosphere(2200, -10);
    const std = isaAtmosphere(2200, 0);
    const hot = isaAtmosphere(2200, 15);
    expect(hot.densityAltitudeM).toBeGreaterThan(std.densityAltitudeM);
    expect(cold.densityAltitudeM).toBeLessThan(std.densityAltitudeM);
    expect(hot.densityKgM3).toBeLessThan(std.densityKgM3);

    const h125 = getHelicopterById("h125");
    const r66 = getHelicopterById("r66");

    // Dolakha fog (100 m) at 100 kt IAS -> unrecoverable wire strike
    const fogStrike = analyzeHelicopterClimb({
      helicopter: h125,
      altitudeM: 2200,
      tempOffsetC: 0,
      indicatedAirspeedKt: 100,
      alongTrackWindMs: 0,
      downdraftMs: 1.5,
      detectionDistanceM: 100,
      requiredClearanceM: 25
    });
    expect(fogStrike.willStrike).toBe(true);
    expect(fogStrike.trueAirspeedKt).toBeGreaterThan(100); // thin mountain air increases TAS!

    // Same H125 with 800 m EFB alert -> clears comfortably
    const efbClear = analyzeHelicopterClimb({
      helicopter: h125,
      altitudeM: 2200,
      tempOffsetC: 0,
      indicatedAirspeedKt: 100,
      alongTrackWindMs: 0,
      downdraftMs: 1.5,
      detectionDistanceM: 800,
      requiredClearanceM: 45
    });
    expect(efbClear.willStrike).toBe(false);
    expect(efbClear.achievableClimbM).toBeGreaterThan(55);

    // Hot high-altitude Robinson R66 in severe downdraft loses climb rate dramatically vs H125
    const r66High = analyzeHelicopterClimb({
      helicopter: r66,
      altitudeM: 3500,
      tempOffsetC: 15,
      indicatedAirspeedKt: 95,
      alongTrackWindMs: 8,
      downdraftMs: 3.0,
      weightFraction: 0.95,
      detectionDistanceM: 600,
      requiredClearanceM: 40
    });
    expect(r66High.netRocMs).toBeLessThan(0);
    expect(r66High.willStrike).toBe(true);
  });
});


import { cameraModeLabel, resolveEffectiveCameraMode } from "../web/sandbox-helpers.js";

describe("Orthographic multi-view camera mode resolver", () => {
  it("keeps multi-pane layouts clean across phone, tablet, and laptop viewports", () => {
    expect(resolveEffectiveCameraMode("quad", "laptop")).toBe("quad");
    expect(resolveEffectiveCameraMode("dual", "laptop")).toBe("dual");
    expect(resolveEffectiveCameraMode("quad", "tablet-landscape")).toBe("dual");
    expect(resolveEffectiveCameraMode("quad", "tablet-portrait")).toBe("dual");
    expect(resolveEffectiveCameraMode("quad", "phone")).toBe("side");
    expect(resolveEffectiveCameraMode("dual", "phone")).toBe("side");
    expect(resolveEffectiveCameraMode("top", "phone")).toBe("top");
    expect(resolveEffectiveCameraMode("front", "phone")).toBe("front");
    expect(cameraModeLabel("quad")).toContain("Quad");
  });
});


import { analyzeTwoWireEncounter, computeTwoWireGeometry } from "../src/physics.js";

describe("Two-wire swept-volume & probable double-collision physics (250+ conditions)", () => {
  it("detects climb-into-marker followed by secondary fall collision into lower steel haul rope", () => {
    const h125 = getHelicopterById("h125");
    const suite = evaluateMarkerCableSuite({
      spanM: 500,
      altitudeM: 2200,
      windSpeedMs: 10,
      towerExtensionM: 5
    });
    const uhmwpe = suite.entries[1]!.result;

    // 220 m mist at 80 kt: clears lower haul rope while climbing, hits upper marker wire, then falls through steel haul rope!
    const dbl = analyzeTwoWireEncounter({
      helicopter: h125,
      altitudeM: 2200,
      tempOffsetC: 0,
      indicatedAirspeedKt: 80,
      alongTrackWindMs: 0,
      downdraftMs: 1.5,
      weightFraction: 0.9,
      detectionDistanceM: 200,
      spanM: 500,
      windSpeedMs: 10,
      windDirSign: 1,
      ropeDiameterMm: 20,
      towerExtensionM: 5,
      showMarkerCable: true,
      markerVerticalSagM: uhmwpe.gustVerticalSagM,
      markerLateralSwingM: uhmwpe.gustLateralSwingM,
      markerAero: uhmwpe.aeroelastics
    });

    expect(dbl.outcome).toBe("double_strike_climb_then_fall");
    expect(dbl.willStrike).toBe(true);
    expect(dbl.isDoubleStrike).toBe(true);
    expect(dbl.firstHit?.wire).toBe("marker");
    expect(dbl.secondHit?.wire).toBe("haul");
    expect(dbl.secondHit!.delaySec).toBeGreaterThan(0.5);
    expect(dbl.secondHit!.delaySec).toBeLessThan(2.5);

    // Same setup with 800 m EFB alert clears both wires safely
    const efbSafe = analyzeTwoWireEncounter({
      helicopter: h125,
      altitudeM: 2200,
      tempOffsetC: 0,
      indicatedAirspeedKt: 100,
      alongTrackWindMs: 0,
      downdraftMs: 1.5,
      weightFraction: 0.9,
      detectionDistanceM: 800,
      spanM: 500,
      windSpeedMs: 25,
      windDirSign: 1,
      ropeDiameterMm: 20,
      towerExtensionM: 5,
      showMarkerCable: true,
      markerVerticalSagM: suite.entries[0]!.result.gustVerticalSagM,
      markerLateralSwingM: suite.entries[0]!.result.gustLateralSwingM
    });
    expect(efbSafe.outcome).toBe("clear");
    expect(efbSafe.willStrike).toBe(false);
    expect(efbSafe.isDoubleStrike).toBe(false);
  });

  it("flags wire inversion when heavy 10mm steel marker sags below haul rope on a 1,000 m span", () => {
    const suite1000 = evaluateMarkerCableSuite({
      spanM: 1000,
      altitudeM: 2200,
      windSpeedMs: 0,
      towerExtensionM: 2
    });
    const steel1000 = suite1000.entries[0]!.result;
    const wires = computeTwoWireGeometry({
      spanM: 1000,
      altitudeM: 2200,
      windSpeedMs: 0,
      windDirSign: 1,
      ropeDiameterMm: 20,
      towerExtensionM: 2,
      showMarkerCable: true,
      markerVerticalSagM: steel1000.gustVerticalSagM,
      markerLateralSwingM: steel1000.gustLateralSwingM
    });
    expect(wires.markerSagsBelowHaul).toBe(true);
    expect(wires.markerZ).toBeLessThan(0);
  });

  it("passes strict physical invariants across 250 probable Himalayan conditions", () => {
    let total = 0;
    let doubleCount = 0;
    let clearCount = 0;
    let singleStrikeCount = 0;
    let duckUnderCount = 0;

    for (let hIdx = 0; hIdx < NEPAL_HELICOPTERS.length; hIdx++) {
      const heli = NEPAL_HELICOPTERS[hIdx]!;
      const envCombos: Array<[number, number, number]> = [
        [800, 15, 0.5],
        [2200, 0, 1.5],
        [2800, 12, 2.5],
        [3800, 5, 3.0],
        [4400, 18, 4.0]
      ];
      const detectCombos: Array<[number, number]> = [
        [80, Math.min(100, heli.cruiseSpeedKt)],
        [180, Math.min(80, heli.cruiseSpeedKt)],
        [220, Math.min(80, heli.cruiseSpeedKt)],
        [450, Math.min(90, heli.cruiseSpeedKt)],
        [900, Math.min(100, heli.cruiseSpeedKt)]
      ];

      for (const [alt, tempC, down] of envCombos) {
        for (const [detM, iasKt] of detectCombos) {
          const showMk = total % 3 !== 0;
          const spanM = [250, 500, 750, 1000][total % 4]!;
          const windMs = [0, 10, 25, 35][(total >> 1) % 4]!;
          const windSign: 1 | -1 = total % 2 === 0 ? 1 : -1;
          const mastM = [2, 5, 8][total % 3]!;
          const alongMs = [-10, 0, 8][(total >> 2) % 3]!;
          const suite = evaluateMarkerCableSuite({
            spanM,
            altitudeM: alt,
            tempOffsetC: tempC,
            windSpeedMs: windMs,
            towerExtensionM: mastM
          });
          const mkRes = suite.entries[total % 4]!.result;

          const r = analyzeTwoWireEncounter({
            helicopter: heli,
            altitudeM: alt,
            tempOffsetC: tempC,
            indicatedAirspeedKt: iasKt,
            alongTrackWindMs: alongMs,
            downdraftMs: down,
            weightFraction: 0.9,
            detectionDistanceM: detM,
            spanM,
            windSpeedMs: windMs,
            windDirSign: windSign,
            ropeDiameterMm: [14, 20, 24][total % 3]!,
            towerExtensionM: mastM,
            showMarkerCable: showMk,
            markerVerticalSagM: mkRes.gustVerticalSagM,
            markerLateralSwingM: mkRes.gustLateralSwingM,
            markerAero: mkRes.aeroelastics
          });

          total++;
          expect(Number.isFinite(r.climb.densityAltitudeM)).toBe(true);
          expect(Number.isFinite(r.climb.netRocMs)).toBe(true);
          expect(Number.isFinite(r.clearHaulM)).toBe(true);
          if (!showMk) {
            expect(r.isDoubleStrike).toBe(false);
            expect(r.clearMarkerM).toBeNull();
          }
          if (r.outcome === "clear") {
            expect(r.willStrike).toBe(false);
            expect(r.clearHaulM).toBeGreaterThanOrEqual(15);
            if (showMk) expect(r.clearMarkerM!).toBeGreaterThanOrEqual(15);
            clearCount++;
          } else if (r.isDoubleStrike) {
            expect(r.willStrike).toBe(true);
            doubleCount++;
          } else if (r.willStrike) {
            singleStrikeCount++;
          } else if (r.outcome === "duck_under_hazard") {
            duckUnderCount++;
          }
        }
      }
    }

    expect(total).toBe(250);
    expect(clearCount).toBeGreaterThan(20);
    expect(singleStrikeCount).toBeGreaterThan(20);
    expect(doubleCount).toBeGreaterThan(0);
    expect(duckUnderCount).toBeGreaterThan(0);
  });
});


import {
  analyzeCableAeroelastics,
  reynoldsCylinderDragCd,
  reynoldsSphereDragCd
} from "../src/physics.js";

describe("Rotor blade-friction power, crosswind crabbing & aeroelastic cable fluid dynamics", () => {
  it("computes blade skin-friction power, induced/parasite power, power-bucket behavior, and crosswind crabbing", () => {
    const h125 = getHelicopterById("h125");
    const r66 = getHelicopterById("r66");

    // Sea-level MTOW best climb (65 kt) matches published OEM SL ROC closely
    const h125Sl = analyzeHelicopterClimb({
      helicopter: h125,
      altitudeM: 0,
      tempOffsetC: 0,
      indicatedAirspeedKt: 65,
      alongTrackWindMs: 0,
      crosswindMs: 0,
      downdraftMs: 0,
      weightFraction: 1.0,
      detectionDistanceM: 800
    });
    expect(h125Sl.stillAirRocMs).toBeCloseTo(9.0, 1);
    expect(h125Sl.aero.bladeFrictionPowerKw).toBeGreaterThan(50);
    expect(h125Sl.aero.inducedPowerKw).toBeGreaterThan(40);
    expect(h125Sl.aero.reynoldsBlade).toBeGreaterThan(2.5e6);

    // Flying faster (100 kt vs 65 kt) increases parasite drag sharply (real helicopter power bucket)
    const r66Slow = analyzeHelicopterClimb({
      helicopter: r66,
      altitudeM: 2200,
      tempOffsetC: 0,
      indicatedAirspeedKt: 65,
      alongTrackWindMs: 0,
      crosswindMs: 0,
      downdraftMs: 0,
      weightFraction: 0.9,
      detectionDistanceM: 800
    });
    const r66Fast = analyzeHelicopterClimb({
      helicopter: r66,
      altitudeM: 2200,
      tempOffsetC: 0,
      indicatedAirspeedKt: 100,
      alongTrackWindMs: 0,
      crosswindMs: 25,
      downdraftMs: 0,
      weightFraction: 0.9,
      detectionDistanceM: 800
    });
    expect(r66Fast.aero.parasiteDragPowerKw).toBeGreaterThan(r66Slow.aero.parasiteDragPowerKw * 3);
    expect(r66Slow.stillAirRocMs).toBeGreaterThan(r66Fast.stillAirRocMs);
    expect(Math.abs(r66Fast.aero.crabAngleDeg)).toBeGreaterThan(20);
    expect(r66Fast.aero.turbulenceIntensity).toBeGreaterThan(0.4);
  });

  it("computes Reynolds drag Cd(Re), Karman Strouhal vortex shedding, and higher wobble on thin Dyneema vs heavy steel", () => {
    expect(reynoldsCylinderDragCd(20_000)).toBeCloseTo(1.18, 2);
    expect(reynoldsCylinderDragCd(400_000)).toBeCloseTo(1.02, 2);
    expect(reynoldsSphereDragCd(150_000)).toBeCloseTo(0.47, 2);
    expect(reynoldsSphereDragCd(600_000)).toBeCloseTo(0.38, 2);

    const atm = isaAtmosphere(2200, 0);
    const heavySteelHaul = analyzeCableAeroelastics({
      spanM: 500,
      ropeDiameterM: 0.02,
      effectiveMassKgPerM: 1.6,
      gustTensionN: 42_000,
      staticLateralSwingM: 0.8,
      windSpeedMs: 25,
      airDensityKgM3: atm.densityKgM3,
      dynamicViscosityPaS: atm.dynamicViscosityPaS
    });
    const lightDyneema = analyzeCableAeroelastics({
      spanM: 500,
      ropeDiameterM: 0.006,
      effectiveMassKgPerM: 0.042,
      gustTensionN: 7_160,
      staticLateralSwingM: 10.6,
      windSpeedMs: 25,
      airDensityKgM3: atm.densityKgM3,
      dynamicViscosityPaS: atm.dynamicViscosityPaS
    });

    expect(heavySteelHaul.strouhalVortexHz).toBeCloseTo(250, 0);
    expect(lightDyneema.strouhalVortexHz).toBeGreaterThan(800);
    expect(lightDyneema.naturalFreq1Hz).toBeGreaterThan(heavySteelHaul.naturalFreq1Hz * 2);
    expect(lightDyneema.gustLateralAmpM).toBeGreaterThan(heavySteelHaul.gustLateralAmpM * 4);
    expect(lightDyneema.gustVerticalAmpM).toBeGreaterThan(heavySteelHaul.gustVerticalAmpM * 4);
  });
});
