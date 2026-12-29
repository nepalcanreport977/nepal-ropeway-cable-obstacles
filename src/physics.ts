/**
 * Audited first-principles engineering models backing docs/MITIGATION_ANALYSIS.md.
 * Units are SI unless field names specify otherwise (e.g. knots, kN, Wh, deg).
 */

export const GRAVITY_MS2 = 9.80665;
export const KNOT_TO_MS = 1852 / 3600;

export interface IsaAtmosphere {
  altitudeM: number;
  temperatureK: number;
  temperatureC: number;
  pressurePa: number;
  densityKgM3: number;
  dynamicViscosityPaS: number;
}

export function isaAtmosphere(altitudeM: number): IsaAtmosphere {
  const t0 = 288.15;
  const p0 = 101_325;
  const lapse = 0.0065;
  const rAir = 287.058;

  const temperatureK = t0 - lapse * altitudeM;
  const exponent = GRAVITY_MS2 / (rAir * lapse);
  const pressurePa = p0 * Math.pow(temperatureK / t0, exponent);
  const densityKgM3 = pressurePa / (rAir * temperatureK);
  const dynamicViscosityPaS =
    (1.458e-6 * Math.pow(temperatureK, 1.5)) / (temperatureK + 110.4);

  return {
    altitudeM,
    temperatureK,
    temperatureC: temperatureK - 273.15,
    pressurePa,
    densityKgM3,
    dynamicViscosityPaS
  };
}

export function closingTimeSeconds(distanceM: number, speedKnots: number): number {
  const speedMs = speedKnots * KNOT_TO_MS;
  return distanceM / speedMs;
}

export interface MarkerCableInput {
  label: string;
  spanM: number;
  altitudeM: number;
  ropeMassKgPerM: number;
  ropeDiameterM: number;
  ropeAxialStiffnessN: number;
  ropeMblN: number;
  pretensionN: number;
  markerCount: number;
  markerMassKg: number;
  markerFrontalAreaM2: number;
  markerCd: number;
  ropeCd?: number;
  windSpeedMs: number;
  towerExtensionM: number;
}

export interface MarkerCableResult {
  label: string;
  totalMassKg: number;
  totalWeightN: number;
  stillSagParabolicM: number;
  stillSagCatenaryM: number;
  parabolicErrorM: number;
  markerDragN: number;
  cableDragN: number;
  totalWindDragN: number;
  gustHorizontalTensionN: number;
  gustSafetyFactor: number;
  blowoutAngleDeg: number;
  gustResultantSagM: number;
  gustVerticalSagM: number;
  gustLateralSwingM: number;
  stillTowerMomentKNm: number;
  gustTowerMomentKNm: number;
}

/**
 * Solves the parabolic elastic cable change-of-state cubic:
 *   H1^3 + B * H1^2 - C = 0
 * where B = (EA * q0^2 * L^2) / (24 * H0^2) - H0 and C = (EA * q1^2 * L^2) / 24.
 */
