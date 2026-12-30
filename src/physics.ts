/**
 * Audited first-principles engineering models backing docs/MITIGATION_ANALYSIS.md
 * and the interactive Phase 2b Engineering Audit Sandbox.
 *
 * Includes:
 *  - ISA 1976 atmosphere with non-ISA temperature deviation, density altitude & Sutherland viscosity
 *  - Blade-element & Glauert momentum rotor aerodynamics (blade skin-friction drag Cd0(Re, Ct/sigma),
 *    induced power, fuselage parasite drag, tail-rotor/drivetrain loss, turboshaft density lapse,
 *    crosswind crabbing, and gust turbulence)
 *  - Reynolds-dependent fluid drag, elastic parabolic change-of-state cubic, natural modal frequencies,
 *    Karman vortex shedding (Strouhal), Scruton mass-damping, and multi-axis cable wobble dynamics
 *  - Full 2-wire swept-volume & post-strike ballistic fall encounter analyzer (single & double collisions)
 *
 * Units are SI unless field names specify otherwise (e.g. knots, kN, kW, Wh, deg).
 */

import type { HelicopterSpec } from "./helicopters.js";

export const GRAVITY_MS2 = 9.80665;
export const KNOT_TO_MS = 1852 / 3600;
export const ISA_SEA_LEVEL_DENSITY_KGM3 = 1.225;

const HELI_POWER_ANCHOR_CACHE = new Map<string, { pAvailSlKw: number; lapseAlpha: number }>();

export interface IsaAtmosphere {
  altitudeM: number;
  tempOffsetC: number;
  temperatureK: number;
  temperatureC: number;
  pressurePa: number;
  densityKgM3: number;
  densityRatioSigma: number;
  densityAltitudeM: number;
  dynamicViscosityPaS: number;
}

/**
 * International Standard Atmosphere (ISA 1976) with optional non-ISA temperature
 * deviation (tempOffsetC) and Sutherland dynamic air viscosity.
 */
export function isaAtmosphere(altitudeM: number, tempOffsetC = 0): IsaAtmosphere {
  const t0 = 288.15;
  const p0 = 101_325;
  const lapse = 0.0065;
  const rAir = 287.058;

  const clampedAlt = Math.max(-500, Math.min(11_000, altitudeM));
  const tIsaK = t0 - lapse * clampedAlt;
  const temperatureK = Math.max(180, tIsaK + tempOffsetC);
  const exponent = GRAVITY_MS2 / (rAir * lapse);
  const pressurePa = p0 * Math.pow(tIsaK / t0, exponent);
  const densityKgM3 = pressurePa / (rAir * temperatureK);
  const densityRatioSigma = densityKgM3 / ISA_SEA_LEVEL_DENSITY_KGM3;

  const densityExp = exponent - 1;
  const densityAltitudeM =
    (t0 / lapse) * (1 - Math.pow(Math.max(0.05, densityRatioSigma), 1 / densityExp));

  const dynamicViscosityPaS =
    (1.458e-6 * Math.pow(temperatureK, 1.5)) / (temperatureK + 110.4);

  return {
    altitudeM: clampedAlt,
    tempOffsetC,
    temperatureK,
    temperatureC: temperatureK - 273.15,
    pressurePa,
    densityKgM3,
    densityRatioSigma,
    densityAltitudeM,
    dynamicViscosityPaS
  };
}

/**
 * Reynolds-dependent drag coefficient Cd(Re) for helical stranded wire rope / braided cable.
 * Helical strand roughness shifts boundary-layer transition earlier than a smooth cylinder
 * without plunging to smooth-cylinder 0.30 values.
 */
export function reynoldsCylinderDragCd(re: number): number {
  if (!Number.isFinite(re) || re <= 1e-3) return 1.1;
  if (re < 100) return 1.45 - 0.25 * (re / 100);
  if (re < 8e4) return 1.18;
  if (re < 3e5) {
    const t = (re - 8e4) / 2.2e5;
    return 1.18 - 0.2 * 0.5 * (1 - Math.cos(Math.PI * t));
  }
  return 1.02;
}

/**
 * Reynolds-dependent drag coefficient Cd(Re) for flanged 600 mm aviation marker spheres.
 */
export function reynoldsSphereDragCd(re: number): number {
  if (!Number.isFinite(re) || re <= 1e-3) return 0.45;
  if (re < 2.2e5) return 0.47;
  if (re < 4.2e5) {
    const t = (re - 2.2e5) / 2.0e5;
    return 0.47 - 0.09 * 0.5 * (1 - Math.cos(Math.PI * t));
  }
  return 0.38;
}

export function closingTimeSeconds(distanceM: number, speedKnots: number): number {
  const speedMs = speedKnots * KNOT_TO_MS;
  return distanceM / speedMs;
}

export interface RotorAerodynamicsBreakdown {
  /** 75%-span main rotor blade Reynolds number (rho * 0.75 * Omega * R * c / mu) */
  reynoldsBlade: number;
  /** Effective blade airfoil profile drag coefficient Cd0 including skin-friction Re & stall drag rise */
  bladeCd0: number;
  /** Rotor solidity sigma_r = (N_b * c) / (pi * R) */
  solidity: number;
  /** Non-dimensional blade loading Ct / sigma_r */
  bladeLoadingCtSigma: number;
  /** Advance ratio mu = V_tas / (Omega * R) */
  advanceRatioMu: number;
  /** Glauert forward-flight induced power Pi (kW) */
  inducedPowerKw: number;
  /** Rotor blade profile drag (airfoil skin friction + stall) power P0 (kW) */
  bladeFrictionPowerKw: number;
  /** Fuselage parasite drag power Pp = 0.5 * rho * V_tas^3 * f_e (kW) */
  parasiteDragPowerKw: number;
  /** Tail rotor + transmission/accessory power loss (kW) */
  tailRotorPowerKw: number;
  /** Total level-flight power required (kW) */
  totalPowerRequiredKw: number;
  /** Density-altitude & OAT derated turboshaft shaft power available (kW) */
  availablePowerKw: number;
  /** Excess climb power available (kW) */
  excessPowerKw: number;
  /** Crosswind crab angle into wind to hold valley track (deg, signed by crosswind) */
  crabAngleDeg: number;
  /** Crosswind crab angle in radians */
  crabAngleRad: number;
  /** Normalized mountain gust turbulence intensity (0..1) */
  turbulenceIntensity: number;
}

