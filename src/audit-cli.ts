import {
  analyzeMarkerCable,
  closingTimeSeconds,
  compareRopeAgainstWsps,
  isaAtmosphere,
  solarBeaconBudget
} from "./physics.js";

function main(): void {
  const atm = isaAtmosphere(2200);
  console.log(
    `ISA @ 2200 m: T=${atm.temperatureC.toFixed(2)} C, P=${atm.pressurePa.toFixed(1)} Pa, rho=${atm.densityKgM3.toFixed(4)} kg/m^3`
  );

  console.log("\nClosing times (s):");
  for (const kt of [60, 80, 100, 135]) {
    console.log(
      `  ${kt} kt -> 50m=${closingTimeSeconds(50, kt).toFixed(2)}s, 100m=${closingTimeSeconds(100, kt).toFixed(2)}s, 800m=${closingTimeSeconds(800, kt).toFixed(2)}s, 1000m=${closingTimeSeconds(1000, kt).toFixed(2)}s`
    );
  }

  const sphereArea = Math.PI * 0.3 * 0.3;
  const configs = [
    {
      label: "10mm Steel + 16x 600mm Spheres",
      ropeMassKgPerM: 0.4,
      ropeDiameterM: 0.01,
      ropeAxialStiffnessN: 4.78e6,
      ropeMblN: 69_800,
      pretensionN: 14_000,
      markerMassKg: 5.5,
      markerFrontalAreaM2: sphereArea,
      markerCd: 0.45
    },
    {
      label: "10mm UHMWPE + 16x 600mm Spheres",
      ropeMassKgPerM: 0.061,
      ropeDiameterM: 0.01,
      ropeAxialStiffnessN: 2.82e6,
      ropeMblN: 105_000,
      pretensionN: 14_000,
      markerMassKg: 5.5,
      markerFrontalAreaM2: sphereArea,
      markerCd: 0.45
    },
    {
      label: "6mm UHMWPE + 16x 600mm Spheres",
      ropeMassKgPerM: 0.023,
      ropeDiameterM: 0.006,
      ropeAxialStiffnessN: 1.06e6,
      ropeMblN: 40_800,
      pretensionN: 6_000,
      markerMassKg: 5.5,
      markerFrontalAreaM2: sphereArea,
      markerCd: 0.45
    },
    {
      label: "6mm UHMWPE + 16x Reflective Spinners",
      ropeMassKgPerM: 0.023,
      ropeDiameterM: 0.006,
      ropeAxialStiffnessN: 1.06e6,
      ropeMblN: 40_800,
      pretensionN: 6_000,
      markerMassKg: 0.6,
      markerFrontalAreaM2: 0.0375,
      markerCd: 0.8
    }
  ];

  console.log("\nSecondary marker cable audit (L=500 m, V_wind=25 m/s, dh=5 m):");
  for (const cfg of configs) {
    const r = analyzeMarkerCable({
      ...cfg,
      spanM: 500,
      altitudeM: 2200,
      markerCount: 16,
      windSpeedMs: 25,
      towerExtensionM: 5
    });
    console.log(
      `  ${r.label}: mass=${r.totalMassKg.toFixed(1)}kg, sag0=${r.stillSagParabolicM.toFixed(2)}m (catErr=${(r.parabolicErrorM * 1000).toFixed(1)}mm), Fw=${r.totalWindDragN.toFixed(0)}N, H1=${(r.gustHorizontalTensionN / 1000).toFixed(2)}kN, SF=${r.gustSafetyFactor.toFixed(1)}, blowout=${r.blowoutAngleDeg.toFixed(1)}deg, swing=${r.gustLateralSwingM.toFixed(2)}m, dM=${r.stillTowerMomentKNm.toFixed(1)}->${r.gustTowerMomentKNm.toFixed(1)}kN*m`
    );
  }

  console.log("\nWSPS vs material ropeway steel cables:");
  for (const d of [16, 20, 24]) {
    const c = compareRopeAgainstWsps(d);
    console.log(
      `  ${c.ropeDiameterMm} mm -> MBL~${c.estimatedMblKN.toFixed(1)} kN (${c.mblRatioVsWsps.toFixed(2)}x WSPS), area=${c.areaRatioVsWsps.toFixed(2)}x`
    );
  }

  const solar = solarBeaconBudget({
    avgPowerW: 1.5,
    autonomyDays: 7,
    depthOfDischarge: 0.8,
    coldDerateFactor: 0.7,
    systemEfficiency: 0.85,
    winterPeakSunHours: 2.0
  });
  console.log(
    `\nSolar RF beacon (winter gorge): ${solar.nominalBatteryWh.toFixed(1)} Wh (${solar.nominalBatteryAh.toFixed(1)} Ah @ 12V), PV=${solar.requiredPvWatts.toFixed(1)} W`
  );
}

main();
