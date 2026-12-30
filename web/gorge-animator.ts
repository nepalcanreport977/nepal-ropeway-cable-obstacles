import type { HelicopterSpec } from "../src/helicopters.js";
import type { CableAeroelasticDynamics, HelicopterClimbResult, TwoWireEncounterResult } from "../src/physics.js";
import {
  drawHelicopterFrontView,
  drawHelicopterOnCanvas,
  drawHelicopterTopDown
} from "./helicopter-art.js";
import {
  describeFogVisibility,
  describeTowerStrain,
  describeWindStrength,
  type CameraViewMode,
  type FlightMode,
  type WindDirection
} from "./sandbox-helpers.js";

export interface GorgeVisualState {
  helicopter: HelicopterSpec;
  climb: HelicopterClimbResult;
  encounter: TwoWireEncounterResult;
  cameraMode: CameraViewMode;
  spanM: number;
  altitudeM: number;
  elevationDiffM: number;
  tempOffsetC: number;
  windSpeedMs: number;
  windDir: WindDirection;
  alongTrackWindMs: number;
  downdraftMs: number;
  towerExtensionM: number;
  fogDistanceM: number;
  efbAlertDistanceM: number;
  horizontalBufferM: number;
  verticalBufferM: number;
  ropeDiameterMm: number;
  flightMode: FlightMode;
  showMarkerCable: boolean;
  cableLabel: string;
  isSpinner: boolean;
  markerCount: number;
  stillSagM: number;
  gustVerticalSagM: number;
  gustLateralSwingM: number;
  blowoutAngleDeg: number;
  gustTowerMomentKNm: number;
  totalWindDragN: number;
}

interface WindStreak {
  x: number;
  y: number;
  len: number;
  speedMul: number;
  alpha: number;
  phase: number;
}

interface FogPuff {
  x: number;
  y: number;
  rx: number;
  ry: number;
  speedMul: number;
  alphaMul: number;
}

/** 3D Spark particle in normalized world meters around the wire contact point */
interface Spark3D {
  dx: number; // along-valley m
  dy: number; // cross-valley m
  dz: number; // vertical m
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  hue: "white" | "gold" | "orange";
}

interface Smoke3D {
  dx: number;
  dy: number;
  dz: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  life: number;
  maxLife: number;
}

interface Debris3D {
  dx: number;
  dy: number;
  dz: number;
  vx: number;
  vy: number;
  vz: number;
  ang: number;
  spin: number;
  len: number;
  life: number;
}

interface PaneRect {
  x: number;
  y: number;
  w: number;
  h: number;
  showTopHud: boolean;
  badge?: string;
}

const APPROACH_START_M = -1280;
const EXIT_END_M = 280;
const RIVER_DEPTH_M = -85;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}


interface CableOscillatorState {
  y1: number;
  vy1: number;
  z1: number;
  vz1: number;
  y2: number;
  vy2: number;
  z2: number;
  vz2: number;
  vivPhase: number;
}

function createCableOscillator(): CableOscillatorState {
  return { y1: 0, vy1: 0, z1: 0, vz1: 0, y2: 0, vy2: 0, z2: 0, vz2: 0, vivPhase: 0 };
}

/**
 * Integrates a 2-mode damped elastic cable oscillator (horizontal sideways Mode 1,
 * vertical up-down Mode 1, and anti-symmetric S-wave Mode 2) using semi-implicit Euler.
 */
function stepCableOscillator(
  osc: CableOscillatorState,
  aero: CableAeroelasticDynamics,
  dt: number,
  simTime: number,
  windMs: number,
  seedOffset: number
): void {
  // Visual angular frequencies scaled cleanly from physical f1/f2 so heavy steel wobbles slowly
  // while lightweight Dyneema whips noticeably faster, while staying unconditionally stable for dt<=0.05s.
  const w1 = clamp(2 * Math.PI * aero.naturalFreq1Hz * 3.2, 1.4, 9.5);
  const w2 = Math.min(14.0, w1 * 1.9);
  const zeta = clamp(aero.dampingRatio + 0.14, 0.16, 0.65);

  const windOn = windMs > 0.5 ? 1 : 0;
  // Multi-frequency mountain gust forcing (incommensurate eddies -> organic irregular wobble!)
  const gustY =
    windOn *
    aero.gustLateralAmpM *
    (0.55 * Math.sin(simTime * (w1 * 0.92) + seedOffset) +
      0.32 * Math.sin(simTime * (w1 * 1.63) + seedOffset * 2.1) +
      0.18 * Math.cos(simTime * 0.73 + seedOffset * 0.5));
  const gustZ =
    windOn *
    aero.gustVerticalAmpM *
    (0.52 * Math.sin(simTime * (w1 * 1.15) + seedOffset + 1.4) +
      0.34 * Math.cos(simTime * (w1 * 2.05) + seedOffset * 1.7) +
      0.22 * Math.sin(simTime * (w2 * 0.85) + seedOffset));
  const gustY2 =
    windOn *
    aero.mode2WaveAmpM *
    (0.60 * Math.sin(simTime * (w2 * 0.95) + seedOffset + 0.8) +
      0.40 * Math.cos(simTime * (w1 * 1.37) + seedOffset * 3.0));
  const gustZ2 =
    windOn *
    (aero.mode2WaveAmpM * 0.65) *
    (0.58 * Math.cos(simTime * (w2 * 1.08) + seedOffset + 2.2) +
      0.42 * Math.sin(simTime * (w1 * 1.81) + seedOffset));

  // Mode 1 horizontal (left-right / sideways)
  const ay1 = w1 * w1 * (gustY - osc.y1) - 2 * zeta * w1 * osc.vy1;
  osc.vy1 += ay1 * dt;
  osc.y1 = clamp(osc.y1 + osc.vy1 * dt, -5.5, 5.5);

  // Mode 1 vertical (up-down heave)
  const az1 = w1 * w1 * (gustZ - osc.z1) - 2 * zeta * w1 * osc.vz1;
  osc.vz1 += az1 * dt;
  osc.z1 = clamp(osc.z1 + osc.vz1 * dt, -4.0, 4.0);

  // Mode 2 anti-symmetric S-wave (left half vs right half opposite phase)
  const ay2 = w2 * w2 * (gustY2 - osc.y2) - 2 * (zeta * 0.9) * w2 * osc.vy2;
  osc.vy2 += ay2 * dt;
  osc.y2 = clamp(osc.y2 + osc.vy2 * dt, -3.5, 3.5);

  const az2 = w2 * w2 * (gustZ2 - osc.z2) - 2 * (zeta * 0.9) * w2 * osc.vz2;
  osc.vz2 += az2 * dt;
  osc.z2 = clamp(osc.z2 + osc.vz2 * dt, -2.5, 2.5);

  // High-frequency Karman vortex shedding micro-flutter phase
  const vivRate = windOn * clamp(aero.strouhalVortexHz * 0.06, 8, 42);
  osc.vivPhase += vivRate * dt;
}

/**
 * Evaluates a point along a 2D projected flexible cable with parabolic static sag/blowout
 * plus Mode 1, Mode 2 S-wave, and Karman VIV dynamic displacements.
 */
function evalFlexibleCablePt(
  t: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  staticMidDx: number,
  staticMidDy: number,
  mode1Dx: number,
  mode1Dy: number,
  mode2Dx: number,
  mode2Dy: number,
  vivDx = 0,
  vivDy = 0
): { x: number; y: number } {
  const baseX = lerp(x0, x1, t);
  const baseY = lerp(y0, y1, t);
  const parab = 4 * t * (1 - t);
  const m1 = Math.sin(Math.PI * t);
  const m2 = Math.sin(2 * Math.PI * t);
  const m3 = Math.sin(3 * Math.PI * t);
  return {
    x: baseX + parab * staticMidDx + m1 * mode1Dx + m2 * mode2Dx + m3 * vivDx,
    y: baseY + parab * staticMidDy + m1 * mode1Dy + m2 * mode2Dy + m3 * vivDy
  };
}

function strokeFlexibleCable(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  staticMidDx: number,
  staticMidDy: number,
  mode1Dx: number,
  mode1Dy: number,
  mode2Dx: number,
  mode2Dy: number,
  vivDx = 0,
  vivDy = 0,
  segments = 20
): void {
  ctx.beginPath();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = evalFlexibleCablePt(
      t,
      x0,
      y0,
      x1,
      y1,
      staticMidDx,
      staticMidDy,
      mode1Dx,
      mode1Dy,
      mode2Dx,
      mode2Dy,
      vivDx,
      vivDy
    );
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();
}

export class GorgePhysicsAnimator {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private target: GorgeVisualState;
  private smooth: {
    windSpeedMs: number;
    gustVerticalSagM: number;
    gustLateralSwingM: number;
    blowoutAngleDeg: number;
    towerExtensionM: number;
    gustTowerMomentKNm: number;
    fogOpacity: number;
    verticalBufferM: number;
    horizontalBufferM: number;
    ropeDiameterMm: number;
    windDirSign: number;
    elevationDiffM: number;
  };
  private streaks: WindStreak[] = [];
  private fogPuffs: FogPuff[] = [];
  private sparks: Spark3D[] = [];
  private smoke: Smoke3D[] = [];
  private debris: Debris3D[] = [];

  private playing = true;
  private visible = false;
  private rafId: number | null = null;
  private lastTs = 0;
  private simTime = 0;
  private resizeObserver: ResizeObserver | null = null;
  private cssWidth = 640;
  private cssHeight = 310;
  private reducedMotion = false;

  // Unified 3D helicopter flight & ballistic crash state (meters relative to mid-span wire = 0,0,0)
  private heliPhase: "flying" | "falling" | "downed" = "flying";
  private heliDistM = APPROACH_START_M;
  private heliAltM = 0;
  private heliPitchRad = 0.04;
  private heliHudState: "cruising" | "climbing" | "safe" | "danger" | "strike" = "cruising";

  private strikeDistM = 0;
  private strikeAltM = 0;
  private flashDistM = 0;
  private flashAltM = 0;
  private secondHitTriggered = false;
  private hitCount = 0;
  private crashVxMs = 0;
  private crashVzMs = 0;
  private crashSpin = 0;
  private crashTimer = 0;
  private fallElapsedSec = 0;
  private splashAge = 0;
  private impactFlash = 0;
  private cableWhipAmp = 0;
  private haulOsc: CableOscillatorState = createCableOscillator();
  private markerOsc: CableOscillatorState = createCableOscillator();
  private smokeEmitAccum = 0;

  constructor(canvas: HTMLCanvasElement, initial: GorgeVisualState) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable for Engineering Audit animation.");
    this.canvas = canvas;
    this.ctx = ctx;
    this.target = { ...initial };
    const fogInit = describeFogVisibility(initial.fogDistanceM);
    this.smooth = {
      windSpeedMs: initial.windSpeedMs,
      gustVerticalSagM: initial.gustVerticalSagM,
      gustLateralSwingM: initial.gustLateralSwingM,
      blowoutAngleDeg: initial.blowoutAngleDeg,
      towerExtensionM: initial.towerExtensionM,
      gustTowerMomentKNm: initial.gustTowerMomentKNm,
      fogOpacity: fogInit.opacity,
      verticalBufferM: initial.verticalBufferM,
      horizontalBufferM: initial.horizontalBufferM,
      ropeDiameterMm: initial.ropeDiameterMm,
      windDirSign: initial.windDir === "ltr" ? 1 : -1,
      elevationDiffM: initial.elevationDiffM
    };

    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    for (let i = 0; i < 38; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const r1 = seed / 233280;
      const r2 = ((seed * 7 + 13) % 233280) / 233280;
      const r3 = ((seed * 13 + 71) % 233280) / 233280;
      this.streaks.push({
        x: r1,
        y: 0.08 + r2 * 0.72,
        len: 0.045 + r3 * 0.095,
        speedMul: 0.65 + r3 * 0.85,
        alpha: 0.22 + r2 * 0.42,
        phase: r1 * Math.PI * 2
      });
    }