export interface HelicopterClimbInput {
  helicopter: HelicopterSpec;
  altitudeM: number;
  tempOffsetC: number;
  indicatedAirspeedKt: number;
  /** Positive = tailwind pushing helicopter faster toward cable; negative = headwind (m/s) */
  alongTrackWindMs: number;
  /** Signed crosswind perpendicular to flight track (m/s); induces crabbing & turbulence */
  crosswindMs?: number;
  /** Positive = valley downdraft/sink subtracting from climb rate (m/s) */
  downdraftMs: number;
  /** Operating gross weight as fraction of MTOW (0.65..1.00) */
  weightFraction?: number;
  /** Detection distance ahead of wire (fog visibility or EFB alert radius, m) */
  detectionDistanceM: number;
  /** Pilot recognition + collective thrust buildup latency (s) */
  reactionTimeSec?: number;
  /** Required vertical climb gain above approach height to clear wire + rotor margin (m) */
  requiredClearanceM?: number;
}

export interface HelicopterClimbResult {
  densityAltitudeM: number;
  airDensityKgM3: number;
  densityRatioSigma: number;
  oatC: number;
  trueAirspeedKt: number;
  groundSpeedKt: number;
  groundSpeedMs: number;
  stillAirRocMs: number;
  netRocMs: number;
  netRocFpm: number;
  closingTimeSec: number;
  availableClimbSec: number;
  achievableClimbM: number;
  requiredClearanceM: number;
  clearanceMarginM: number;
  climbGradientDeg: number;
  willStrike: boolean;
  limitingFactor: string;
  aero: RotorAerodynamicsBreakdown;
}

interface PowerRequiredSnapshot {
  reynoldsBlade: number;
  bladeCd0: number;
  solidity: number;
  bladeLoadingCtSigma: number;
  advanceRatioMu: number;
  inducedPowerKw: number;
  bladeFrictionPowerKw: number;
  parasiteDragPowerKw: number;
  tailRotorPowerKw: number;
  totalPowerRequiredKw: number;
  weightN: number;
  atm: IsaAtmosphere;
}

function computeRotorPowerRequired(
  heli: HelicopterSpec,
  altitudeM: number,
  tempOffsetC: number,
  tasMs: number,
  weightFraction: number
): PowerRequiredSnapshot {
  const atm = isaAtmosphere(altitudeM, tempOffsetC);
  const radiusM = heli.rotorDiameterM / 2;
  const discAreaM2 = Math.PI * radiusM * radiusM;
  const solidity = (heli.mainBlades * heli.bladeChordM) / (Math.PI * radiusM);
  const weightN = heli.mtowKg * weightFraction * GRAVITY_MS2;
  const vTip = heli.rotorTipSpeedMs;
  const advanceRatioMu = tasMs / vTip;

  // Blade 75%-span Reynolds number & turbulent flat-plate skin-friction scaling
  const reynoldsBlade = (atm.densityKgM3 * (0.75 * vTip) * heli.bladeChordM) / atm.dynamicViscosityPaS;
  const cd0Skin = heli.bladeCd0Ref * Math.pow(3.5e6 / Math.max(2e5, reynoldsBlade), 0.16);

  // Blade loading Ct / sigma -> retreating-blade stall drag rise in thin mountain air
  const ct = weightN / (atm.densityKgM3 * discAreaM2 * vTip * vTip);
  const bladeLoadingCtSigma = ct / solidity;
  const stallExcess = Math.max(0, bladeLoadingCtSigma - 0.065);
  const stallFactor = 1 + 38 * stallExcess * stallExcess * (1 + 2.5 * advanceRatioMu);
  const bladeCd0 = cd0Skin * stallFactor;

  // 1. Induced power (Glauert forward-flight momentum theory, tip-loss kappa = 1.15)
  const vh = Math.sqrt(weightN / (2 * atm.densityKgM3 * discAreaM2));
  const vi = Math.sqrt(0.5 * (-tasMs * tasMs + Math.sqrt(Math.pow(tasMs, 4) + 4 * Math.pow(vh, 4))));
  const inducedPowerW = 1.15 * weightN * vi;

  // 2. Rotor blade profile drag (airfoil skin friction + stall drag) power
  const bladeFrictionPowerW =
    0.125 *
    atm.densityKgM3 *
    solidity *
    discAreaM2 *
    bladeCd0 *
    Math.pow(vTip, 3) *
    (1 + 4.65 * advanceRatioMu * advanceRatioMu);

  // 3. Fuselage parasite drag power
  const parasiteDragPowerW =
    0.5 * atm.densityKgM3 * Math.pow(tasMs, 3) * heli.flatPlateDragAreaM2;

  // 4. Tail rotor + transmission/accessory power loss (Fenestron unloads slightly in cruise)
  const tailFrac = heli.tailType === "fenestron" ? 0.09 : 0.11;
  const tailRotorPowerW = tailFrac * (inducedPowerW + bladeFrictionPowerW);

  return {
    reynoldsBlade,
    bladeCd0,
    solidity,
    bladeLoadingCtSigma,
    advanceRatioMu,
    inducedPowerKw: inducedPowerW / 1000,
    bladeFrictionPowerKw: bladeFrictionPowerW / 1000,
    parasiteDragPowerKw: parasiteDragPowerW / 1000,
    tailRotorPowerKw: tailRotorPowerW / 1000,
    totalPowerRequiredKw:
      (inducedPowerW + bladeFrictionPowerW + parasiteDragPowerW + tailRotorPowerW) / 1000,
    weightN,
    atm
  };
}

/**
 * First-principles helicopter climb & obstacle-clearance model combining:
 *  - Blade-element profile drag (blade skin friction Cd0(Re_blade, Ct/sigma))
 *  - Glauert forward-flight induced power & fuselage parasite drag
 *  - Turboshaft density-altitude & hot-OAT power lapse anchored to OEM SL ROC & service ceiling
 *  - True airspeed expansion in thin mountain air (TAS = IAS / sqrt(sigma))
 *  - Crosswind crab angle & valley headwind/tailwind groundspeed triangle
 *  - Lee-side mountain downdraft subtracting directly from vertical climb rate
 */
