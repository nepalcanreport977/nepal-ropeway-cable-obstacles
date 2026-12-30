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
      ropeDiameterMm: 22
    });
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