    for (let i = 0; i < 14; i++) {
      const r1 = ((i * 37 + 11) % 100) / 100;
      const r2 = ((i * 53 + 29) % 100) / 100;
      this.fogPuffs.push({
        x: r1,
        y: 0.42 + r2 * 0.44,
        rx: 0.16 + r1 * 0.14,
        ry: 0.08 + r2 * 0.08,
        speedMul: 0.35 + r2 * 0.65,
        alphaMul: 0.5 + r1 * 0.45
      });
    }

    this.resizeCanvas();
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        this.resizeCanvas();
        this.drawFrame();
      });
      this.resizeObserver.observe(this.canvas);
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.stopLoop();
      else if (this.visible && this.playing) this.startLoop();
    });
  }

  public setState(next: GorgeVisualState): void {
    const camChanged = next.cameraMode !== this.target.cameraMode;
    const resetPass =
      next.flightMode !== this.target.flightMode ||
      next.helicopter.id !== this.target.helicopter.id ||
      next.encounter.outcome !== this.target.encounter.outcome;
    this.target = { ...next };
    if (resetPass) {
      this.resetFlightPass();
    }
    if (camChanged) {
      this.resizeCanvas();
      this.drawFrame();
    } else if (!this.playing || this.reducedMotion) {
      this.snapSmooth();
      this.drawFrame();
    }
  }

  public setVisible(isVisible: boolean): void {
    this.visible = isVisible;
    if (isVisible) {
      this.resizeCanvas();
      this.drawFrame();
      if (this.playing) this.startLoop();
    } else {
      this.stopLoop();
    }
  }

  public setPlaying(play: boolean): void {
    this.playing = play;
    if (play && this.visible) {
      this.lastTs = 0;
      this.startLoop();
    } else {
      this.stopLoop();
      this.drawFrame();
    }
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public replayPass(): void {
    this.resetFlightPass();
    this.playing = true;
    if (this.visible) {
      this.lastTs = 0;
      this.startLoop();
    } else {
      this.drawFrame();
    }
  }

  private resetFlightPass(): void {
    this.heliPhase = "flying";
    this.heliDistM = APPROACH_START_M;
    this.heliAltM = 0;
    this.heliPitchRad = 0.04;
    this.heliHudState = "cruising";
    this.crashTimer = 0;
    this.fallElapsedSec = 0;
    this.secondHitTriggered = false;
    this.hitCount = 0;
    this.splashAge = 0;
    this.impactFlash = 0;
    this.cableWhipAmp = 0;
    this.sparks.length = 0;
    this.smoke.length = 0;
    this.debris.length = 0;
  }

  public resizeCanvas(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cssWidth = rect.width;
    this.cssHeight = rect.height;
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private snapSmooth(): void {
    const fog = describeFogVisibility(this.target.fogDistanceM);
    this.smooth.windSpeedMs = this.target.windSpeedMs;
    this.smooth.gustVerticalSagM = this.target.gustVerticalSagM;
    this.smooth.gustLateralSwingM = this.target.gustLateralSwingM;
    this.smooth.blowoutAngleDeg = this.target.blowoutAngleDeg;
    this.smooth.towerExtensionM = this.target.towerExtensionM;
    this.smooth.gustTowerMomentKNm = this.target.gustTowerMomentKNm;
    this.smooth.fogOpacity = fog.opacity;
    this.smooth.verticalBufferM = this.target.verticalBufferM;
    this.smooth.horizontalBufferM = this.target.horizontalBufferM;
    this.smooth.ropeDiameterMm = this.target.ropeDiameterMm;
    this.smooth.windDirSign = this.target.windDir === "ltr" ? 1 : -1;
    this.smooth.elevationDiffM = this.target.elevationDiffM;
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (ts: number) => {
      this.rafId = null;
      if (!this.visible || !this.playing) return;
      const dt = this.lastTs === 0 ? 0.016 : Math.min(0.05, Math.max(0.004, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.step(dt);
      this.drawFrame();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /**
   * Computes exact 3D altitude (meters above bare steel haul rope) at along-valley distance distM.
   * Used both for live flight and for drawing the true climb-gradient guide curve in Side Profile.
   */
  private evaluateFlightProfileAt(distM: number): {
    altM: number;
    pitchRad: number;
    state: "cruising" | "climbing" | "safe" | "danger";
  } {
    const enc = this.target.encounter;
    const c = enc.climb;
    const gsMs = Math.max(8, c.groundSpeedMs);
    const netRoc = c.netRocMs;
    const yClimbStart = enc.yClimbStartM;
    const detectDistM =
      (enc.wires.showMarkerCable ? Math.min(enc.wires.haulY, enc.wires.markerY) : enc.wires.haulY) -
      (this.target.flightMode === "efb" ? this.target.efbAlertDistanceM : this.target.fogDistanceM);

    if (distM <= yClimbStart) {
      return {
        altM: 0,
        pitchRad: 0.04,
        state: enc.willStrike && distM >= detectDistM ? "danger" : "cruising"
      };
    }

    const tSince = (distM - yClimbStart) / gsMs;
    const rawGain =
      tSince < 0.6
        ? 0.5 * (netRoc / 0.6) * tSince * tSince
        : 0.5 * netRoc * 0.6 + netRoc * (tSince - 0.6);

    // Cap safe cruise altitude nicely above EFB ceiling once well past the wires
    const cruiseCapM =
      this.target.flightMode === "efb"
        ? Math.max(this.smooth.verticalBufferM + 28, (enc.wires.showMarkerCable ? enc.wires.markerZ : 0) + 45)
        : Math.max(95, (enc.wires.showMarkerCable ? enc.wires.markerZ : 0) + 55);

    const altM = clamp(rawGain, RIVER_DEPTH_M + 8, cruiseCapM);
    const isClimbing = netRoc > 0.2 && altM < cruiseCapM - 2;
    const pitchRad =
      netRoc < -0.2
        ? 0.12
        : isClimbing
          ? -clamp(Math.atan2(netRoc, gsMs) * 1.4, 0.05, 0.20)
          : 0.02;

    if (enc.willStrike || enc.outcome === "sink_below_wire_hazard") {
      return { altM, pitchRad, state: "danger" };
    }
    if (enc.outcome === "duck_under_hazard" || enc.outcome === "near_miss") {
      return { altM, pitchRad, state: distM >= -220 ? "danger" : "climbing" };
    }
    return { altM, pitchRad, state: isClimbing ? "climbing" : "safe" };
  }

  private spawnSparkBurst3D(distM: number, altM: number, count: number): void {
    this.flashDistM = distM;
    this.flashAltM = altM;
    this.impactFlash = 1.0;
    this.cableWhipAmp = 1.0;
    // Inject sharp structural whip impulse into both cable oscillators
    this.haulOsc.vy1 += 9.5;
    this.haulOsc.vz1 -= 7.5;
    this.haulOsc.vz2 += 6.0;
    this.markerOsc.vy1 += 13.0;
    this.markerOsc.vz1 -= 10.0;
    this.markerOsc.vy2 -= 9.0;
    for (let i = 0; i < count; i++) {
      const az = (i / count) * Math.PI * 2 + Math.sin(i * 17.3 + this.simTime) * 0.3;
      const el = Math.sin(i * 11.7 + this.hitCount) * 0.75;
      const spd = 28 + Math.abs(Math.cos(i * 7.9)) * 74;
      const hue: Spark3D["hue"] = i % 3 === 0 ? "white" : i % 3 === 1 ? "gold" : "orange";
      this.sparks.push({
        dx: distM,
        dy: 0,
        dz: altM,
        vx: Math.cos(az) * Math.cos(el) * spd - 14,
        vy: Math.sin(az) * Math.cos(el) * spd,
        vz: Math.sin(el) * spd + 18,
        life: 0,
        maxLife: 0.45 + Math.abs(Math.sin(i * 13.1)) * 0.65,
        size: hue === "white" ? 2.6 : 2.1,
        hue
      });
    }
  }

  private triggerCableStrike3D(distM: number, altM: number): void {
    this.heliPhase = "falling";
    this.strikeDistM = distM;
    this.strikeAltM = altM;
    this.heliDistM = distM;
    this.heliAltM = altM;
    this.heliHudState = "strike";
    this.hitCount = this.target.encounter.outcome === "double_strike_simultaneous" ? 2 : 1;
    this.secondHitTriggered = this.target.encounter.outcome === "double_strike_simultaneous";
    // Tensioned wire arrests forward velocity dead (brief backward recoil only, ZERO forward progress past wire!)
    this.crashVxMs = -10;
    this.crashVzMs = -9;
    this.heliPitchRad = 0.24;
    this.crashSpin = 2.8;
    this.crashTimer = 0;
    this.fallElapsedSec = 0;
    this.splashAge = 0;
    this.smokeEmitAccum = 0;

    this.sparks.length = 0;
    this.spawnSparkBurst3D(distM, altM, this.hitCount === 2 ? 64 : 46);

    this.debris = [
      { dx: distM, dy: 0, dz: altM + 4, vx: -28, vy: -24, vz: 34, ang: 0.2, spin: -11, len: 13, life: 0 },
      { dx: distM, dy: 0, dz: altM + 5, vx: 18, vy: 28, vz: 26, ang: -0.5, spin: 9.5, len: 11, life: 0 }
    ];
  }

  private step(dt: number): void {
    const k = 1 - Math.exp(-8.5 * dt);
    const fogTarget = describeFogVisibility(this.target.fogDistanceM);
    const targetSign = this.target.windDir === "ltr" ? 1 : -1;

    this.smooth.windSpeedMs = lerp(this.smooth.windSpeedMs, this.target.windSpeedMs, k);
    this.smooth.gustVerticalSagM = lerp(this.smooth.gustVerticalSagM, this.target.gustVerticalSagM, k);
    this.smooth.gustLateralSwingM = lerp(this.smooth.gustLateralSwingM, this.target.gustLateralSwingM, k);
    this.smooth.blowoutAngleDeg = lerp(this.smooth.blowoutAngleDeg, this.target.blowoutAngleDeg, k);
    this.smooth.towerExtensionM = lerp(this.smooth.towerExtensionM, this.target.towerExtensionM, k);
    this.smooth.gustTowerMomentKNm = lerp(this.smooth.gustTowerMomentKNm, this.target.gustTowerMomentKNm, k);
    this.smooth.fogOpacity = lerp(this.smooth.fogOpacity, fogTarget.opacity, k);
    this.smooth.verticalBufferM = lerp(this.smooth.verticalBufferM, this.target.verticalBufferM, k);
    this.smooth.horizontalBufferM = lerp(this.smooth.horizontalBufferM, this.target.horizontalBufferM, k);
    this.smooth.ropeDiameterMm = lerp(this.smooth.ropeDiameterMm, this.target.ropeDiameterMm, k);
    this.smooth.windDirSign = lerp(this.smooth.windDirSign, targetSign, k);
    this.smooth.elevationDiffM = lerp(this.smooth.elevationDiffM, this.target.elevationDiffM, k);

    const motionScale = this.reducedMotion ? 0.22 : 1;
    this.simTime += dt * motionScale;

    // Wind & fog background particles
    const windVel = (this.smooth.windSpeedMs / 35) * 0.72 * motionScale;
    const dir = this.target.windDir === "ltr" ? 1 : -1;
    for (const s of this.streaks) {
      s.x += dir * windVel * s.speedMul * dt;
      if (s.x > 1.15) s.x = -0.15;
      if (s.x < -0.15) s.x = 1.15;
    }

    const fogVel = (0.015 + (this.smooth.windSpeedMs / 35) * 0.09) * motionScale;
    for (const f of this.fogPuffs) {
      f.x += dir * fogVel * f.speedMul * dt;
      if (f.x > 1.25) f.x = -0.25;
      if (f.x < -0.25) f.x = 1.25;
    }

    this.impactFlash = Math.max(0, this.impactFlash - dt * 3.6);
    this.cableWhipAmp *= Math.exp(-3.1 * dt);

    // Step coupled 2-DOF aeroelastic spring-mass-damper oscillators for BOTH cables!
    const oscDt = dt * motionScale;
    stepCableOscillator(
      this.haulOsc,
      this.target.encounter.wires.haulAero,
      oscDt,
      this.simTime,
      this.smooth.windSpeedMs,
      0.4
    );
    if (this.target.encounter.wires.markerAero) {
      stepCableOscillator(
        this.markerOsc,
        this.target.encounter.wires.markerAero,
        oscDt,
        this.simTime,
        this.smooth.windSpeedMs,
        2.7
      );
    }

    // Advance 3D sparks (scaled gravity for dramatic visible arc)
    const gSim = 92;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i]!;
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vx *= Math.exp(-1.7 * dt);
      sp.vy *= Math.exp(-1.7 * dt);
      sp.vz -= gSim * dt;
      sp.dx += sp.vx * dt;
      sp.dy += sp.vy * dt;
      sp.dz += sp.vz * dt;
    }

    // Advance 3D sheared rotor blade debris
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]!;
      d.life += dt;
      d.vz -= gSim * 0.85 * dt;
      d.dx += d.vx * dt;
      d.dy += d.vy * dt;
      d.dz += d.vz * dt;
      d.ang += d.spin * dt;
      if (d.life > 2.4 || d.dz < RIVER_DEPTH_M - 10) this.debris.splice(i, 1);
    }

    // Advance 3D smoke puffs
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const sm = this.smoke[i]!;
      sm.life += dt;
      if (sm.life >= sm.maxLife) {
        this.smoke.splice(i, 1);
        continue;
      }
      sm.dx += (sm.vx + this.target.alongTrackWindMs * 0.6) * dt;
      sm.dy += (sm.vy + dir * this.smooth.windSpeedMs * 0.4) * dt;
      sm.dz += sm.vz * dt;
      sm.r += 9 * dt;
    }

    // Unified 3D helicopter kinematics (accelerated 2.8x time-scale so a 1.4 km valley pass takes ~9 s)
    const simSpeedMs = this.target.climb.groundSpeedMs * 2.85 * motionScale;

    if (this.heliPhase === "flying") {
      this.heliDistM += simSpeedMs * dt;
      const prof = this.evaluateFlightProfileAt(this.heliDistM);
      this.heliAltM = prof.altM;
      this.heliPitchRad = prof.pitchRad;
      this.heliHudState = prof.state;

      const hit1 = this.target.encounter.firstHit;
      if (this.target.encounter.willStrike && hit1 && this.heliDistM >= hit1.contactY) {
        this.triggerCableStrike3D(hit1.contactY, hit1.contactZ);
      } else if (this.heliDistM >= EXIT_END_M) {
        this.resetFlightPass();
      }
    } else if (this.heliPhase === "falling") {
      this.heliHudState = "strike";
      this.fallElapsedSec += dt;
      this.crashVxMs *= Math.exp(-6.5 * dt);
      this.crashVzMs -= gSim * 1.15 * dt;
      this.heliAltM += this.crashVzMs * dt;

      const hit2 = this.target.encounter.secondHit;
      if (hit2 && !this.secondHitTriggered) {
        // Interpolate along ballistic fall line straight into Wire #2 contact point
        const dzTotal = Math.max(1, this.strikeAltM - hit2.contactZ);
        const frac = clamp((this.strikeAltM - this.heliAltM) / dzTotal, 0, 1);
        this.heliDistM = lerp(this.strikeDistM, hit2.contactY, frac);
      } else {
        const arrestDist = this.secondHitTriggered && hit2 ? hit2.contactY : this.strikeDistM;
        this.heliDistM = Math.min(arrestDist, this.heliDistM + this.crashVxMs * dt);
      }

      this.heliPitchRad = Math.min(1.34, this.heliPitchRad + this.crashSpin * dt);
      this.crashSpin = Math.max(0.5, this.crashSpin * Math.exp(-1.4 * dt));

      // SECONDARY COLLISION WHILE FALLING DOWN (e.g. hit upper marker wire -> slams through lower steel haul rope!)
      if (hit2 && !this.secondHitTriggered && this.heliAltM <= hit2.contactZ + 2.5) {
        this.secondHitTriggered = true;
        this.hitCount = 2;
        this.heliDistM = hit2.contactY;
        this.crashVxMs = -8;
        this.crashSpin = 4.2;
        this.spawnSparkBurst3D(hit2.contactY, hit2.contactZ, 46);
        this.debris.push({
          dx: hit2.contactY,
          dy: 0,
          dz: hit2.contactZ + 2,
          vx: -20,
          vy: 22,
          vz: 22,
          ang: 0.7,
          spin: 13,
          len: 10,
          life: 0
        });
      }

      this.smokeEmitAccum += dt;
      if (this.smokeEmitAccum >= 0.06) {
        this.smokeEmitAccum = 0;
        this.smoke.push({
          dx: this.heliDistM,
          dy: 0,
          dz: this.heliAltM + 4,
          vx: (Math.sin(this.simTime * 17) - 0.5) * 6,
          vy: (Math.cos(this.simTime * 13) - 0.5) * 6,
          vz: 16,
          r: 4.5,
          life: 0,
          maxLife: 1.6
        });
      }

      if (this.heliAltM <= RIVER_DEPTH_M) {
        this.heliAltM = RIVER_DEPTH_M;
        this.heliPhase = "downed";
        this.crashTimer = 0;
        this.splashAge = 0.01;
        for (let i = 0; i < 10; i++) {
          this.smoke.push({
            dx: this.heliDistM + (i - 5) * 5,
            dy: (i - 5) * 4,
            dz: RIVER_DEPTH_M + 2,
            vx: (i - 5) * 6,
            vy: (i - 5) * 5,
            vz: 18 + (i % 3) * 8,
            r: 5 + (i % 4),
            life: 0,
            maxLife: 1.5
          });
        }
      }
    } else {
      this.heliHudState = "strike";
      this.crashTimer += dt;
      this.splashAge += dt;
      this.smokeEmitAccum += dt;
      if (this.smokeEmitAccum >= 0.14) {
        this.smokeEmitAccum = 0;
        this.smoke.push({
          dx: this.heliDistM,
          dy: 0,
          dz: RIVER_DEPTH_M + 3,
          vx: 0,
          vy: 0,
          vz: 15,
          r: 5,
          life: 0,
          maxLife: 1.7
        });
      }
      if (this.crashTimer >= 2.6) {
        this.resetFlightPass();
      }
    }
  }

  private drawFrame(): void {
    const ctx = this.ctx;
    const w = this.cssWidth;
    const h = this.cssHeight;
    if (w < 20 || h < 20) return;

    const isCompact = w < 460;
    const barH = isCompact ? 20 : 24;
    const usableH = h - barH;
    let mode = this.target.cameraMode;
    // Safety guard only when canvas is extremely narrow
    if (w < 300 && (mode === "quad" || mode === "dual")) mode = "side";
    if (w < 440 && mode === "quad") mode = "dual";

    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, w, h);

    if (mode === "quad") {
      const topBarH = 24;
      const panesH = usableH - topBarH;
      const halfW = Math.floor(w / 2);
      const halfH = Math.floor(panesH / 2);
      this.drawCompactMultiHud(w, topBarH);

      this.renderClippedPane({ x: 0, y: topBarH, w: halfW, h: halfH, showTopHud: false, badge: "TOP PLAN (X–Y)" }, (p) =>
        this.drawTopPlanView(p)
      );
      this.renderClippedPane(
        { x: halfW, y: topBarH, w: w - halfW, h: halfH, showTopHud: false, badge: "FRONT / COCKPIT (X–Z)" },
        (p) => this.drawFrontCockpitView(p)
      );
      this.renderClippedPane(
        { x: 0, y: topBarH + halfH, w: halfW, h: panesH - halfH, showTopHud: false, badge: "SIDE PROFILE (Y–Z)" },
        (p) => this.drawSideProfileView(p)
      );
      this.renderClippedPane(
        { x: halfW, y: topBarH + halfH, w: w - halfW, h: panesH - halfH, showTopHud: false, badge: "SCENIC GORGE" },
        (p) => this.drawScenicView(p)
      );

      // Crisp crosshair divider below the top status bar
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(halfW, topBarH);
      ctx.lineTo(halfW, usableH);
      ctx.moveTo(0, topBarH + halfH);
      ctx.lineTo(w, topBarH + halfH);
      ctx.stroke();
    } else if (mode === "dual") {
      const topBarH = 24;
      const panesH = usableH - topBarH;
      const halfW = Math.floor(w / 2);
      this.drawCompactMultiHud(w, topBarH);

      this.renderClippedPane({ x: 0, y: topBarH, w: halfW, h: panesH, showTopHud: false, badge: "SIDE PROFILE (Y–Z)" }, (p) =>
        this.drawSideProfileView(p)
      );
      this.renderClippedPane(
        { x: halfW, y: topBarH, w: w - halfW, h: panesH, showTopHud: false, badge: "TOP PLAN (X–Y)" },
        (p) => this.drawTopPlanView(p)
      );
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(halfW, topBarH);
      ctx.lineTo(halfW, usableH);
      ctx.stroke();
    } else if (mode === "side") {
      this.renderClippedPane({ x: 0, y: 0, w, h: usableH, showTopHud: true, badge: "SIDE PROFILE (Y–Z)" }, (p) =>
        this.drawSideProfileView(p)
      );
    } else if (mode === "top") {
      this.renderClippedPane({ x: 0, y: 0, w, h: usableH, showTopHud: true, badge: "TOP PLAN (X–Y)" }, (p) =>
        this.drawTopPlanView(p)
      );
    } else if (mode === "front") {
      this.renderClippedPane({ x: 0, y: 0, w, h: usableH, showTopHud: true, badge: "FRONT / COCKPIT (X–Z)" }, (p) =>
        this.drawFrontCockpitView(p)
      );
    } else {
      this.renderClippedPane({ x: 0, y: 0, w, h: usableH, showTopHud: true }, (p) => this.drawScenicView(p));
    }

    this.drawBottomTelemetryStrip(ctx, w, h, isCompact);
  }

  private renderClippedPane(pane: PaneRect, fn: (p: PaneRect) => void): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(pane.x, pane.y, pane.w, pane.h);
    ctx.clip();
    ctx.translate(pane.x, pane.y);
    fn(pane);
    if (pane.badge && !pane.showTopHud) {
      this.drawPaneBadge(pane.badge, 7, 7);
    } else if (pane.badge && pane.showTopHud && pane.w >= 470) {
      this.drawPaneBadge(pane.badge, pane.w - 134, 8, 126);
    }
    ctx.restore();
  }

  private drawPaneBadge(text: string, x: number, y: number, fixedW?: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = "700 9.5px system-ui, -apple-system, sans-serif";
    const tw = ctx.measureText(text).width;
    const bw = fixedW ?? tw + 12;
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    drawRoundedRect(ctx, x, y, bw, 17, 4);
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = "#e2e8f0";
    if (fixedW) {
      ctx.textAlign = "center";
      ctx.fillText(text, x + bw / 2, y + 11.5);
      ctx.textAlign = "start";
    } else {
      ctx.fillText(text, x + 6, y + 11.5);
    }
    ctx.restore();
  }

  private drawCompactMultiHud(w: number, barH: number): void {
    const ctx = this.ctx;
    const enc = this.target.encounter;
    const isStrike = this.heliHudState === "strike";
    const isAmber = !isStrike && (enc.outcome === "duck_under_hazard" || enc.outcome === "near_miss");
    const isDanger = !isStrike && !isAmber && (enc.willStrike || enc.outcome === "sink_below_wire_hazard");
    const text =
      isStrike && enc.isDoubleStrike
        ? this.hitCount >= 2
          ? `DOUBLE COLLISION (2/2)! ${enc.summaryDetail}`
          : `IMPACT 1/2 — FALLING TOWARD SECOND CABLE! ${enc.summaryDetail}`
        : `${enc.summaryHeadline} · ${enc.summaryDetail}`;

    ctx.save();
    ctx.fillStyle = isStrike ? "#991b1b" : isDanger ? "#b91c1c" : isAmber ? "#92400e" : "#065f46";
    ctx.fillRect(0, 0, w, barH);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 10.2px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(text, w / 2, barH - 8, w - 16);
    ctx.textAlign = "start";
    ctx.restore();
  }

  // =========================================================
  // VIEW 1: SIDE PROFILE ORTHOGRAPHIC (ALONG-VALLEY Y–Z PLANE)
  // =========================================================
  private drawSideProfileView(pane: PaneRect): void {
    const ctx = this.ctx;
    const { w, h, showTopHud } = pane;
    const isCompact = w < 440 || h < 190;
    const padL = isCompact ? 26 : 38;
    const padR = 12;
    const topSafe = showTopHud ? (isCompact ? 42 : 50) : 28;
    const botAxisY = h - (isCompact ? 18 : 22);
    const plotW = Math.max(40, w - padL - padR);
    const plotH = Math.max(40, botAxisY - topSafe);

    const zMin = RIVER_DEPTH_M;
    const zMax = Math.max(220, Math.ceil((this.smooth.verticalBufferM + 85) / 50) * 50);

    const sx = (distM: number) => padL + ((distM - APPROACH_START_M) / (EXIT_END_M - APPROACH_START_M)) * plotW;
    const sz = (altM: number) => botAxisY - ((altM - zMin) / (zMax - zMin)) * plotH;

    // Sky + Engineering Blueprint backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, "#0f172a");
    bgGrad.addColorStop(0.75, "#1e293b");
    bgGrad.addColorStop(1, "#0c4a6e");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle elevation & distance gridlines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 1;
    ctx.font = `500 ${isCompact ? 8 : 9}px ui-monospace, SFMono-Regular, monospace`;
    ctx.fillStyle = "#94a3b8";

    const zStep = zMax > 300 ? 100 : 50;
    for (let z = 0; z <= zMax; z += zStep) {
      const yy = sz(z);
      ctx.beginPath();
      ctx.moveTo(padL, yy);
      ctx.lineTo(w - padR, yy);
      ctx.stroke();
      ctx.fillText(z === 0 ? "0m" : `+${z}`, 3, yy + 3);
    }
    const xTicks = isCompact ? [-1200, -600, 0, 200] : [-1200, -1000, -800, -600, -400, -200, 0, 200];
    for (const d of xTicks) {
      const xx = sx(d);
      ctx.beginPath();
      ctx.moveTo(xx, topSafe);
      ctx.lineTo(xx, botAxisY);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillText(d === 0 ? "WIRE" : `${d}m`, xx, botAxisY + (isCompact ? 11 : 13));
    }
    ctx.textAlign = "start";

    // River floor strip at bottom
    ctx.fillStyle = "rgba(14, 165, 233, 0.32)";
    ctx.fillRect(padL, sz(RIVER_DEPTH_M) - 3, plotW, 6);

    // Fog visibility zone shading (from -fogDistanceM through wire)
    const fogX = sx(-this.target.fogDistanceM);
    const fogAlpha = clamp(this.smooth.fogOpacity * 0.42, 0.06, 0.40);
    const fogGrad = ctx.createLinearGradient(fogX - 24, 0, sx(EXIT_END_M), 0);
    fogGrad.addColorStop(0, "rgba(226, 232, 240, 0)");
    fogGrad.addColorStop(0.18, `rgba(226, 232, 240, ${fogAlpha.toFixed(2)})`);
    fogGrad.addColorStop(1, `rgba(226, 232, 240, ${(fogAlpha * 0.7).toFixed(2)})`);
    ctx.fillStyle = fogGrad;
    ctx.fillRect(fogX - 24, topSafe, sx(EXIT_END_M) - (fogX - 24), botAxisY - topSafe);

    ctx.strokeStyle = "rgba(251, 191, 36, 0.75)";
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(fogX, topSafe);
    ctx.lineTo(fogX, botAxisY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#fde68a";
    ctx.font = `700 ${isCompact ? 8 : 9}px system-ui, sans-serif`;
    ctx.fillText(`Fog ${this.target.fogDistanceM}m`, fogX - (isCompact ? 34 : 44), botAxisY - 6);

    // EFB Alert Trigger line (-efbAlertDistanceM)
    const efbTrigX = sx(-this.target.efbAlertDistanceM);
    ctx.strokeStyle = "rgba(52, 211, 153, 0.75)";
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(efbTrigX, topSafe);
    ctx.lineTo(efbTrigX, botAxisY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#6ee7b7";
    ctx.fillText(`EFB -${this.target.efbAlertDistanceM}m`, efbTrigX + 4, topSafe + 10);

    // 3D EFB Clearance Box ([-bufH, +bufH] x [river, +bufV])
    const boxX0 = Math.max(padL, sx(-this.smooth.horizontalBufferM));
    const boxX1 = Math.min(w - padR, sx(this.smooth.horizontalBufferM));
    const boxY0 = sz(this.smooth.verticalBufferM);
    ctx.fillStyle = this.target.flightMode === "efb" ? "rgba(14, 165, 233, 0.16)" : "rgba(14, 165, 233, 0.06)";
    ctx.fillRect(boxX0, boxY0, boxX1 - boxX0, botAxisY - boxY0);
    ctx.strokeStyle = this.target.flightMode === "efb" ? "rgba(56, 189, 248, 0.90)" : "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(boxX0, boxY0, boxX1 - boxX0, botAxisY - boxY0);
    ctx.setLineDash([]);
    ctx.fillStyle = "#bae6fd";
    ctx.fillText(`+${Math.round(this.smooth.verticalBufferM)}m`, Math.min(boxX1 - 34, sx(0) + 5), boxY0 + 10);

    // True climb trajectory guide dashed line
    ctx.strokeStyle = this.target.climb.willStrike ? "rgba(248, 113, 113, 0.55)" : "rgba(52, 211, 153, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    const endTrace = this.target.climb.willStrike ? 0 : EXIT_END_M;
    for (let d = APPROACH_START_M; d <= endTrace; d += 25) {
      const p = this.evaluateFlightProfileAt(d);
      const px = sx(d);
      const py = sz(p.altM);
      if (d === APPROACH_START_M) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Cable cross-sections at x = 0 m!
    const wireX = sx(0);
    const wireY = sz(0);
    const whipY = this.cableWhipAmp * Math.sin(this.simTime * 46) * 8;

    // Bare steel haul rope cross-section (live aeroelastic sideways/vertical wobble!)
    const haulWobX = sx(this.haulOsc.y1 * 2.5);
    const haulWobY = sz(this.haulOsc.z1 * 1.4) + whipY * 0.45;
    ctx.fillStyle = this.impactFlash > 0.2 ? "#fde047" : "#f8fafc";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(haulWobX, haulWobY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Optional upper marker wire blown sideways & dynamically wobbling in 2-DOF wind gusts!
    if (this.target.showMarkerCable) {
      const encW = this.target.encounter.wires;
      const mkWobX = sx((encW.markerY + this.markerOsc.y1 * 1.2) * 2.5);
      const mkWobY = sz(encW.markerZ + this.markerOsc.z1 * 1.6);
      const mastAnchorY = sz(encW.markerZ + 12);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(wireX, wireY);
      ctx.lineTo(wireX, mastAnchorY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = this.target.isSpinner ? "#34d399" : "#fb923c";
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(wireX, mastAnchorY);
      ctx.lineTo(mkWobX, mkWobY);
      ctx.stroke();

      ctx.fillStyle = this.target.isSpinner ? "#10b981" : "#f97316";
      ctx.beginPath();
      ctx.arc(mkWobX, mkWobY, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Downdraft arrows inside canyon
    if (this.target.downdraftMs >= 0.8) {
      this.drawDowndraftArrows(ctx, sx(-600), sx(-40), topSafe + 12, wireY - 8, this.target.downdraftMs);
    }

    // 3D Smoke, Helicopter, Debris & Sparks projected into Y–Z!
    for (const sm of this.smoke) {
      const a = Math.max(0, 1 - sm.life / sm.maxLife) * 0.55;
      ctx.fillStyle = `rgba(148, 163, 184, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx(sm.dx), sz(sm.dz), sm.r * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }

    const turb = this.target.climb.aero.turbulenceIntensity;
    const isIntact = this.heliPhase === "flying";
    const gustHeavePx = isIntact ? Math.sin(this.simTime * 5.8) * turb * 3.0 + Math.cos(this.simTime * 9.1) * turb * 1.4 : 0;
    const gustPitch = isIntact ? Math.sin(this.simTime * 6.4) * turb * 0.055 : 0;
    const hx = sx(this.heliDistM);
    const hy = sz(this.heliAltM) + gustHeavePx;
    const coneMeters = this.target.flightMode === "efb" ? this.target.efbAlertDistanceM : this.target.fogDistanceM;
    const conePx = clamp(sx(this.heliDistM + coneMeters) - hx, 12, plotW * 0.45);
    drawHelicopterOnCanvas(ctx, this.target.helicopter, {
      x: hx,
      y: hy,
      pitchRad: this.heliPitchRad + gustPitch,
      scale: isCompact ? 0.62 : 0.82,
      simTime: this.simTime,
      damaged: !isIntact,
      rotorIntact: isIntact,
      coneLen: isIntact ? conePx : 0,
      coneColor:
        this.heliHudState === "danger"
          ? "rgba(239, 68, 68, 0.48)"
          : this.target.flightMode === "efb"
            ? "rgba(16, 185, 129, 0.34)"
            : "rgba(250, 204, 21, 0.34)",
      dangerRing: this.heliHudState === "danger"
    });

    this.draw3DSparksAndDebris(ctx, (dx, _dy, dz) => ({ x: sx(dx), y: sz(dz) }), sx(this.flashDistM), sz(this.flashAltM));

    if (showTopHud) {
      this.drawFlightHud(ctx, w, isCompact);
    }
  }

  // =========================================================
  // VIEW 2: TOP-DOWN PLAN ORTHOGRAPHIC (BIRD'S-EYE X–Y PLANE)
  // =========================================================
  private drawTopPlanView(pane: PaneRect): void {
    const ctx = this.ctx;
    const { w, h, showTopHud } = pane;
    const isCompact = w < 440 || h < 190;
    const padL = isCompact ? 14 : 20;
    const padR = 14;
    const topSafe = showTopHud ? (isCompact ? 40 : 48) : 26;
    const botSafe = h - (isCompact ? 14 : 18);
    const plotW = Math.max(40, w - padL - padR);
    const plotH = Math.max(40, botSafe - topSafe);
    const midY = topSafe + plotH / 2;

    const sx = (distM: number) => padL + ((distM - APPROACH_START_M) / (EXIT_END_M - APPROACH_START_M)) * plotW;
    const halfSpanPx = plotH * 0.41;
    const sy = (crossM: number) => midY + (crossM / Math.max(100, this.target.spanM * 0.5)) * halfSpanPx;

    // Topographic valley terrain banks (Bank A top, Bank B bottom)
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, w, h);

    // Subtle contour bands
    ctx.fillStyle = "#293548";
    ctx.fillRect(0, topSafe + plotH * 0.14, w, plotH * 0.72);
    ctx.fillStyle = "#334155";
    ctx.fillRect(0, topSafe + plotH * 0.28, w, plotH * 0.44);

    // Blue glacial river flowing horizontally along the valley floor
    const riverHalfH = plotH * 0.15;
    const rGrad = ctx.createLinearGradient(0, midY - riverHalfH, 0, midY + riverHalfH);
    rGrad.addColorStop(0, "#0369a1");
    rGrad.addColorStop(0.5, "#0ea5e9");
    rGrad.addColorStop(1, "#0369a1");
    ctx.fillStyle = rGrad;
    ctx.fillRect(0, midY - riverHalfH, w, riverHalfH * 2);

    // Flowing river current lines
    ctx.strokeStyle = "rgba(224, 242, 254, 0.30)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const rx = ((this.simTime * 28 + i * (w / 4)) % (w + 40)) - 20;
      const ry = midY + (i - 1.5) * (riverHalfH * 0.42);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + 26, ry);
      ctx.stroke();
    }

    const wireX = sx(0);
    const bankAY = midY - halfSpanPx;
    const bankBY = midY + halfSpanPx;

    // Chamfered Horizontal EFB Corridor Capsule (±horizontalBufferM around span, matching Tab 1!)
    const bufPx = Math.max(12, sx(this.smooth.horizontalBufferM) - wireX);
    ctx.save();
    ctx.fillStyle = this.target.flightMode === "efb" ? "rgba(14, 165, 233, 0.22)" : "rgba(14, 165, 233, 0.08)";
    ctx.strokeStyle = this.target.flightMode === "efb" ? "rgba(56, 189, 248, 0.92)" : "rgba(56, 189, 248, 0.40)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 3]);
    drawRoundedRect(ctx, wireX - bufPx, Math.max(topSafe + 2, bankAY - 10), bufPx * 2, Math.min(plotH - 4, halfSpanPx * 2 + 20), Math.min(bufPx, 28));
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Fog edge & EFB trigger line across river
    const fogX = sx(-this.target.fogDistanceM);
    ctx.fillStyle = `rgba(226, 232, 240, ${(this.smooth.fogOpacity * 0.34).toFixed(2)})`;
    ctx.fillRect(fogX, topSafe, sx(EXIT_END_M) - fogX, plotH);

    ctx.strokeStyle = "rgba(251, 191, 36, 0.72)";
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(fogX, topSafe);
    ctx.lineTo(fogX, botSafe);
    ctx.stroke();

    const efbTrigX = sx(-this.target.efbAlertDistanceM);
    ctx.strokeStyle = "rgba(52, 211, 153, 0.72)";
    ctx.beginPath();
    ctx.moveTo(efbTrigX, topSafe);
    ctx.lineTo(efbTrigX, botSafe);
    ctx.stroke();
    ctx.setLineDash([]);

    // Anchor A (top bank) & Anchor B (bottom bank)
    const drawAnchorPad = (ax: number, ay: number, label: string, above: boolean) => {
      ctx.fillStyle = "#0284c7";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(ax, ay, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#e2e8f0";
      ctx.font = `700 ${isCompact ? 8 : 9}px system-ui, sans-serif`;
      ctx.fillText(label, ax + 7, above ? ay + 3 : ay + 3);
    };
    drawAnchorPad(wireX, bankAY, "Anchor A", true);
    drawAnchorPad(wireX, bankBY, "Anchor B", false);

    // Bare steel haul rope spanning Bank A -> Bank B with real aeroelastic sideways + S-wave wobble!
    const whipX = this.cableWhipAmp * Math.sin(this.simTime * 46) * 14;
    const haulStaticSwingPx = clamp(this.target.encounter.wires.haulLateralSwingM * 2.4, -bufPx * 0.45, bufPx * 0.45);
    const haulM1X = this.haulOsc.y1 * 3.4 + whipX;
    const haulM2X = this.haulOsc.y2 * 3.6;
    const haulVivX = Math.sin(this.haulOsc.vivPhase) * (this.smooth.windSpeedMs / 35) * 1.1;

    ctx.strokeStyle = this.impactFlash > 0.2 ? "#fde047" : "#0f172a";
    ctx.lineWidth = Math.max(2.2, (this.smooth.ropeDiameterMm / 20) * 3.0);
    strokeFlexibleCable(ctx, wireX, bankAY, wireX, bankBY, haulStaticSwingPx, 0, haulM1X, 0, haulM2X, 0, haulVivX, 0, 20);

    // Optional Upper Marker Cable bowing sideways with real 2-mode gust buffeting & S-wave whip!
    if (this.target.showMarkerCable) {
      const mkStaticSwingPx = this.smooth.windDirSign * clamp(this.smooth.gustLateralSwingM * 2.4, 0, bufPx * 0.84);
      const mkM1X = this.markerOsc.y1 * 4.2 + whipX * 0.6;
      const mkM2X = this.markerOsc.y2 * 4.6;
      const mkVivX = Math.sin(this.markerOsc.vivPhase) * (this.smooth.windSpeedMs / 35) * 1.8;

      // Still-air dashed chord
      ctx.strokeStyle = "rgba(255, 255, 255, 0.32)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(wireX, bankAY);
      ctx.lineTo(wireX, bankBY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Flexible multi-mode wind-bowed marker cable
      ctx.strokeStyle = this.target.isSpinner ? "#34d399" : "#fb923c";
      ctx.lineWidth = 2;
      strokeFlexibleCable(ctx, wireX, bankAY, wireX, bankBY, mkStaticSwingPx, 0, mkM1X, 0, mkM2X, 0, mkVivX, 0, 20);

      const dots = isCompact ? 7 : 11;
      for (let i = 1; i <= dots; i++) {
        const t = i / (dots + 1);
        const pt = evalFlexibleCablePt(t, wireX, bankAY, wireX, bankBY, mkStaticSwingPx, 0, mkM1X, 0, mkM2X, 0, mkVivX, 0);
        ctx.fillStyle = this.target.isSpinner ? "#10b981" : "#f97316";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isCompact ? 3 : 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Expanding river splash ring when downed!
    if (this.splashAge > 0 && this.splashAge < 2.2) {
      const r = 8 + this.splashAge * 26;
      const a = Math.max(0, 1 - this.splashAge / 2.2) * 0.75;
      ctx.strokeStyle = `rgba(224, 242, 254, ${a.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx(this.heliDistM), midY, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3D Smoke projected into X–Y
    for (const sm of this.smoke) {
      const a = Math.max(0, 1 - sm.life / sm.maxLife) * 0.55;
      ctx.fillStyle = `rgba(30, 41, 59, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx(sm.dx), sy(sm.dy), sm.r * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }

    // Proportional Top-Down Helicopter (true relative rotor disc size: R66 10.1m vs Mi-171E 21.3m!)
    const hx = sx(this.heliDistM);
    const isIntact = this.heliPhase === "flying";
    const rotorRadiusPx = clamp((this.target.helicopter.rotorDiameterM / 10.69) * (isCompact ? 12 : 16), 10, isCompact ? 24 : 33);
    const depthScale = isIntact
      ? 1 + clamp(this.heliAltM / 450, 0, 0.16)
      : clamp(1 - ((this.strikeAltM - this.heliAltM) / Math.max(1, this.strikeAltM - RIVER_DEPTH_M)) * 0.36, 0.62, 1);

    const coneMeters = this.target.flightMode === "efb" ? this.target.efbAlertDistanceM : this.target.fogDistanceM;
    const conePx = clamp(sx(this.heliDistM + coneMeters) - hx, 12, plotW * 0.42);

    const aero = this.target.climb.aero;
    const gustLatPx = isIntact ? Math.sin(this.simTime * 4.4) * aero.turbulenceIntensity * 3.2 : 0;
    const gustYaw = isIntact ? Math.cos(this.simTime * 5.2) * aero.turbulenceIntensity * 0.05 : 0;
    // Crab nose into crosswind (opposite wind vector) to hold valley centerline track!
    const crabHeading = -aero.crabAngleRad + gustYaw;

    drawHelicopterTopDown(ctx, this.target.helicopter, {
      x: hx,
      y: midY + gustLatPx,
      rotorRadiusPx,
      simTime: this.simTime,
      damaged: !isIntact,
      rotorIntact: isIntact,
      headingRad: isIntact ? crabHeading : this.heliPitchRad * 0.95,
      coneLen: isIntact ? conePx : 0,
      coneColor:
        this.heliHudState === "danger"
          ? "rgba(239, 68, 68, 0.45)"
          : this.target.flightMode === "efb"
            ? "rgba(16, 185, 129, 0.34)"
            : "rgba(250, 204, 21, 0.34)",
      dangerRing: this.heliHudState === "danger",
      depthScale
    });

    // Rotor diameter + crosswind crab badge next to helicopter
    ctx.fillStyle = "#f8fafc";
    ctx.font = `700 ${isCompact ? 8 : 9}px ui-monospace, SFMono-Regular, monospace`;
    ctx.textAlign = "center";
    const crabTag = Math.abs(aero.crabAngleDeg) >= 3 ? ` · Crab ${Math.abs(aero.crabAngleDeg).toFixed(0)}°` : "";
    ctx.fillText(`Ø${this.target.helicopter.rotorDiameterM.toFixed(1)}m${crabTag}`, hx, midY + gustLatPx + rotorRadiusPx * depthScale + 10);
    ctx.textAlign = "start";

    // Corridor width legend at bottom-left
    ctx.fillStyle = "#bae6fd";
    ctx.font = `600 ${isCompact ? 8 : 9}px system-ui, sans-serif`;
    ctx.fillText(`EFB Corridor ±${Math.round(this.smooth.horizontalBufferM)} m · Span ${this.target.spanM} m`, padL, h - 5);

    this.draw3DSparksAndDebris(ctx, (dx, dy) => ({ x: sx(dx), y: sy(dy) }), sx(this.flashDistM), midY);

    if (showTopHud) {
      this.drawFlightHud(ctx, w, isCompact);
    }
  }

  // =========================================================
  // VIEW 3: FRONT / COCKPIT ORTHOGRAPHIC (DOWN-VALLEY X–Z PLANE)
  // =========================================================
  private drawFrontCockpitView(pane: PaneRect): void {
    const ctx = this.ctx;
    const { w, h, showTopHud } = pane;
    const isCompact = w < 440 || h < 190;
    const topSafe = showTopHud ? (isCompact ? 42 : 50) : 26;
    const riverY = h - (isCompact ? 14 : 18);
    const fogOp = this.smooth.fogOpacity;
    const windMs = this.smooth.windSpeedMs;
    const dirSign = this.smooth.windDirSign;

    // Alpine sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, fogOp > 0.65 ? "#64748b" : "#1e3a5f");
    skyGrad.addColorStop(0.55, fogOp > 0.65 ? "#94a3b8" : "#4b79a1");
    skyGrad.addColorStop(1, "#cbd5e1");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // Steep V-shaped canyon cliffs framing the pilot's view
    const ax = w * 0.16;
    const bx = w * 0.84;
    const slopeTiltF = clamp(this.smooth.elevationDiffM / 250, -1, 1) * (h * 0.105);
    const aCliffY = clamp(h * 0.53 + slopeTiltF, h * 0.38, riverY - 24);
    const bCliffY = clamp(h * 0.53 - slopeTiltF, h * 0.38, riverY - 24);

    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.30);
    ctx.lineTo(ax, aCliffY);
    ctx.lineTo(w * 0.40, riverY);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#2b3749";
    ctx.beginPath();
    ctx.moveTo(w, h * 0.26);
    ctx.lineTo(bx, bCliffY);
    ctx.lineTo(w * 0.60, riverY);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // River floor
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(w * 0.38, riverY, w * 0.24, h - riverY);

    // Towers & wires spanning bank-to-bank directly across the windshield
    const towerH = Math.max(10, h * 0.08);
    const mastH = this.target.showMarkerCable ? Math.max(8, (this.smooth.towerExtensionM / 5) * (h * 0.06)) : 0;
    const aHubY = aCliffY - towerH;
    const bHubY = bCliffY - towerH;
    const aMastY = aHubY - mastH;
    const bMastY = bHubY - mastH;

    // EFB Ceiling Box across valley
    const efbCeilY = Math.max(topSafe + 18, Math.min(aMastY, bMastY) - (this.smooth.verticalBufferM / 300) * (h * 0.24));
    if (this.target.flightMode === "efb") {
      ctx.fillStyle = "rgba(14, 165, 233, 0.14)";
      ctx.fillRect(ax - 12, efbCeilY, bx - ax + 24, riverY - efbCeilY);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.90)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(ax - 12, efbCeilY, bx - ax + 24, riverY - efbCeilY);
      ctx.setLineDash([]);
    }

    // Left & right bank towers
    for (const [tx, cy, hy, my] of [
      [ax, aCliffY, aHubY, aMastY],
      [bx, bCliffY, bHubY, bMastY]
    ] as const) {
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx - 6, cy);
      ctx.lineTo(tx, hy);
      ctx.lineTo(tx + 6, cy);
      ctx.stroke();
      if (this.target.showMarkerCable) {
        ctx.strokeStyle = "#f97316";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(tx, hy);
        ctx.lineTo(tx, my);
        ctx.stroke();
      }
    }

    // Sagging dark steel haul rope across gorge with real vertical + S-wave aeroelastic wobbling!
    const whipY = this.cableWhipAmp * Math.sin(this.simTime * 46) * 14;
    const haulMidY = Math.min(riverY - 12, (aHubY + bHubY) / 2 + h * 0.13);
    const haulSagPxF = haulMidY - (aHubY + bHubY) / 2;
    const haulM1Y = -this.haulOsc.z1 * 3.8 + whipY * 0.65;
    const haulM2Y = -this.haulOsc.z2 * 4.2;
    const haulVivY = Math.sin(this.haulOsc.vivPhase) * (this.smooth.windSpeedMs / 35) * 1.3;

    ctx.strokeStyle = this.impactFlash > 0.2 ? "#fde047" : "#0f172a";
    ctx.lineWidth = Math.max(2.0, (this.smooth.ropeDiameterMm / 20) * 3.0);
    strokeFlexibleCable(ctx, ax, aHubY, bx, bHubY, 0, haulSagPxF, this.haulOsc.y1 * 1.8, haulM1Y, this.haulOsc.y2 * 1.8, haulM2Y, 0, haulVivY, 20);

    // Optional upper marker wire + spheres/spinners wobbling up/down/left/right in wind!
    const markerSagPxF = Math.min(h * 0.10, (this.smooth.gustVerticalSagM / 14) * (h * 0.08));
    const markerMidY = (aMastY + bMastY) / 2 + markerSagPxF;
    if (this.target.showMarkerCable) {
      const mkM1Y = -this.markerOsc.z1 * 4.8 + whipY * 0.45;
      const mkM2Y = -this.markerOsc.z2 * 5.2;
      const mkVivY = Math.sin(this.markerOsc.vivPhase) * (this.smooth.windSpeedMs / 35) * 2.1;

      ctx.strokeStyle = this.target.isSpinner ? "#34d399" : "#fb923c";
      ctx.lineWidth = 1.9;
      strokeFlexibleCable(ctx, ax, aMastY, bx, bMastY, dirSign * 4, markerSagPxF, this.markerOsc.y1 * 2.6, mkM1Y, this.markerOsc.y2 * 2.8, mkM2Y, 0, mkVivY, 20);

      const cnt = isCompact ? 7 : 11;
      for (let i = 1; i <= cnt; i++) {
        const t = i / (cnt + 1);
        const pt = evalFlexibleCablePt(t, ax, aMastY, bx, bMastY, dirSign * 4, markerSagPxF, this.markerOsc.y1 * 2.6, mkM1Y, this.markerOsc.y2 * 2.8, mkM2Y, 0, mkVivY);
        ctx.fillStyle = this.target.isSpinner ? "#10b981" : "#f97316";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isCompact ? 3.5 : 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Back fog layer behind aircraft
    this.drawFogLayer(ctx, w, h, fogOp * 0.55, 0, 7);

    // Selected Helicopter approaching head-on down the center of the gorge!
    const distFrac = clamp((this.heliDistM - APPROACH_START_M) / (0 - APPROACH_START_M), 0, 1);
    const perspScale = (isCompact ? 0.45 : 0.56) + distFrac * (isCompact ? 0.48 : 0.62);
    const encMkZFront = this.target.encounter.wires.markerZ;
    const mapZToY = (altM: number) => {
      if (altM < 0) {
        return lerp(haulMidY, riverY - 4, clamp(-altM / Math.abs(RIVER_DEPTH_M), 0, 1));
      }
      const refCeilM = Math.max(100, this.smooth.verticalBufferM + 35);
      if (this.target.showMarkerCable && encMkZFront > 1.5 && altM <= encMkZFront) {
        return lerp(haulMidY, markerMidY, clamp(altM / encMkZFront, 0, 1));
      }
      if (this.target.showMarkerCable && encMkZFront > 1.5) {
        return lerp(markerMidY, topSafe + 14, clamp((altM - encMkZFront) / Math.max(20, refCeilM - encMkZFront), 0, 1));
      }
      return lerp(haulMidY, topSafe + 14, clamp(altM / refCeilM, 0, 1));
    };

    const hy = mapZToY(this.heliAltM);
    const isIntact = this.heliPhase === "flying";

    for (const sm of this.smoke) {
      const a = Math.max(0, 1 - sm.life / sm.maxLife) * 0.55;
      ctx.fillStyle = `rgba(30, 41, 59, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(w * 0.5 + sm.dy * 1.4, mapZToY(sm.dz), sm.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    const turbF = this.target.climb.aero.turbulenceIntensity;
    const bankIntoWind = -this.target.climb.aero.crabAngleRad * 0.25;
    const gustRoll = Math.sin(this.simTime * 4.8) * (0.03 + turbF * 0.11) + Math.cos(this.simTime * 8.3) * turbF * 0.04;
    const gustSwayX = isIntact ? Math.sin(this.simTime * 3.7) * turbF * 5.0 : 0;
    const gustHeaveY = isIntact ? Math.cos(this.simTime * 5.5) * turbF * 2.6 : 0;

    drawHelicopterFrontView(ctx, this.target.helicopter, {
      x: w * 0.5 + gustSwayX,
      y: hy + gustHeaveY,
      scale: perspScale,
      rollRad: isIntact ? bankIntoWind + gustRoll : this.heliPitchRad * 0.9,
      simTime: this.simTime,
      damaged: !isIntact,
      rotorIntact: isIntact,
      dangerRing: this.heliHudState === "danger"
    });

    this.draw3DSparksAndDebris(ctx, (_dx, dy, dz) => ({ x: w * 0.5 + dy * 1.8, y: mapZToY(dz) }), w * 0.5, mapZToY(this.flashAltM));

    // Front valley fog veil obscuring the wire realistically!
    this.drawFogLayer(ctx, w, h, fogOp * 0.72, 7, this.fogPuffs.length);
    if (windMs > 2) this.drawWindStreamlines(ctx, w, h, windMs, this.target.windDir);

    // Distance-to-wire readout at bottom-left of Front / Cockpit pane
    const remM = Math.max(0, Math.round(-this.heliDistM));
    const rangeTxt = this.heliPhase === "flying"
      ? (remM > 0 ? `Range to wire: ${remM} m` : "Crossing cable plane")
      : "WIRE IMPACT";
    ctx.save();
    ctx.font = `700 ${isCompact ? 8.5 : 9.5}px ui-monospace, SFMono-Regular, monospace`;
    const rtw = ctx.measureText(rangeTxt).width + 10;
    ctx.fillStyle = this.heliPhase === "flying" ? "rgba(15, 23, 42, 0.75)" : "rgba(153, 27, 27, 0.90)";
    drawRoundedRect(ctx, 8, h - 22, rtw, 16, 4);
    ctx.fill();
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(rangeTxt, 13, h - 11);
    ctx.restore();

    if (showTopHud) {
      this.drawFlightHud(ctx, w, isCompact);
    }
  }

  // =========================================================
  // VIEW 4: SCENIC ILLUSTRATED HIMALAYAN GORGE
  // =========================================================
  private drawScenicView(pane: PaneRect): void {
    const ctx = this.ctx;
    const { w, h, showTopHud } = pane;
    const isCompact = w < 460 || h < 200;
    const showInset = w >= 480 && h >= 210 && this.target.showMarkerCable;
    const fogOp = this.smooth.fogOpacity;
    const windMs = this.smooth.windSpeedMs;
    const dirSign = this.smooth.windDirSign;

    const topSafe = showTopHud ? (isCompact ? 40 : 46) : 24;
    const ax = w * 0.17;
    const bx = w * (isCompact ? 0.83 : 0.77);
    const riverY = h - (isCompact ? 11 : 16);
    const slopeTiltS = clamp(this.smooth.elevationDiffM / 250, -1, 1) * (h * 0.095);
    const aCliffY = clamp(h * 0.63 + slopeTiltS, h * 0.48, riverY - 26);
    const bCliffY = clamp(h * 0.63 - slopeTiltS, h * 0.48, riverY - 26);

    const towerH = Math.max(10, h * 0.08);
    const mastH = this.target.showMarkerCable
      ? Math.max(8, Math.min(h * 0.105, (this.smooth.towerExtensionM / 5) * (h * 0.055)))
      : 0;
    const aHubY = aCliffY - towerH;
    const bHubY = bCliffY - towerH;
    const aMastTopY = aHubY - mastH;
    const bMastTopY = bHubY - mastH;

    const minHeliY = topSafe + (isCompact ? 11 : 15);
    const ceilTopLimit = minHeliY + (isCompact ? 12 : 16);
    const highestWireRef = this.target.showMarkerCable ? Math.min(aMastTopY, bMastTopY) : Math.min(aHubY, bHubY);
    const ceilBotLimit = Math.max(ceilTopLimit + 8, highestWireRef - (isCompact ? 7 : 10));
    const bufFrac = clamp((this.smooth.verticalBufferM - 50) / 250, 0, 1);
    const efbCeilY = lerp(ceilBotLimit, ceilTopLimit, bufFrac);

    const spanScale = clamp(this.target.spanM / 500, 0.7, 1.35);
    const avgMastTopY = (aMastTopY + bMastTopY) / 2;
    const avgHubY = (aHubY + bHubY) / 2;
    const markerSagPx = Math.min(h * 0.13, Math.max(5, (this.smooth.gustVerticalSagM / 14) * (h * 0.095)));
    const markerActualMidY = avgMastTopY + markerSagPx;

    const minSepPx = this.target.showMarkerCable ? (isCompact ? 12 : 19) : 0;
    const haulActualMidY = Math.min(
      riverY - (isCompact ? 9 : 14),
      Math.max(avgHubY + h * 0.105 * spanScale, this.target.showMarkerCable ? markerActualMidY + minSepPx : avgHubY + h * 0.105 * spanScale)
    );

    // Sky & Snow Peaks
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, fogOp > 0.65 ? "#64748b" : "#1e3a5f");
    skyGrad.addColorStop(0.48, fogOp > 0.65 ? "#94a3b8" : "#4b79a1");
    skyGrad.addColorStop(1, "#cbd5e1");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "rgba(241, 245, 249, 0.40)";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.56);
    ctx.lineTo(w * 0.14, h * 0.30);
    ctx.lineTo(w * 0.26, h * 0.42);
    ctx.lineTo(w * 0.42, h * 0.22);
    ctx.lineTo(w * 0.56, h * 0.38);
    ctx.lineTo(w * 0.72, h * 0.25);
    ctx.lineTo(w * 0.88, h * 0.40);
    ctx.lineTo(w, h * 0.32);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(51, 65, 85, 0.50)";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.64);
    ctx.lineTo(w * 0.24, h * 0.48);
    ctx.lineTo(w * 0.49, h * 0.62);
    ctx.lineTo(w * 0.76, h * 0.44);
    ctx.lineTo(w, h * 0.54);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Cliffs & River
    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.moveTo(0, aCliffY - h * 0.03);
    ctx.lineTo(ax + w * 0.03, aCliffY);
    ctx.lineTo(w * 0.40, riverY);
    ctx.lineTo(w * 0.40, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#2b3749";
    ctx.beginPath();
    ctx.moveTo(w, bCliffY - h * 0.04);
    ctx.lineTo(bx - w * 0.03, bCliffY);
    ctx.lineTo(w * 0.58, riverY);
    ctx.lineTo(w * 0.58, h);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#0284c7";
    ctx.beginPath();
    ctx.moveTo(w * 0.38, riverY);
    ctx.quadraticCurveTo(w * 0.49, riverY + 5, w * 0.60, riverY);
    ctx.lineTo(w * 0.62, h);
    ctx.lineTo(w * 0.36, h);
    ctx.closePath();
    ctx.fill();

    // 3D EFB Box
    const bufHPad = Math.min(w * 0.10, (this.smooth.horizontalBufferM / 300) * (w * 0.065));
    const efbX0 = Math.max(10, ax - bufHPad);
    const efbX1 = Math.min(showInset ? w - 138 : w - 10, bx + bufHPad);
    if (this.target.flightMode === "efb") {
      ctx.save();
      ctx.fillStyle = "rgba(14, 165, 233, 0.14)";
      ctx.fillRect(efbX0, efbCeilY, efbX1 - efbX0, riverY - 4 - efbCeilY);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.92)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(efbX0, efbCeilY, efbX1 - efbX0, riverY - 4 - efbCeilY);
      ctx.setLineDash([]);
      if (w >= 340) {
        const ceilLabel = isCompact
          ? `EFB (+${Math.round(this.smooth.verticalBufferM)}m V)`
          : `EFB CEILING (+${Math.round(this.smooth.verticalBufferM)} m V · ±${Math.round(this.smooth.horizontalBufferM)} m H)`;
        ctx.font = `700 ${isCompact ? 8.5 : 10}px system-ui, sans-serif`;
        const tw = Math.min(efbX1 - efbX0 - 14, ctx.measureText(ceilLabel).width);
        const pillX = (efbX0 + efbX1 - tw - 10) / 2;
        ctx.fillStyle = "rgba(12, 74, 110, 0.88)";
        drawRoundedRect(ctx, pillX, efbCeilY + 4, tw + 10, 15, 4);
        ctx.fill();
        ctx.fillStyle = "#e0f2fe";
        ctx.fillText(ceilLabel, pillX + 5, efbCeilY + 14.5, tw);
      }
      ctx.restore();
    }

    // Towers + Windsock
    const strain = describeTowerStrain(this.smooth.gustTowerMomentKNm);
    const whipOffset = this.cableWhipAmp * Math.sin(this.simTime * 46) * 14;
    const drawTower = (tx: number, baseY: number, hubY: number, topY: number) => {
      if (this.target.showMarkerCable && strain.severity !== "low" && windMs > 3) {
        ctx.fillStyle = strain.severity === "high" ? "rgba(239, 68, 68, 0.30)" : "rgba(249, 115, 22, 0.24)";
        ctx.beginPath();
        ctx.arc(tx, hubY + 3, strain.severity === "high" ? 15 : 11, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(tx - 7, baseY + 2);
      ctx.lineTo(tx, hubY);
      ctx.lineTo(tx + 7, baseY + 2);
      ctx.stroke();

      let tipX = tx;
      if (this.target.showMarkerCable) {
        tipX = tx + (this.smooth.gustTowerMomentKNm / 100) * 3.0 * dirSign;
        ctx.strokeStyle = strain.severity === "high" ? "#ef4444" : "#f97316";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(tx, hubY);
        ctx.lineTo(tipX, topY);
        ctx.stroke();
      }
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(tx, hubY, 3.2, 0, Math.PI * 2);
      ctx.fill();
      return tipX;
    };
    const aMastTipX = drawTower(ax, aCliffY, aHubY, aMastTopY);
    const bMastTipX = drawTower(bx, bCliffY, bHubY, bMastTopY);

    const sockX = Math.max(isCompact ? 30 : 40, ax - (isCompact ? 18 : 28));
    this.drawWindSock(ctx, sockX, aCliffY - 1, windMs, dirSign, isCompact);

    // Lower Steel Haul / Tuin Rope with real 2-DOF elastic left/right/up/down + S-wave wobble!
    const haulSagPxS = haulActualMidY - avgHubY;
    const haulStaticDxS = dirSign * (windMs / 35) * 4.5;
    const haulM1DxS = this.haulOsc.y1 * 2.6 + whipOffset * 0.25;
    const haulM1DyS = -this.haulOsc.z1 * 3.8 + whipOffset * 0.6;
    const haulM2DxS = this.haulOsc.y2 * 2.8;
    const haulM2DyS = -this.haulOsc.z2 * 4.0;
    const haulVivDyS = Math.sin(this.haulOsc.vivPhase) * (windMs / 35) * 1.4;

    ctx.strokeStyle = this.impactFlash > 0.2 ? "#fde047" : "#0f172a";
    ctx.lineWidth = Math.max(2.0, Math.min(4.6, (this.smooth.ropeDiameterMm / 20) * 3.1));
    strokeFlexibleCable(ctx, ax, aHubY, bx, bHubY, haulStaticDxS, haulSagPxS, haulM1DxS, haulM1DyS, haulM2DxS, haulM2DyS, 0, haulVivDyS, 20);

    // Optional Upper Marker Cable wobbling dynamically left/right/up/down with S-wave eddies!
    if (this.target.showMarkerCable) {
      const swingPx = Math.min(w * 0.075, (this.smooth.gustLateralSwingM / 14) * (w * 0.048));
      const mkStaticDxS = dirSign * swingPx;
      const mkM1DxS = this.markerOsc.y1 * 3.6 + whipOffset * 0.3;
      const mkM1DyS = -this.markerOsc.z1 * 4.6 + whipOffset * 0.4;
      const mkM2DxS = this.markerOsc.y2 * 3.8;
      const mkM2DyS = -this.markerOsc.z2 * 4.8;
      const mkVivDyS = Math.sin(this.markerOsc.vivPhase) * (windMs / 35) * 2.2;

      if (windMs > 4) {
        const stillSagPx = Math.min(h * 0.13, Math.max(5, (this.target.stillSagM / 14) * (h * 0.095)));
        ctx.save();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
        ctx.lineWidth = 1.0;
        ctx.setLineDash([4, 4]);
        strokeFlexibleCable(ctx, aMastTipX, aMastTopY, bMastTipX, bMastTopY, 0, stillSagPx, 0, 0, 0, 0, 0, 0, 14);
        ctx.restore();
      }

      ctx.strokeStyle = this.target.isSpinner ? "#34d399" : "#fb923c";
      ctx.lineWidth = 2;
      strokeFlexibleCable(ctx, aMastTipX, aMastTopY, bMastTipX, bMastTopY, mkStaticDxS, markerSagPx, mkM1DxS, mkM1DyS, mkM2DxS, mkM2DyS, 0, mkVivDyS, 20);

      const drawCount = Math.min(isCompact ? 8 : 13, Math.max(5, Math.round(this.target.markerCount)));
      for (let i = 1; i <= drawCount; i++) {
        const t = i / (drawCount + 1);
        const pt = evalFlexibleCablePt(t, aMastTipX, aMastTopY, bMastTipX, bMastTopY, mkStaticDxS, markerSagPx, mkM1DxS, mkM1DyS, mkM2DxS, mkM2DyS, 0, mkVivDyS);
        if (this.target.isSpinner) {
          const spinAngle = this.simTime * (2.5 + windMs * 0.45) + i * 0.8;
          const vaneW = Math.max(1.5, Math.abs(Math.cos(spinAngle)) * 6);
          ctx.fillStyle = Math.cos(spinAngle) >= 0 ? "#f97316" : "#f8fafc";
          ctx.fillRect(pt.x - vaneW / 2, pt.y - 4.5, vaneW, 9);
        } else {
          ctx.fillStyle = "#f97316";
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isCompact ? 3.6 : 4.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Map 3D (heliDistM, heliAltM) cleanly onto Scenic canvas so distM=0 hits mid-span wire!
    const impactX = (ax + bx) * 0.49;
    const mapX = (distM: number) =>
      distM <= 0
        ? lerp(w * 0.06, impactX, (distM - APPROACH_START_M) / (0 - APPROACH_START_M))
        : lerp(impactX, w * 0.94, distM / EXIT_END_M);
    const encMkZScenic = this.target.encounter.wires.markerZ;
    const mapY = (altM: number) => {
      if (altM < 0) return lerp(haulActualMidY - 2, riverY - 4, clamp(-altM / Math.abs(RIVER_DEPTH_M), 0, 1));
      const refTopM = Math.max(120, this.smooth.verticalBufferM + 30);
      if (this.target.showMarkerCable && encMkZScenic > 1.5 && altM <= encMkZScenic) {
        return lerp(haulActualMidY - 2, markerActualMidY, clamp(altM / encMkZScenic, 0, 1));
      }
      if (this.target.showMarkerCable && encMkZScenic > 1.5) {
        return lerp(markerActualMidY, minHeliY, clamp((altM - encMkZScenic) / Math.max(20, refTopM - encMkZScenic), 0, 1));
      }
      return lerp(haulActualMidY - 2, minHeliY, clamp(altM / refTopM, 0, 1));
    };

    this.drawFogLayer(ctx, w, h, fogOp * 0.65, 0, 8);
    if (windMs > 1.5) this.drawWindStreamlines(ctx, w, h, windMs, this.target.windDir);
    if (this.target.downdraftMs >= 0.8) {
      this.drawDowndraftArrows(ctx, ax, bx, topSafe + 12, haulActualMidY - 8, this.target.downdraftMs);
    }

    for (const sm of this.smoke) {
      const a = Math.max(0, 1 - sm.life / sm.maxLife) * 0.55;
      ctx.fillStyle = `rgba(30, 41, 59, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(mapX(sm.dx), mapY(sm.dz), sm.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    const hx = mapX(this.heliDistM);
    const hy = mapY(this.heliAltM);
    const isIntact = this.heliPhase === "flying";
    const coneLen =
      this.target.flightMode === "efb"
        ? Math.min(w * 0.28, (this.target.efbAlertDistanceM / 1000) * (w * 0.24))
        : Math.min(w * 0.18, (this.target.fogDistanceM / 250) * (w * 0.16));

    const turbS = this.target.climb.aero.turbulenceIntensity;
    const scenicHeave = isIntact ? Math.sin(this.simTime * 5.6) * turbS * 3.2 + Math.cos(this.simTime * 8.9) * turbS * 1.5 : 0;
    const scenicPitchGust = isIntact ? Math.sin(this.simTime * 6.1) * turbS * 0.055 : 0;

    drawHelicopterOnCanvas(ctx, this.target.helicopter, {
      x: hx,
      y: hy + scenicHeave,
      pitchRad: this.heliPitchRad + scenicPitchGust,
      scale: isCompact ? 0.72 : 0.96,
      simTime: this.simTime,
      damaged: !isIntact,
      rotorIntact: isIntact,
      coneLen: isIntact ? coneLen : 0,
      coneColor:
        this.heliHudState === "danger"
          ? "rgba(239, 68, 68, 0.50)"
          : this.target.flightMode === "efb"
            ? "rgba(16, 185, 129, 0.40)"
            : "rgba(250, 204, 21, 0.38)",
      dangerRing: this.heliHudState === "danger"
    });

    this.draw3DSparksAndDebris(ctx, (dx, _dy, dz) => ({ x: mapX(dx), y: mapY(dz) }), mapX(this.flashDistM), mapY(this.flashAltM));
    this.drawFogLayer(ctx, w, h, fogOp * 0.48, 8, this.fogPuffs.length);

    if (showTopHud) {
      this.drawFlightHud(ctx, w, isCompact);
    }
    if (showInset) {
      const insetW = 122;
      const insetH = 92;
      this.drawEndOnBlowoutInset(ctx, w - insetW - 8, h - insetH - 6, insetW, insetH, dirSign);
    }
  }

  private draw3DSparksAndDebris(
    ctx: CanvasRenderingContext2D,
    project: (dx: number, dy: number, dz: number) => { x: number; y: number },
    flashX: number,
    flashY: number
  ): void {
    // Sheared rotor blade fragments
    for (const d of this.debris) {
      const p = project(d.dx, d.dy, d.dz);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(d.ang);
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-d.len / 2, 0);
      ctx.lineTo(d.len / 2, 0);
      ctx.stroke();
      ctx.restore();
    }

    // Electric impact flash
    if (this.impactFlash > 0.02) {
      ctx.save();
      const rad = 26 * this.impactFlash + 9;
      const flashGrad = ctx.createRadialGradient(flashX, flashY, 2, flashX, flashY, rad);
      flashGrad.addColorStop(0, `rgba(255, 255, 255, ${this.impactFlash.toFixed(2)})`);
      flashGrad.addColorStop(0.45, `rgba(253, 224, 71, ${(this.impactFlash * 0.85).toFixed(2)})`);
      flashGrad.addColorStop(1, "rgba(249, 115, 22, 0)");
      ctx.fillStyle = flashGrad;
      ctx.beginPath();
      ctx.arc(flashX, flashY, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Ballistic metallic spark shower
    if (this.sparks.length > 0) {
      ctx.save();
      ctx.lineCap = "round";
      for (const sp of this.sparks) {
        const a = Math.max(0, 1 - sp.life / sp.maxLife);
        const p1 = project(sp.dx, sp.dy, sp.dz);
        const p0 = project(sp.dx - sp.vx * 0.04, sp.dy - sp.vy * 0.04, sp.dz - sp.vz * 0.04);
        ctx.strokeStyle =
          sp.hue === "white"
            ? `rgba(255, 255, 255, ${a.toFixed(2)})`
            : sp.hue === "gold"
              ? `rgba(253, 224, 71, ${a.toFixed(2)})`
              : `rgba(249, 115, 22, ${a.toFixed(2)})`;
        ctx.lineWidth = sp.size * (0.4 + 0.6 * a);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p0.x, p0.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawDowndraftArrows(
    ctx: CanvasRenderingContext2D,
    ax: number,
    bx: number,
    yTop: number,
    yBot: number,
    downdraftMs: number
  ): void {
    const intensity = Math.min(1, downdraftMs / 5);
    ctx.save();
    ctx.strokeStyle = `rgba(251, 191, 36, ${(0.28 + intensity * 0.42).toFixed(2)})`;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) {
      const cx = lerp(ax + 20, bx - 20, (i + 0.5) / 4);
      const cycle = (this.simTime * (0.55 + intensity * 0.8) + i * 0.27) % 1;
      const y = lerp(yTop, Math.max(yTop + 14, yBot - 14), cycle);
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.lineTo(cx, y + 12);
      ctx.moveTo(cx - 3, y + 8.5);
      ctx.lineTo(cx, y + 12);
      ctx.lineTo(cx + 3, y + 8.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawWindSock(
    ctx: CanvasRenderingContext2D,
    x: number,
    baseY: number,
    windMs: number,
    dirSign: number,
    isCompact: boolean
  ): void {
    const poleH = isCompact ? 18 : 24;
    const topY = baseY - poleH;
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = isCompact ? 1.5 : 2;
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, topY);
    ctx.stroke();

    const infl = Math.min(1, windMs / 18);
    const sockLen = (isCompact ? 12 : 17) + infl * (isCompact ? 6 : 9);
    const droop = (1 - infl) * (isCompact ? 11 : 15);
    const flutter = Math.sin(this.simTime * (4 + windMs * 0.35)) * (1.1 + infl * 2.0);
    const tipX = x + dirSign * sockLen;
    const tipY = topY + droop + flutter;

    ctx.fillStyle = "#f97316";
    ctx.beginPath();
    ctx.moveTo(x, topY - 3.2);
    ctx.lineTo(tipX, tipY - 1.3);
    ctx.lineTo(tipX, tipY + 1.3);
    ctx.lineTo(x, topY + 3.2);
    ctx.closePath();
    ctx.fill();
  }

  private drawWindStreamlines(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    windMs: number,
    windDir: WindDirection
  ): void {
    const intensity = Math.min(1, windMs / 30);
    const count = Math.max(6, Math.round(this.streaks.length * intensity * 0.85));
    const dir = windDir === "ltr" ? 1 : -1;

    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < count; i++) {
      const s = this.streaks[i]!;
      const x1 = s.x * w;
      const y1 = s.y * h;
      const len = s.len * w * (0.5 + intensity * 0.8);
      const x2 = x1 + dir * len;
      const wave = Math.sin(this.simTime * 3 + s.phase) * (1.8 + intensity * 3.2);
      const grad = ctx.createLinearGradient(x1, y1, x2, y1);
      grad.addColorStop(0, "rgba(255, 255, 255, 0)");
      grad.addColorStop(0.5, `rgba(224, 242, 254, ${(s.alpha * (0.35 + intensity * 0.65)).toFixed(2)})`);
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1 + intensity * 1.2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, y1 + wave, x2, y1);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFogLayer(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    layerAlpha: number,
    startIdx: number,
    endIdx: number
  ): void {
    if (layerAlpha < 0.04) return;
    ctx.save();
    for (let i = startIdx; i < endIdx && i < this.fogPuffs.length; i++) {
      const f = this.fogPuffs[i]!;
      const cx = f.x * w;
      const cy = f.y * h;
      const r = Math.max(f.rx * w, f.ry * h);
      const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      const a = Math.min(0.80, layerAlpha * f.alphaMul);
      grad.addColorStop(0, `rgba(241, 245, 249, ${a.toFixed(2)})`);
      grad.addColorStop(0.55, `rgba(226, 232, 240, ${(a * 0.55).toFixed(2)})`);
      grad.addColorStop(1, "rgba(226, 232, 240, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, f.rx * w * 1.35, f.ry * h * 1.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFlightHud(ctx: CanvasRenderingContext2D, w: number, isCompact: boolean): void {
    const pad = 8;
    const maxW = Math.min(w - (w >= 470 ? 150 : 16), isCompact ? 290 : 350);
    const boxH = isCompact ? 30 : 36;
    const enc = this.target.encounter;
    const c = enc.climb;
    const hName = this.target.helicopter.shortName;

    let headline = `${hName} · GS ${Math.round(c.groundSpeedKt)} kt · ROC ${c.netRocMs.toFixed(1)} m/s`;
    let detail = enc.summaryDetail;

    let bg = "rgba(15, 23, 42, 0.82)";
    let accent = "#38bdf8";

    if (this.heliHudState === "strike") {
      bg = "rgba(153, 27, 27, 0.95)";
      accent = "#fde047";
      if (enc.isDoubleStrike) {
        headline =
          this.hitCount >= 2
            ? `DOUBLE STRIKE (2/2)! ${hName} HIT BOTH WIRES`
            : `IMPACT 1/2 (${enc.firstHit?.wire === "marker" ? "MARKER" : "HAUL"}) — FALLING TO 2ND WIRE`;
      } else {
        headline = enc.summaryHeadline;
      }
      detail = enc.summaryDetail;
    } else if (enc.outcome === "duck_under_hazard" || enc.outcome === "near_miss") {
      bg = "rgba(146, 64, 14, 0.90)";
      accent = "#fde047";
      headline = enc.summaryHeadline;
      detail = enc.summaryDetail;
    } else if (this.heliHudState === "danger") {
      bg = "rgba(153, 27, 27, 0.88)";
      accent = "#fca5a5";
      headline = enc.summaryHeadline;
      detail = enc.summaryDetail;
    } else if (this.heliHudState === "climbing" || this.heliHudState === "safe") {
      bg = "rgba(6, 78, 59, 0.88)";
      accent = "#6ee7b7";
      headline = enc.summaryHeadline;
      detail = enc.summaryDetail;
    }

    ctx.save();
    ctx.fillStyle = bg;
    drawRoundedRect(ctx, pad, pad, maxW, boxH, 6);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(pad, pad + 5, 3.5, boxH - 10);

    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${isCompact ? 9.8 : 11.0}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(headline, pad + 10, pad + (isCompact ? 12.5 : 15), maxW - 16);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = `400 ${isCompact ? 8.8 : 9.8}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(detail, pad + 10, pad + (isCompact ? 24.5 : 28.5), maxW - 16);
    ctx.restore();
  }

  private drawEndOnBlowoutInset(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    boxW: number,
    boxH: number,
    dirSign: number
  ): void {
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, x, y, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "700 9.5px system-ui, -apple-system, sans-serif";
    ctx.fillText("END-ON WIND SWING", x + 8, y + 14);

    const pivotX = x + boxW / 2;
    const pivotY = y + 23;
    const armLen = 37;
    const angleRad = (this.smooth.blowoutAngleDeg * Math.PI) / 180;
    const oscRad = Math.sin(this.simTime * 3.2) * (this.smooth.windSpeedMs / 35) * 0.08;
    const finalAngle = dirSign * Math.min(Math.PI * 0.48, angleRad + oscRad);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(pivotX, pivotY);
    ctx.lineTo(pivotX, pivotY + armLen);
    ctx.stroke();
    ctx.setLineDash([]);

    const bobX = pivotX + Math.sin(finalAngle) * armLen;
    const bobY = pivotY + Math.cos(finalAngle) * armLen;
    ctx.strokeStyle = this.target.isSpinner ? "#34d399" : "#fb923c";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(pivotX, pivotY);
    ctx.lineTo(bobX, bobY);
    ctx.stroke();

    ctx.fillStyle = this.target.isSpinner ? "#10b981" : "#f97316";
    ctx.beginPath();
    ctx.arc(bobX, bobY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 10px ui-monospace, SFMono-Regular, monospace";
    ctx.textAlign = "center";
    ctx.fillText(`${this.smooth.blowoutAngleDeg.toFixed(0)}° · ${this.smooth.gustLateralSwingM.toFixed(1)} m`, x + boxW / 2, y + boxH - 17);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "400 8.8px system-ui, -apple-system, sans-serif";
    ctx.fillText(this.target.windDir === "ltr" ? "Wind L → R" : "Wind R → L", x + boxW / 2, y + boxH - 6);
    ctx.textAlign = "start";
    ctx.restore();
  }

  private drawBottomTelemetryStrip(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    isCompact: boolean
  ): void {
    const windDesc = describeWindStrength(this.smooth.windSpeedMs);
    const fogDesc = describeFogVisibility(this.target.fogDistanceM);
    const arrow = this.target.windDir === "ltr" ? "→" : "←";
    const c = this.target.climb;
    const barH = isCompact ? 20 : 24;

    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
    ctx.fillRect(0, h - barH, w, barH);

    ctx.fillStyle = "#f8fafc";
    ctx.font = `600 ${isCompact ? 9.2 : 10.2}px system-ui, -apple-system, sans-serif`;
    const markerInfo = this.target.showMarkerCable ? `Swing ${this.smooth.gustLateralSwingM.toFixed(1)}m` : `Unmarked rope`;
    const slopeTag =
      Math.abs(this.target.elevationDiffM) >= 5
        ? ` | Slope ${this.target.encounter.wires.slopeAngleDeg >= 0 ? "+" : ""}${this.target.encounter.wires.slopeAngleDeg.toFixed(1)}° (ΔE ${this.target.elevationDiffM > 0 ? "+" : ""}${Math.round(this.target.elevationDiffM)}m)`
        : "";
    const leftText = isCompact
      ? `Wind ${arrow}${Math.round(this.smooth.windSpeedMs)}m/s · DA ${Math.round(c.densityAltitudeM)}m · ROC ${c.netRocMs.toFixed(1)}m/s · ${markerInfo}`
      : `Wind ${arrow} ${Math.round(this.smooth.windSpeedMs)} m/s (${windDesc.kmh} km/h) | DA ${Math.round(c.densityAltitudeM).toLocaleString("en-US")} m (${c.oatC.toFixed(1)}°C) | ROC ${c.netRocMs.toFixed(1)} m/s${slopeTag} | ${fogDesc.label} (${this.target.fogDistanceM} m)`;
    ctx.fillText(leftText, 10, h - (isCompact ? 6.5 : 8), w - 20);
    ctx.restore();
  }
}