export function analyzeHelicopterClimb(
  input: HelicopterClimbInput
): HelicopterClimbResult {
  const heli = input.helicopter;
  const weightFrac = Math.max(0.65, Math.min(1.0, input.weightFraction ?? 0.9));
  const reactionSec = Math.max(0.5, input.reactionTimeSec ?? 2.0);
  const requiredClearanceM = Math.max(5, input.requiredClearanceM ?? 25);
  const crosswindMs = input.crosswindMs ?? 0;
  const climbEta = 0.86;

  // Memoized OEM Sea-Level Vy (65 kt) & Service Ceiling (100 fpm) available-power anchor
  const anchorKey = `${heli.id}:${heli.mtowKg}:${heli.seaLevelRocMs}:${heli.serviceCeilingM}`;
  let anchor = HELI_POWER_ANCHOR_CACHE.get(anchorKey);
  if (!anchor) {
    const vySlMs = 65 * KNOT_TO_MS;
    const refSl = computeRotorPowerRequired(heli, 0, 0, vySlMs, 1.0);
    const pAvailSlKw =
      refSl.totalPowerRequiredKw + (heli.seaLevelRocMs * refSl.weightN) / (1000 * climbEta);

    const atmCeil = isaAtmosphere(heli.serviceCeilingM, 0);
    const vyCeilTasMs = vySlMs / Math.sqrt(Math.max(0.25, atmCeil.densityRatioSigma));
    const refCeil = computeRotorPowerRequired(heli, heli.serviceCeilingM, 0, vyCeilTasMs, 1.0);
    const pAvailCeilKw =
      refCeil.totalPowerRequiredKw + (0.508 * refCeil.weightN) / (1000 * climbEta);

    const powerRatio = Math.max(0.12, Math.min(0.95, pAvailCeilKw / Math.max(1, pAvailSlKw)));
    const lapseAlpha =
      Math.log(powerRatio) / Math.log(Math.max(0.2, atmCeil.densityRatioSigma));
    anchor = { pAvailSlKw, lapseAlpha };
    HELI_POWER_ANCHOR_CACHE.set(anchorKey, anchor);
  }
  const { pAvailSlKw, lapseAlpha } = anchor;

  // Evaluate actual flight atmosphere, TAS, crosswind crabbing & groundspeed
  const atm = isaAtmosphere(input.altitudeM, input.tempOffsetC);
  const iasMs = Math.max(10, input.indicatedAirspeedKt * KNOT_TO_MS);
  const tasMs = iasMs / Math.sqrt(Math.max(0.25, atm.densityRatioSigma));

  const crabSin = Math.max(-0.55, Math.min(0.55, crosswindMs / Math.max(8, tasMs)));
  const crabAngleRad = Math.asin(crabSin);
  const crabAngleDeg = (crabAngleRad * 180) / Math.PI;
  const groundSpeedMs = Math.max(8, tasMs * Math.cos(crabAngleRad) + input.alongTrackWindMs);

  const now = computeRotorPowerRequired(heli, input.altitudeM, input.tempOffsetC, tasMs, weightFrac);
  const hotTotFactor = 1 - Math.max(0, input.tempOffsetC) * 0.0025;
  const availablePowerKw = Math.min(
    pAvailSlKw,
    pAvailSlKw * Math.pow(atm.densityRatioSigma, lapseAlpha) * hotTotFactor
  );
  const excessPowerKw = availablePowerKw - now.totalPowerRequiredKw;
  const stillAirRocMs = (excessPowerKw * 1000 * climbEta) / now.weightN;
  const netRocMs = stillAirRocMs - input.downdraftMs;

  const closingTimeSec = Math.max(0.1, input.detectionDistanceM / groundSpeedMs);
  const availableClimbSec = Math.max(0, closingTimeSec - reactionSec);
  const achievableClimbM = netRocMs * availableClimbSec;
  const clearanceMarginM = achievableClimbM - requiredClearanceM;
  const climbGradientDeg = (Math.atan2(netRocMs, groundSpeedMs) * 180) / Math.PI;

  const turbulenceIntensity = Math.min(
    1,
    (Math.abs(crosswindMs) / 35) * 0.65 + (Math.max(0, input.downdraftMs) / 6) * 0.35
  );

  const willStrike =
    closingTimeSec <= reactionSec ||
    netRocMs <= 0 ||
    achievableClimbM < requiredClearanceM;

  let limitingFactor = "Sufficient climb margin";
  if (closingTimeSec <= reactionSec) {
    limitingFactor = `Closing time (${closingTimeSec.toFixed(2)} s) is inside ${reactionSec.toFixed(1)} s pilot reaction window`;
  } else if (stillAirRocMs < 0.6) {
    limitingFactor = `Thin air (${Math.round(atm.densityAltitudeM)} m DA) + blade/parasite drag leaves only ${stillAirRocMs.toFixed(1)} m/s climb`;
  } else if (netRocMs <= 0) {
    limitingFactor = `Downdraft (${input.downdraftMs.toFixed(1)} m/s) exceeds climb rate (${stillAirRocMs.toFixed(1)} m/s)`;
  } else if (willStrike) {
    limitingFactor = `Can climb only ${achievableClimbM.toFixed(1)} m before wire (need ${requiredClearanceM} m)`;
  }

  return {
    densityAltitudeM: atm.densityAltitudeM,
    airDensityKgM3: atm.densityKgM3,
    densityRatioSigma: atm.densityRatioSigma,
    oatC: atm.temperatureC,
    trueAirspeedKt: tasMs / KNOT_TO_MS,
    groundSpeedKt: groundSpeedMs / KNOT_TO_MS,
    groundSpeedMs,
    stillAirRocMs,
    netRocMs,
    netRocFpm: netRocMs * 196.8504,
    closingTimeSec,
    availableClimbSec,
    achievableClimbM,
    requiredClearanceM,
    clearanceMarginM,
    climbGradientDeg,
    willStrike,
    limitingFactor,
    aero: {
      reynoldsBlade: now.reynoldsBlade,
      bladeCd0: now.bladeCd0,
      solidity: now.solidity,
      bladeLoadingCtSigma: now.bladeLoadingCtSigma,
      advanceRatioMu: now.advanceRatioMu,
      inducedPowerKw: now.inducedPowerKw,
      bladeFrictionPowerKw: now.bladeFrictionPowerKw,
      parasiteDragPowerKw: now.parasiteDragPowerKw,
      tailRotorPowerKw: now.tailRotorPowerKw,
      totalPowerRequiredKw: now.totalPowerRequiredKw,
      availablePowerKw,
      excessPowerKw,
      crabAngleDeg,
      crabAngleRad,
      turbulenceIntensity
    }
  };
}

