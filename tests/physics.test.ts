import { describe, expect, it } from "vitest";
import {
  analyzeMarkerCable,
  closingTimeSeconds,
  compareRopeAgainstWsps,
  isaAtmosphere,
  solarBeaconBudget
} from "../src/physics.js";

describe("engineering calculation audit (docs/MITIGATION_ANALYSIS.md)", () => {
  it("matches ISA atmosphere values at 2,200 m MSL", () => {
    const atm = isaAtmosphere(2200);
    expect(atm.temperatureC).toBeCloseTo(0.7, 2);
    expect(atm.pressurePa).toBeCloseTo(77541.3, 0);
    expect(atm.densityKgM3).toBeCloseTo(0.9864, 4);
  });

  it("matches fog vs EFB closing times for 80 kt and 100 kt helicopter speeds", () => {
    expect(closingTimeSeconds(50, 100)).toBeCloseTo(0.97, 2);
    expect(closingTimeSeconds(100, 100)).toBeCloseTo(1.94, 2);
    expect(closingTimeSeconds(100, 80)).toBeCloseTo(2.43, 2);
    expect(closingTimeSeconds(1000, 100)).toBeCloseTo(19.44, 2);
    expect(closingTimeSeconds(1000, 135)).toBeCloseTo(14.4, 2);
  });

  it("matches audited 10 mm steel and 6 mm UHMWPE marker cable models", () => {
    const sphereArea = Math.PI * 0.3 * 0.3;

    const steel = analyzeMarkerCable({
      label: "10mm Steel + 16 spheres",
      spanM: 500,
      altitudeM: 2200,
      ropeMassKgPerM: 0.4,
      ropeDiameterM: 0.01,
      ropeAxialStiffnessN: 4.78e6,
      ropeMblN: 69_800,
      pretensionN: 14_000,
      markerCount: 16,
      markerMassKg: 5.5,
      markerFrontalAreaM2: sphereArea,
      markerCd: 0.45,
      windSpeedMs: 25,
      towerExtensionM: 5
    });

    expect(steel.totalMassKg).toBeCloseTo(288.0, 1);
    expect(steel.stillSagParabolicM).toBeCloseTo(12.61, 2);
    expect(steel.parabolicErrorM).toBeLessThan(0.02);
    expect(steel.totalWindDragN).toBeCloseTo(2323, -1);
    expect(steel.gustHorizontalTensionN / 1000).toBeCloseTo(16.13, 2);
    expect(steel.blowoutAngleDeg).toBeCloseTo(39.4, 1);
    expect(steel.gustTowerMomentKNm).toBeCloseTo(80.7, 1);

    const uhmwpeSpinners = analyzeMarkerCable({
      label: "6mm UHMWPE + 16 spinners",
      spanM: 500,
      altitudeM: 2200,
      ropeMassKgPerM: 0.023,
      ropeDiameterM: 0.006,
      ropeAxialStiffnessN: 1.06e6,
      ropeMblN: 40_800,
      pretensionN: 6_000,
      markerCount: 16,
      markerMassKg: 0.6,
      markerFrontalAreaM2: 0.0375,
      markerCd: 0.8,
      windSpeedMs: 25,
      towerExtensionM: 5
    });

    expect(uhmwpeSpinners.totalMassKg).toBeCloseTo(21.1, 1);
    expect(uhmwpeSpinners.stillSagParabolicM).toBeCloseTo(2.16, 2);
    expect(uhmwpeSpinners.blowoutAngleDeg).toBeCloseTo(79.9, 1);
    expect(uhmwpeSpinners.gustTowerMomentKNm).toBeCloseTo(35.8, 1);
  });

  it("matches WSPS cable strength ratios and winter solar RF beacon sizing", () => {
    const c16 = compareRopeAgainstWsps(16);
    const c20 = compareRopeAgainstWsps(20);
    expect(c16.mblRatioVsWsps).toBeCloseTo(3.72, 2);
    expect(c20.mblRatioVsWsps).toBeCloseTo(5.82, 2);

    const solar = solarBeaconBudget({
      avgPowerW: 1.5,
      autonomyDays: 7,
      depthOfDischarge: 0.8,
      coldDerateFactor: 0.7,
      systemEfficiency: 0.85,
      winterPeakSunHours: 2.0
    });
    expect(solar.nominalBatteryWh).toBeCloseTo(529.4, 1);
    expect(solar.requiredPvWatts).toBeCloseTo(31.2, 1);
  });
});