export function solveElasticTension(
  h0: number,
  q0: number,
  q1: number,
  ea: number,
  spanM: number
): number {
  const b = (ea * q0 * q0 * spanM * spanM) / (24 * h0 * h0) - h0;
  const c = (ea * q1 * q1 * spanM * spanM) / 24;

  let lo = h0;
  let hi = Math.max(h0 * 10, 200_000);
  for (let i = 0; i < 100; i++) {
    const mid = 0.5 * (lo + hi);
    const val = mid * mid * mid + b * mid * mid - c;
    if (val < 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

export function analyzeMarkerCable(input: MarkerCableInput): MarkerCableResult {
  const atm = isaAtmosphere(input.altitudeM);
  const ropeCd = input.ropeCd ?? 1.1;

  const totalMassKg =
    input.ropeMassKgPerM * input.spanM + input.markerCount * input.markerMassKg;
  const totalWeightN = totalMassKg * GRAVITY_MS2;
  const q0 = totalWeightN / input.spanM;

  const stillSagParabolicM =
    (q0 * input.spanM * input.spanM) / (8 * input.pretensionN);
  const a = input.pretensionN / q0;
  const stillSagCatenaryM = a * (Math.cosh(input.spanM / (2 * a)) - 1);

  const qDyn = 0.5 * atm.densityKgM3 * input.windSpeedMs * input.windSpeedMs;
  const markerDragN =
    input.markerCount * qDyn * input.markerCd * input.markerFrontalAreaM2;
  const cableDragN = qDyn * ropeCd * (input.spanM * input.ropeDiameterM);
  const totalWindDragN = markerDragN + cableDragN;

  const qw = totalWindDragN / input.spanM;
  const q1 = Math.hypot(q0, qw);

  const gustHorizontalTensionN = solveElasticTension(
    input.pretensionN,
    q0,
    q1,
    input.ropeAxialStiffnessN,
    input.spanM
  );
  const gustResultantSagM =
    (q1 * input.spanM * input.spanM) / (8 * gustHorizontalTensionN);

  const blowoutRad = Math.atan2(totalWindDragN, totalWeightN);
  const blowoutAngleDeg = (blowoutRad * 180) / Math.PI;
  const gustVerticalSagM = gustResultantSagM * Math.cos(blowoutRad);
  const gustLateralSwingM = gustResultantSagM * Math.sin(blowoutRad);

  return {
    label: input.label,
    totalMassKg,
    totalWeightN,
    stillSagParabolicM,
    stillSagCatenaryM,
    parabolicErrorM: stillSagCatenaryM - stillSagParabolicM,
    markerDragN,
    cableDragN,
    totalWindDragN,
    gustHorizontalTensionN,
    gustSafetyFactor: input.ropeMblN / gustHorizontalTensionN,
    blowoutAngleDeg,
    gustResultantSagM,
    gustVerticalSagM,
    gustLateralSwingM,
    stillTowerMomentKNm: (input.pretensionN * input.towerExtensionM) / 1000,
    gustTowerMomentKNm: (gustHorizontalTensionN * input.towerExtensionM) / 1000
  };
}

export interface SolarBeaconInput {
  avgPowerW: number;
  autonomyDays: number;
  depthOfDischarge: number;
  coldDerateFactor: number;
  systemEfficiency: number;
  winterPeakSunHours: number;
  pvDerateFactor?: number;
  rechargeMargin?: number;
  systemVoltageV?: number;
}

export interface SolarBeaconResult {
  dailyEnergyWh: number;
  autonomyEnergyWh: number;
  nominalBatteryWh: number;
  nominalBatteryAh: number;
  requiredPvWatts: number;
}

export function solarBeaconBudget(input: SolarBeaconInput): SolarBeaconResult {
  const pvDerate = input.pvDerateFactor ?? 0.75;
  const rechargeMargin = input.rechargeMargin ?? 1.3;
  const voltage = input.systemVoltageV ?? 12;

  const dailyEnergyWh = input.avgPowerW * 24;
  const autonomyEnergyWh = dailyEnergyWh * input.autonomyDays;
  const nominalBatteryWh =
    autonomyEnergyWh /
    (input.depthOfDischarge * input.coldDerateFactor * input.systemEfficiency);
  const requiredPvWatts =
    (dailyEnergyWh / (input.winterPeakSunHours * pvDerate)) * rechargeMargin;

  return {
    dailyEnergyWh,
    autonomyEnergyWh,
    nominalBatteryWh,
    nominalBatteryAh: nominalBatteryWh / voltage,
    requiredPvWatts
  };
}

export interface WspsComparison {
  ropeDiameterMm: number;
  estimatedMblKN: number;
  areaRatioVsWsps: number;
  mblRatioVsWsps: number;
}

/**
 * Compares 6x19 IWRC 1960 N/mm^2 haul ropes against the standard 3/8-in (9.525 mm,
 * ~48 kN MBL) helicopter WSPS qualification cable.
 */
export function compareRopeAgainstWsps(ropeDiameterMm: number): WspsComparison {
  const wspsDiameterMm = 9.525;
  const wspsMblKN = 48.0;
  const ref10mmMblKN = 69.8;

  const estimatedMblKN = ref10mmMblKN * Math.pow(ropeDiameterMm / 10, 2);
  return {
    ropeDiameterMm,
    estimatedMblKN,
    areaRatioVsWsps: Math.pow(ropeDiameterMm / wspsDiameterMm, 2),
    mblRatioVsWsps: estimatedMblKN / wspsMblKN
  };
}