export interface CableAeroelasticDynamics {
  /** Flow Reynolds number around cable diameter (rho * V * D / mu) */
  reynoldsNumber: number;
  /** Reynolds-dependent stranded-cable drag coefficient Cd(Re) */
  dragCdReynolds: number;
  /** Fundamental elastic cable natural frequency f1 = (1/2L)*sqrt(H1 / m_eff) (Hz) */
  naturalFreq1Hz: number;
  /** Second anti-symmetric S-wave natural frequency f2 = 2*f1 (Hz) */
  naturalFreq2Hz: number;
  /** Karman vortex shedding Strouhal frequency fs = 0.20 * V / D (Hz) */
  strouhalVortexHz: number;
  /** Scruton mass-damping parameter Sc = 2 * m_eff * zeta_s / (rho * D^2) */
  scrutonNumber: number;
  /** Peak unsteady horizontal sideways gust-buffeting amplitude +-dy (m) */
  gustLateralAmpM: number;
  /** Peak unsteady vertical up-down VIV + gust/galloping amplitude +-dz (m) */
  gustVerticalAmpM: number;
  /** Peak 2nd-harmonic S-wave anti-symmetric wobble amplitude along half-spans (m) */
  mode2WaveAmpM: number;
  /** Combined structural + aerodynamic viscous damping ratio zeta_total */
  dampingRatio: number;
}

/**
 * Computes fluid-dynamic Reynolds drag, Karman vortex shedding frequency,
 * natural elastic cable modes, Scruton damping, and multi-axis gust wobble amplitudes.
 */
export function analyzeCableAeroelastics(params: {
  spanM: number;
  ropeDiameterM: number;
  effectiveMassKgPerM: number;
  gustTensionN: number;
  staticLateralSwingM: number;
  windSpeedMs: number;
  airDensityKgM3: number;
  dynamicViscosityPaS: number;
  structuralDamping?: number;
  downdraftMs?: number;
}): CableAeroelasticDynamics {
  const span = Math.max(50, params.spanM);
  const d = Math.max(0.003, params.ropeDiameterM);
  const mEff = Math.max(0.015, params.effectiveMassKgPerM);
  const v = Math.max(0, params.windSpeedMs);
  const rho = Math.max(0.2, params.airDensityKgM3);
  const mu = Math.max(1e-6, params.dynamicViscosityPaS);
  const zetaS = params.structuralDamping ?? 0.01;
  const down = Math.max(0, params.downdraftMs ?? 0);

  const reynoldsNumber = (rho * v * d) / mu;
  const dragCdReynolds = reynoldsCylinderDragCd(reynoldsNumber);
  const naturalFreq1Hz = (1 / (2 * span)) * Math.sqrt(Math.max(100, params.gustTensionN) / mEff);
  const naturalFreq2Hz = 2 * naturalFreq1Hz;
  const strouhalVortexHz = v > 0.1 ? (0.2 * v) / d : 0;
  const scrutonNumber = (2 * mEff * zetaS) / (rho * d * d);

  const omega1 = Math.max(0.1, 2 * Math.PI * naturalFreq1Hz);
  const zetaAero = (rho * dragCdReynolds * d * v) / (2 * mEff * omega1);
  const dampingRatio = Math.min(0.65, zetaS + zetaAero);

  const windFrac = v / 25;
  const absSwing = Math.abs(params.staticLateralSwingM);
  const gustLateralAmpM =
    v < 0.5
      ? 0
      : Math.min(
          3.8,
          0.16 * absSwing + (0.34 / Math.sqrt(Math.max(0.04, mEff))) * windFrac
        );

  // Karman VIV + turbulent lift/galloping + downdraft heave
  const vivAmpM = v < 1.0 ? 0 : Math.min(0.75, (1.4 * d) / Math.max(0.08, 0.06 + 0.015 * scrutonNumber));
  const gustLiftM = v < 0.5 ? 0 : 0.085 * absSwing + (down / 6) * (0.22 / Math.sqrt(Math.max(0.06, mEff)));
  const gustVerticalAmpM = Math.min(2.4, vivAmpM + gustLiftM);
  const mode2WaveAmpM = Math.min(1.6, 0.42 * gustLateralAmpM + 0.25 * gustVerticalAmpM);

  return {
    reynoldsNumber,
    dragCdReynolds,
    naturalFreq1Hz,
    naturalFreq2Hz,
    strouhalVortexHz,
    scrutonNumber,
    gustLateralAmpM,
    gustVerticalAmpM,
    mode2WaveAmpM,
    dampingRatio
  };
}

export interface MarkerCableInput {
  label: string;
  spanM: number;
  altitudeM: number;
  /** Signed anchor elevation difference Elev_B - Elev_A (m). Default 0 (level span). */
  elevationDiffM?: number;
  tempOffsetC?: number;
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
  /** Optional: use Reynolds-dependent Cd(Re) instead of fixed conservative Cd (default false for audited paper parity) */
  useReynoldsDrag?: boolean;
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
  /** True 3D inclined chord length sqrt(L_h^2 + dH^2) (m) */
  chordLengthM: number;
  /** Signed span inclination angle atan(dH / L_h) (deg) */
  slopeAngleDeg: number;
  /** Peak resultant axial tension at the HIGHER bank anchor under wind gust (N) */
  gustUpperTensionN: number;
  /** Resultant axial tension at the LOWER bank anchor under wind gust (N) */
  gustLowerTensionN: number;
  /** Overturning moment on the higher-bank mast extension under inclined wind gust (kN*m) */
  upperTowerMomentKNm: number;
  aeroelastics: CableAeroelasticDynamics;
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
  spanM: number,
  cosAlpha = 1
): number {
  // Inclined elastic parabolic change-of-state (Irvine): geometric stiffness scales with cos^3(alpha)
  const cos3 = cosAlpha * cosAlpha * cosAlpha;
  const b = (ea * q0 * q0 * spanM * spanM * cos3) / (24 * h0 * h0) - h0;
  const c = (ea * q1 * q1 * spanM * spanM * cos3) / 24;

  let lo = q1 < q0 ? Math.max(1, h0 * 0.5) : h0;
  let hi = Math.max(h0 * 10, 200_000);
  while (hi * hi * hi + b * hi * hi - c < 0 && hi < 1e12) {
    hi *= 2;
  }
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
  const atm = isaAtmosphere(input.altitudeM, input.tempOffsetC ?? 0);
  const deltaH = input.elevationDiffM ?? 0;
  const chordLengthM = Math.hypot(input.spanM, deltaH);
  const cosAlpha = input.spanM / Math.max(1, chordLengthM);
  const tanAbsAlpha = Math.abs(deltaH) / Math.max(1, input.spanM);
  const slopeAngleDeg = (Math.atan2(deltaH, input.spanM) * 180) / Math.PI;

  const reCable = (atm.densityKgM3 * input.windSpeedMs * input.ropeDiameterM) / atm.dynamicViscosityPaS;
  const reMarker = (atm.densityKgM3 * input.windSpeedMs * 0.6) / atm.dynamicViscosityPaS;
  const ropeCd = input.useReynoldsDrag ? reynoldsCylinderDragCd(reCable) : (input.ropeCd ?? 1.1);
  const markerCd =
    input.useReynoldsDrag && input.markerCd <= 0.55
      ? reynoldsSphereDragCd(reMarker)
      : input.markerCd;

  const totalMassKg =
    input.ropeMassKgPerM * chordLengthM + input.markerCount * input.markerMassKg;
  const totalWeightN = totalMassKg * GRAVITY_MS2;
  const q0 = totalWeightN / input.spanM;

  const stillSagParabolicM =
    (q0 * input.spanM * input.spanM) / (8 * input.pretensionN);
  const a = input.pretensionN / q0;
  const stillSagCatenaryM = a * (Math.cosh(input.spanM / (2 * a)) - 1);

  const qDyn = 0.5 * atm.densityKgM3 * input.windSpeedMs * input.windSpeedMs;
  const markerDragN =
    input.markerCount * qDyn * markerCd * input.markerFrontalAreaM2;
  const cableDragN = qDyn * ropeCd * (chordLengthM * input.ropeDiameterM);
  const totalWindDragN = markerDragN + cableDragN;

  const qw = totalWindDragN / input.spanM;
  const q1 = Math.hypot(q0, qw);

  const gustHorizontalTensionN = solveElasticTension(
    input.pretensionN,
    q0,
    q1,
    input.ropeAxialStiffnessN,
    input.spanM,
    cosAlpha
  );
  const gustResultantSagM =
    (q1 * input.spanM * input.spanM) / (8 * gustHorizontalTensionN);

  const blowoutRad = Math.atan2(totalWindDragN, totalWeightN);
  const blowoutAngleDeg = (blowoutRad * 180) / Math.PI;
  const gustVerticalSagM = gustResultantSagM * Math.cos(blowoutRad);
  const gustLateralSwingM = gustResultantSagM * Math.sin(blowoutRad);

  const vHighN = gustHorizontalTensionN * tanAbsAlpha + totalWeightN / 2;
  const vLowN = Math.abs(gustHorizontalTensionN * tanAbsAlpha - totalWeightN / 2);
  const fWindEndN = totalWindDragN / 2;
  const gustUpperTensionN = Math.hypot(gustHorizontalTensionN, vHighN, fWindEndN);
  const gustLowerTensionN = Math.hypot(gustHorizontalTensionN, vLowN, fWindEndN);
  const governingTensionN = Math.abs(deltaH) > 0.01 ? gustUpperTensionN : gustHorizontalTensionN;
  const upperTowerMomentKNm =
    (Math.hypot(gustHorizontalTensionN, fWindEndN) * input.towerExtensionM) / 1000;

  const isSteel = input.ropeMassKgPerM >= 0.2;
  const aeroelastics = analyzeCableAeroelastics({
    spanM: chordLengthM,
    ropeDiameterM: input.ropeDiameterM,
    effectiveMassKgPerM: totalMassKg / chordLengthM,
    gustTensionN: gustUpperTensionN,
    staticLateralSwingM: gustLateralSwingM,
    windSpeedMs: input.windSpeedMs,
    airDensityKgM3: atm.densityKgM3,
    dynamicViscosityPaS: atm.dynamicViscosityPaS,
    structuralDamping: isSteel ? 0.008 : 0.015
  });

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
    gustSafetyFactor: input.ropeMblN / governingTensionN,
    blowoutAngleDeg,
    gustResultantSagM,
    gustVerticalSagM,
    gustLateralSwingM,
    stillTowerMomentKNm: (input.pretensionN * input.towerExtensionM) / 1000,
    gustTowerMomentKNm: (gustHorizontalTensionN * input.towerExtensionM) / 1000,
    chordLengthM,
    slopeAngleDeg,
    gustUpperTensionN,
    gustLowerTensionN,
    upperTowerMomentKNm,
    aeroelastics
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

export type TwoWireOutcome =
  | "clear"
  | "near_miss"
  | "duck_under_hazard"
  | "sink_below_wire_hazard"
  | "strike_haul_only"
  | "strike_marker_only"
  | "double_strike_climb_then_fall"
  | "double_strike_haul_then_marker_fall"
  | "double_strike_simultaneous";

export type WireTargetName = "haul" | "marker" | "both";
export type HitPartName = "rotor_disc" | "fuselage_mast";

export interface TwoWireGeometry {
  haulY: number;
  haulZ: number;
  haulVerticalSagM: number;
  haulLateralSwingM: number;
  haulUpperTensionN: number;
  haulLowerTensionN: number;
  elevationDiffM: number;
  chordLengthM: number;
  slopeAngleDeg: number;
  haulAero: CableAeroelasticDynamics;
  showMarkerCable: boolean;
  markerY: number;
  markerZ: number;
  markerSagsBelowHaul: boolean;
  markerAero: CableAeroelasticDynamics | null;
}

export interface WireImpactEvent {
  wire: WireTargetName;
  part: HitPartName;
  cgY: number;
  cgZ: number;
  contactY: number;
  contactZ: number;
}

export interface SecondaryFallImpact {
  wire: "haul" | "marker";
  contactY: number;
  contactZ: number;
  delaySec: number;
  fallSpeedMs: number;
}

export interface TwoWireEncounterInput {
  helicopter: HelicopterSpec;
  altitudeM: number;
  tempOffsetC: number;
  indicatedAirspeedKt: number;
  alongTrackWindMs: number;
  downdraftMs: number;
  weightFraction?: number;
  detectionDistanceM: number;
  reactionTimeSec?: number;
  spanM: number;
  /** Signed anchor elevation difference Elev_B - Elev_A (m). Default 0 (level span). */
  elevationDiffM?: number;
  windSpeedMs: number;
  /** +1 = crosswind blows Left->Right (away from approaching helicopter); -1 = blows Right->Left (toward helicopter) */
  windDirSign: 1 | -1;
  ropeDiameterMm: number;
  towerExtensionM: number;
  showMarkerCable: boolean;
  markerVerticalSagM?: number;
  markerLateralSwingM?: number;
  markerAero?: CableAeroelasticDynamics;
  approachAltOffsetM?: number;
  safeMarginM?: number;
}

export interface TwoWireEncounterResult {
  climb: HelicopterClimbResult;
  wires: TwoWireGeometry;
  outcome: TwoWireOutcome;
  willStrike: boolean;
  isDoubleStrike: boolean;
  firstHit: WireImpactEvent | null;
  secondHit: SecondaryFallImpact | null;
  clearHaulM: number;
  clearMarkerM: number | null;
  minClearanceM: number;
  yClimbStartM: number;
  summaryHeadline: string;
  summaryDetail: string;
}

/**
 * Computes mid-span relative geometry (Y along-valley, Z vertical) AND aeroelastic
 * fluid dynamics (Reynolds drag, natural modes, Karman vortex shedding, multi-axis wobble)
 * for BOTH the lower load-bearing steel haul rope and the optional upper marker wire.
 */
export function computeTwoWireGeometry(params: {
  spanM: number;
  altitudeM: number;
  elevationDiffM?: number;
  tempOffsetC?: number;
  windSpeedMs: number;
  windDirSign: 1 | -1;
  downdraftMs?: number;
  ropeDiameterMm: number;
  towerExtensionM: number;
  showMarkerCable: boolean;
  markerVerticalSagM?: number;
  markerLateralSwingM?: number;
  markerAero?: CableAeroelasticDynamics;
}): TwoWireGeometry {
  const span = Math.max(50, params.spanM);
  const elevationDiffM = params.elevationDiffM ?? 0;
  const chordLengthM = Math.hypot(span, elevationDiffM);
  const cosAlpha = span / Math.max(1, chordLengthM);
  const tanAbsAlpha = Math.abs(elevationDiffM) / span;
  const slopeAngleDeg = (Math.atan2(elevationDiffM, span) * 180) / Math.PI;

  const ropeDiaMm = Math.max(8, params.ropeDiameterMm);
  const atm = isaAtmosphere(params.altitudeM, params.tempOffsetC ?? 0);

  const dM = ropeDiaMm / 1000;
  const scaleSq = Math.pow(ropeDiaMm / 10, 2);
  const massPerM = 0.4 * scaleSq;
  const mblN = 69_800 * scaleSq;
  const ea = 4.78e6 * scaleSq;
  const totalWeightN = massPerM * chordLengthM * GRAVITY_MS2;
  const q0 = totalWeightN / span;
  const h0 = Math.max(mblN * 0.14, (q0 * span * span) / (8 * Math.max(4, 0.045 * span)));

  const reHaul = (atm.densityKgM3 * params.windSpeedMs * dM) / atm.dynamicViscosityPaS;
  const cdHaul = reynoldsCylinderDragCd(reHaul);
  const qDyn = 0.5 * atm.densityKgM3 * params.windSpeedMs * params.windSpeedMs;
  const dragN = qDyn * cdHaul * (chordLengthM * dM);
  const q1 = Math.hypot(q0, dragN / span);
  const h1 = solveElasticTension(h0, q0, q1, ea, span, cosAlpha);
  const rSag = (q1 * span * span) / (8 * h1);
  const blowRad = Math.atan2(dragN, totalWeightN);

  const haulVerticalSagM = rSag * Math.cos(blowRad);
  const haulLateralSwingM = rSag * Math.sin(blowRad) * params.windDirSign;

  const vHighN = h1 * tanAbsAlpha + totalWeightN / 2;
  const vLowN = Math.abs(h1 * tanAbsAlpha - totalWeightN / 2);
  const haulUpperTensionN = Math.hypot(h1, vHighN, dragN / 2);
  const haulLowerTensionN = Math.hypot(h1, vLowN, dragN / 2);

  const haulAero = analyzeCableAeroelastics({
    spanM: chordLengthM,
    ropeDiameterM: dM,
    effectiveMassKgPerM: massPerM,
    gustTensionN: haulUpperTensionN,
    staticLateralSwingM: haulLateralSwingM,
    windSpeedMs: params.windSpeedMs,
    airDensityKgM3: atm.densityKgM3,
    dynamicViscosityPaS: atm.dynamicViscosityPaS,
    structuralDamping: 0.008,
    downdraftMs: params.downdraftMs
  });

  if (!params.showMarkerCable) {
    return {
      haulY: 0,
      haulZ: 0,
      haulVerticalSagM,
      haulLateralSwingM,
      haulUpperTensionN,
      haulLowerTensionN,
      elevationDiffM,
      chordLengthM,
      slopeAngleDeg,
      haulAero,
      showMarkerCable: false,
      markerY: 0,
      markerZ: 0,
      markerSagsBelowHaul: false,
      markerAero: null
    };
  }

  const mkVSag = params.markerVerticalSagM ?? Math.min(haulVerticalSagM, 10.94);
  const mkLSwing = (params.markerLateralSwingM ?? 0) * params.windDirSign;
  const markerZ = params.towerExtensionM + haulVerticalSagM - mkVSag;
  const markerY = mkLSwing - haulLateralSwingM;

  const markerAero =
    params.markerAero ??
    analyzeCableAeroelastics({
      spanM: chordLengthM,
      ropeDiameterM: 0.01,
      effectiveMassKgPerM: 0.35,
      gustTensionN: 14_000,
      staticLateralSwingM: mkLSwing,
      windSpeedMs: params.windSpeedMs,
      airDensityKgM3: atm.densityKgM3,
      dynamicViscosityPaS: atm.dynamicViscosityPaS,
      structuralDamping: 0.012,
      downdraftMs: params.downdraftMs
    });

  return {
    haulY: 0,
    haulZ: 0,
    haulVerticalSagM,
    haulLateralSwingM,
    haulUpperTensionN,
    haulLowerTensionN,
    elevationDiffM,
    chordLengthM,
    slopeAngleDeg,
    haulAero,
    showMarkerCable: true,
    markerY,
    markerZ,
    markerSagsBelowHaul: markerZ < 0,
    markerAero
  };
}

function getHelicopterCollisionEnvelope(helicopter: HelicopterSpec): {
  rRotor: number;
  hLower: number;
  hUpper: number;
  fuseHalfL: number;
} {
  const rRotor = helicopter.rotorDiameterM / 2;
  const isHeavy = helicopter.mtowKg >= 5000;
  const hLower = isHeavy ? 1.75 : 1.25;
  const hUpper = isHeavy ? 2.55 : 1.85;
  const fuseHalfL = Math.min(rRotor * 0.72, isHeavy ? 4.2 : 2.8);
  return { rRotor, hLower, hUpper, fuseHalfL };
}

function checkWireIntersection(
  yCg: number,
  zCg: number,
  wireY: number,
  wireZ: number,
  env: { rRotor: number; hLower: number; hUpper: number; fuseHalfL: number }
): HitPartName | null {
  const dy = Math.abs(yCg - wireY);
  const zSkid = zCg - env.hLower;
  const zRotor = zCg + env.hUpper;
  if (dy <= env.rRotor && Math.abs(zRotor - wireZ) <= 0.9) {
    return "rotor_disc";
  }
  if (dy <= env.fuseHalfL && zSkid - 0.3 <= wireZ && wireZ <= zRotor + 0.3) {
    return "fuselage_mast";
  }
  return null;
}

/**
 * Full 2-wire swept-volume climb & post-strike ballistic fall analyzer with
 * blade-element rotor aerodynamics, crosswind crabbing, and aeroelastic cable dynamics.
 */
export function analyzeTwoWireEncounter(
  input: TwoWireEncounterInput
): TwoWireEncounterResult {
  const reactionSec = Math.max(0.5, input.reactionTimeSec ?? 2.0);
  const approachAltM = input.approachAltOffsetM ?? 0;
  const safeMarginM = Math.max(5, input.safeMarginM ?? 15);

  const wires = computeTwoWireGeometry({
    spanM: input.spanM,
    altitudeM: input.altitudeM,
    elevationDiffM: input.elevationDiffM,
    tempOffsetC: input.tempOffsetC,
    windSpeedMs: input.windSpeedMs,
    windDirSign: input.windDirSign,
    downdraftMs: input.downdraftMs,
    ropeDiameterMm: input.ropeDiameterMm,
    towerExtensionM: input.towerExtensionM,
    showMarkerCable: input.showMarkerCable,
    markerVerticalSagM: input.markerVerticalSagM,
    markerLateralSwingM: input.markerLateralSwingM,
    markerAero: input.markerAero
  });

  const highestWireZ = wires.showMarkerCable ? Math.max(wires.haulZ, wires.markerZ) : wires.haulZ;
  const baseClimb = analyzeHelicopterClimb({
    helicopter: input.helicopter,
    altitudeM: input.altitudeM,
    tempOffsetC: input.tempOffsetC,
    indicatedAirspeedKt: input.indicatedAirspeedKt,
    alongTrackWindMs: input.alongTrackWindMs,
    crosswindMs: input.windSpeedMs * input.windDirSign,
    downdraftMs: input.downdraftMs,
    weightFraction: input.weightFraction,
    detectionDistanceM: input.detectionDistanceM,
    reactionTimeSec: reactionSec,
    requiredClearanceM: Math.max(20, Math.round(highestWireZ + safeMarginM))
  });

  const env = getHelicopterCollisionEnvelope(input.helicopter);
  const gsMs = baseClimb.groundSpeedMs;
  const netRoc = baseClimb.netRocMs;

  const nearestWireY = wires.showMarkerCable ? Math.min(wires.haulY, wires.markerY) : wires.haulY;
  const yDetectM = nearestWireY - input.detectionDistanceM;
  const yClimbStartM = yDetectM + gsMs * reactionSec;

  const trajZ = (y: number): number => {
    if (y <= yClimbStartM) return approachAltM;
    const tSince = (y - yClimbStartM) / gsMs;
    if (tSince < 0.6) {
      return approachAltM + 0.5 * (netRoc / 0.6) * tSince * tSince;
    }
    return approachAltM + 0.5 * netRoc * 0.6 + netRoc * (tSince - 0.6);
  };

  const yMin = Math.min(wires.haulY, wires.showMarkerCable ? wires.markerY : 0) - env.rRotor - 4;
  const yMax = Math.max(wires.haulY, wires.showMarkerCable ? wires.markerY : 0) + env.rRotor + 4;

  let firstHit: WireImpactEvent | null = null;
  let simultaneous = false;

  for (let y = yMin; y <= yMax + 1e-6; y += 0.4) {
    const zCg = trajZ(y);
    const hHaul = checkWireIntersection(y, zCg, wires.haulY, wires.haulZ, env);
    const hMk = wires.showMarkerCable
      ? checkWireIntersection(y, zCg, wires.markerY, wires.markerZ, env)
      : null;

    if (hHaul && hMk) {
      firstHit = {
        wire: "both",
        part: hHaul,
        cgY: y,
        cgZ: zCg,
        contactY: wires.haulY,
        contactZ: wires.haulZ
      };
      simultaneous = true;
      break;
    }
    if (hHaul) {
      firstHit = {
        wire: "haul",
        part: hHaul,
        cgY: y,
        cgZ: zCg,
        contactY: wires.haulY,
        contactZ: wires.haulZ
      };
      break;
    }
    if (hMk) {
      firstHit = {
        wire: "marker",
        part: hMk,
        cgY: y,
        cgZ: zCg,
        contactY: wires.markerY,
        contactZ: wires.markerZ
      };
      break;
    }
  }

  const clearHaulM = trajZ(wires.haulY) - env.hLower - wires.haulZ;
  const clearMarkerM = wires.showMarkerCable
    ? trajZ(wires.markerY) - env.hLower - wires.markerZ
    : null;
  const minClearanceM =
    clearMarkerM !== null ? Math.min(clearHaulM, clearMarkerM) : clearHaulM;

  let secondHit: SecondaryFallImpact | null = null;
  if (firstHit && !simultaneous && wires.showMarkerCable) {
    const otherName: "haul" | "marker" = firstHit.wire === "marker" ? "haul" : "marker";
    const otherY = otherName === "haul" ? wires.haulY : wires.markerY;
    const otherZ = otherName === "haul" ? wires.haulZ : wires.markerZ;

    if (otherZ <= firstHit.cgZ + env.hUpper) {
      let fy = firstHit.part === "rotor_disc" ? firstHit.cgY : firstHit.contactY;
      let fz = firstHit.cgZ;
      let fvy =
        firstHit.part === "rotor_disc"
          ? Math.min(9.5, gsMs * 0.2) + input.alongTrackWindMs * 0.12
          : -1.8 + input.alongTrackWindMs * 0.1 + input.windDirSign * input.windSpeedMs * 0.08;
      let fvz = firstHit.part === "rotor_disc" ? -1.5 : -2.5;

      const fallR = Math.max(env.fuseHalfL + 0.6, env.rRotor * 0.65);
      const fallH = (env.hLower + env.hUpper) * 0.62;
      const dt = 0.02;

      for (let tFall = dt; tFall <= 6.0 && fz > -90; tFall += dt) {
        fvy *= Math.exp(-1.5 * dt);
        fvz -= GRAVITY_MS2 * dt;
        fy += fvy * dt;
        fz += fvz * dt;
        if (Math.abs(fy - otherY) <= fallR && Math.abs(fz - otherZ) <= fallH) {
          secondHit = {
            wire: otherName,
            contactY: otherY,
            contactZ: otherZ,
            delaySec: Math.round(tFall * 100) / 100,
            fallSpeedMs: Math.round(Math.abs(fvz) * 10) / 10
          };
          break;
        }
      }
    }
  }

  if (firstHit && secondHit && secondHit.delaySec <= 0.18) {
    simultaneous = true;
  }

  let outcome: TwoWireOutcome;
  if (simultaneous) {
    outcome = "double_strike_simultaneous";
  } else if (firstHit && secondHit) {
    outcome =
      firstHit.wire === "marker"
        ? "double_strike_climb_then_fall"
        : "double_strike_haul_then_marker_fall";
  } else if (firstHit) {
    outcome = firstHit.wire === "marker" ? "strike_marker_only" : "strike_haul_only";
  } else {
    const belowHaul = clearHaulM < 0;
    const belowMarker = clearMarkerM !== null && clearMarkerM < 0;
    if (belowHaul && netRoc <= 0) {
      outcome = "sink_below_wire_hazard";
    } else if (belowHaul || belowMarker) {
      outcome = "duck_under_hazard";
    } else {
      outcome = minClearanceM < safeMarginM ? "near_miss" : "clear";
    }
  }

  const willStrike = firstHit !== null;
  const isDoubleStrike = simultaneous || secondHit !== null;

  let summaryHeadline: string;
  let summaryDetail: string;
  const hName = input.helicopter.shortName;

  switch (outcome) {
    case "double_strike_climb_then_fall":
      summaryHeadline = `DOUBLE COLLISION: ${hName} HITS MARKER → FALLS INTO HAUL ROPE`;
      summaryDetail = `Clears haul rope while climbing, strikes upper marker wire (+${wires.markerZ.toFixed(1)} m), then plunges into steel haul rope ${secondHit!.delaySec.toFixed(2)} s later`;
      break;
    case "double_strike_haul_then_marker_fall":
      summaryHeadline = `DOUBLE COLLISION: ${hName} HITS HAUL ROPE → DROOPED MARKER WIRE`;
      summaryDetail = `Strikes steel haul rope, then hits sagging marker wire (${wires.markerZ.toFixed(1)} m) ${secondHit!.delaySec.toFixed(2)} s later while falling`;
      break;
    case "double_strike_simultaneous":
      summaryHeadline = `SIMULTANEOUS DOUBLE STRIKE: ${hName} SNAGS BOTH WIRES`;
      summaryDetail = `Marker wire separation (${wires.markerZ.toFixed(1)} m) is within aircraft height — rotor & fuselage strike both cables together`;
      break;
    case "strike_marker_only":
      summaryHeadline = `MARKER WIRE STRIKE: ${hName} CLIPS UPPER CABLE WHILE CLIMBING`;
      summaryDetail = `Hits wind-displaced marker wire (y=${wires.markerY >= 0 ? "+" : ""}${wires.markerY.toFixed(1)} m, z=+${wires.markerZ.toFixed(1)} m); falls clear of lower haul rope`;
      break;
    case "strike_haul_only":
      summaryHeadline = `CABLE STRIKE: ${hName} IMPACTS STEEL HAUL ROPE`;
      summaryDetail = baseClimb.limitingFactor;
      break;
    case "sink_below_wire_hazard":
      summaryHeadline = `UNCONTROLLED SINK: ${hName} LOSES ALTITUDE (${netRoc.toFixed(1)} m/s)`;
      summaryDetail = `Blade/parasite drag + downdraft exceeds power (${baseClimb.aero.availablePowerKw.toFixed(0)} kW avail vs ${baseClimb.aero.totalPowerRequiredKw.toFixed(0)} kW req)`;
      break;
    case "duck_under_hazard":
      summaryHeadline = `DUCK-UNDER HAZARD: ${hName} THREADS BELOW UPPER WIRE`;
      summaryDetail =
        clearMarkerM !== null
          ? `Passes ${clearHaulM >= 0 ? "+" : ""}${clearHaulM.toFixed(1)} m vs. haul rope and ${clearMarkerM.toFixed(1)} m below marker wire — extreme collision risk`
          : `Passes ${Math.abs(clearHaulM).toFixed(1)} m underneath steel haul rope — unsafe valley floor clearance`;
      break;
    case "near_miss":
      summaryHeadline = `TIGHT CLEARANCE (NEAR MISS): +${minClearanceM.toFixed(1)} m MARGIN`;
      summaryDetail = `Physically clears ${wires.showMarkerCable ? "both wires" : "haul rope"}, but below ${safeMarginM} m safe rotor margin (ROC ${netRoc.toFixed(1)} m/s)`;
      break;
    default:
      summaryHeadline = `SAFE CLEARANCE: +${minClearanceM.toFixed(0)} m ABOVE ${wires.showMarkerCable ? "BOTH WIRES" : "WIRE"}`;
      summaryDetail = `Net ROC ${netRoc.toFixed(1)} m/s · Crab ${Math.abs(baseClimb.aero.crabAngleDeg).toFixed(0)}° · Blade drag ${baseClimb.aero.bladeFrictionPowerKw.toFixed(0)} kW`;
      break;
  }

  const syncedClimb: HelicopterClimbResult = {
    ...baseClimb,
    willStrike,
    limitingFactor: summaryDetail
  };

  return {
    climb: syncedClimb,
    wires,
    outcome,
    willStrike,
    isDoubleStrike,
    firstHit,
    secondHit,
    clearHaulM,
    clearMarkerM,
    minClearanceM,
    yClimbStartM,
    summaryHeadline,
    summaryDetail
  };
}
