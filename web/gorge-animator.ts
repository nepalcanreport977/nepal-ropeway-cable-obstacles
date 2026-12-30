import {
  computeHelicopterPassState,
  describeFogVisibility,
  describeTowerStrain,
  describeWindStrength,
  type FlightMode,
  type WindDirection
} from "./sandbox-helpers.js";

export interface GorgeVisualState {
  spanM: number;
  altitudeM: number;
  windSpeedMs: number;
  windDir: WindDirection;
  towerExtensionM: number;
  speedKnots: number;
  fogDistanceM: number;
  efbAlertDistanceM: number;
  horizontalBufferM: number;
  verticalBufferM: number;
  ropeDiameterMm: number;
  flightMode: FlightMode;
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

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function quadPoint(
  t: number,
  x0: number,
  y0: number,
  xc: number,
  yc: number,
  x1: number,
  y1: number
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * x0 + 2 * u * t * xc + t * t * x1,
    y: u * u * y0 + 2 * u * t * yc + t * t * y1
  };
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
  };
  private streaks: WindStreak[] = [];
  private fogPuffs: FogPuff[] = [];
  private playing = true;
  private visible = false;
  private rafId: number | null = null;
  private lastTs = 0;
  private simTime = 0;
  private heliProgress = 0.08;
  private resizeObserver: ResizeObserver | null = null;
  private cssWidth = 640;
  private cssHeight = 320;
  private reducedMotion = false;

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
      windDirSign: initial.windDir === "ltr" ? 1 : -1
    };

    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    // Deterministic particle seeds so animation looks balanced on every device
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
    const modeChanged = next.flightMode !== this.target.flightMode;
    this.target = { ...next };
    if (modeChanged) {
      this.heliProgress = 0.04;
    }
    if (!this.playing || this.reducedMotion) {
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
    this.heliProgress = 0.02;
    this.playing = true;
    if (this.visible) {
      this.lastTs = 0;
      this.startLoop();
    } else {
      this.drawFrame();
    }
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

    const motionScale = this.reducedMotion ? 0.15 : 1;
    this.simTime += dt * motionScale;

    // Advance wind streaks in exact wind direction
    const windVel = (this.smooth.windSpeedMs / 35) * 0.72 * motionScale;
    const dir = this.target.windDir === "ltr" ? 1 : -1;
    for (const s of this.streaks) {
      s.x += dir * windVel * s.speedMul * dt;
      if (s.x > 1.15) s.x = -0.15;
      if (s.x < -0.15) s.x = 1.15;
    }

    // Drift valley fog banks gently with the wind
    const fogVel = (0.015 + (this.smooth.windSpeedMs / 35) * 0.09) * motionScale;
    for (const f of this.fogPuffs) {
      f.x += dir * fogVel * f.speedMul * dt;
      if (f.x > 1.25) f.x = -0.25;
      if (f.x < -0.25) f.x = 1.25;
    }

    // Advance helicopter pass speed scaled smoothly with groundspeed (60..135 kt)
    const passRate = (0.065 + ((this.target.speedKnots - 60) / 75) * 0.065) * motionScale;
    this.heliProgress += passRate * dt;
    if (this.heliProgress > 1.06) {
      this.heliProgress = -0.04;
    }
  }

  private drawFrame(): void {
    const ctx = this.ctx;
    const w = this.cssWidth;
    const h = this.cssHeight;
    if (w < 20 || h < 20) return;

    const isCompact = w < 460;
    const showInset = w >= 470;
    const fogOp = this.smooth.fogOpacity;
    const windMs = this.smooth.windSpeedMs;
    const dirSign = this.smooth.windDirSign;

    // 1. Alpine Sky Gradient (mutes subtly when fog is thick)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, fogOp > 0.65 ? "#64748b" : "#1e3a5f");
    skyGrad.addColorStop(0.45, fogOp > 0.65 ? "#94a3b8" : "#4b79a1");
    skyGrad.addColorStop(1, "#cbd5e1");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // 2. Distant Himalayan Snow Peaks Silhouette
    ctx.save();
    ctx.fillStyle = "rgba(241, 245, 249, 0.42)";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.52);
    ctx.lineTo(w * 0.14, h * 0.24);
    ctx.lineTo(w * 0.26, h * 0.36);
    ctx.lineTo(w * 0.42, h * 0.16);
    ctx.lineTo(w * 0.56, h * 0.32);
    ctx.lineTo(w * 0.72, h * 0.19);
    ctx.lineTo(w * 0.88, h * 0.34);
    ctx.lineTo(w, h * 0.26);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Mid-distance forested mountain ridges
    ctx.fillStyle = "rgba(51, 65, 85, 0.52)";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.58);
    ctx.lineTo(w * 0.24, h * 0.40);
    ctx.lineTo(w * 0.49, h * 0.56);
    ctx.lineTo(w * 0.76, h * 0.37);
    ctx.lineTo(w, h * 0.48);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Foreground Gorge Cliffs & Glacial River
    const ax = w * (isCompact ? 0.16 : 0.18);
    const bx = w * (isCompact ? 0.84 : 0.79);
    const aCliffY = h * 0.56;
    const bCliffY = h * 0.52;
    const riverY = h * 0.90;

    // Left granite cliff
    const cliffGradL = ctx.createLinearGradient(0, aCliffY, w * 0.45, h);
    cliffGradL.addColorStop(0, "#475569");
    cliffGradL.addColorStop(1, "#1e293b");
    ctx.fillStyle = cliffGradL;
    ctx.beginPath();
    ctx.moveTo(0, aCliffY - h * 0.03);
    ctx.lineTo(ax + w * 0.03, aCliffY);
    ctx.lineTo(w * 0.41, riverY);
    ctx.lineTo(w * 0.41, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Right granite cliff
    const cliffGradR = ctx.createLinearGradient(w, bCliffY, w * 0.55, h);
    cliffGradR.addColorStop(0, "#3f4f63");
    cliffGradR.addColorStop(1, "#1e293b");
    ctx.fillStyle = cliffGradR;
    ctx.beginPath();
    ctx.moveTo(w, bCliffY - h * 0.04);
    ctx.lineTo(bx - w * 0.03, bCliffY);
    ctx.lineTo(w * 0.59, riverY);
    ctx.lineTo(w * 0.59, h);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Shimmering Himalayan glacial river at bottom of gorge
    const riverGrad = ctx.createLinearGradient(w * 0.40, riverY, w * 0.60, h);
    riverGrad.addColorStop(0, "#38bdf8");
    riverGrad.addColorStop(1, "#0284c7");
    ctx.fillStyle = riverGrad;
    ctx.beginPath();
    ctx.moveTo(w * 0.39, riverY);
    ctx.quadraticCurveTo(w * 0.50, riverY + 6, w * 0.61, riverY);
    ctx.lineTo(w * 0.63, h);
    ctx.lineTo(w * 0.37, h);
    ctx.closePath();
    ctx.fill();

    // Subtle river ripples
    ctx.strokeStyle = "rgba(255, 255, 255, 0.38)";
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      const rx = w * (0.45 + i * 0.045) + Math.sin(this.simTime * 2 + i) * 4;
      const ry = riverY + 8 + i * 6;
      if (ry < h - 4) {
        ctx.beginPath();
        ctx.moveTo(rx - 8, ry);
        ctx.lineTo(rx + 8, ry);
        ctx.stroke();
      }
    }

    // 4. 3D EFB Clearance Envelope (when EFB mode active, or faint reference in visual mode)
    const bufVScale = (this.smooth.verticalBufferM / 150) * (h * 0.24);
    const efbCeilY = Math.max(h * 0.14, Math.min(aCliffY, bCliffY) - h * 0.07 - bufVScale);
    const bufHPad = Math.min(w * 0.12, (this.smooth.horizontalBufferM / 300) * (w * 0.075));
    const efbX0 = Math.max(10, ax - bufHPad);
    const efbX1 = Math.min(w - 10, bx + bufHPad);
    const efbBotY = Math.min(riverY - 8, Math.max(aCliffY, bCliffY) + h * 0.24);

    if (this.target.flightMode === "efb") {
      ctx.save();
      ctx.fillStyle = "rgba(14, 165, 233, 0.14)";
      ctx.fillRect(efbX0, efbCeilY, efbX1 - efbX0, efbBotY - efbCeilY);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.92)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(efbX0, efbCeilY, efbX1 - efbX0, efbBotY - efbCeilY);
      ctx.setLineDash([]);

      // Clearance ceiling label
      ctx.fillStyle = "rgba(12, 74, 110, 0.85)";
      const ceilLabel = `EFB CEILING (+${Math.round(this.smooth.verticalBufferM)} m V · ±${Math.round(this.smooth.horizontalBufferM)} m H)`;
      ctx.font = `700 ${isCompact ? 9.5 : 10.5}px system-ui, -apple-system, sans-serif`;
      const tw = ctx.measureText(ceilLabel).width;
      drawRoundedRect(ctx, efbX0 + 6, efbCeilY + 4, tw + 12, 18, 4);
      ctx.fill();
      ctx.fillStyle = "#e0f2fe";
      ctx.fillText(ceilLabel, efbX0 + 12, efbCeilY + 16);
      ctx.restore();
    }

    // 5. Steel Anchor Towers + Mast Extension (Δh) + Strain Glow
    const towerH = h * 0.085;
    const mastH = Math.max(10, (this.smooth.towerExtensionM / 5) * (h * 0.068));
    const aHubY = aCliffY - towerH;
    const bHubY = bCliffY - towerH;
    const aMastTopY = aHubY - mastH;
    const bMastTopY = bHubY - mastH;

    const strain = describeTowerStrain(this.smooth.gustTowerMomentKNm);
    const strainPulse = 0.55 + 0.45 * Math.sin(this.simTime * 5);

    const drawTower = (tx: number, baseY: number, hubY: number, topY: number) => {
      // Tower overturning strain halo if high/moderate moment
      if (strain.severity !== "low" && windMs > 3) {
        const haloColor =
          strain.severity === "high"
            ? `rgba(239, 68, 68, ${(0.22 + 0.22 * strainPulse).toFixed(2)})`
            : `rgba(249, 115, 22, ${(0.16 + 0.14 * strainPulse).toFixed(2)})`;
        ctx.fillStyle = haloColor;
        ctx.beginPath();
        ctx.arc(tx, hubY + 4, strain.severity === "high" ? 18 : 13, 0, Math.PI * 2);
        ctx.fill();
      }

      // Steel A-frame legs
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(tx - 8, baseY + 2);
      ctx.lineTo(tx, hubY);
      ctx.lineTo(tx + 8, baseY + 2);
      ctx.moveTo(tx - 5, baseY - towerH * 0.42);
      ctx.lineTo(tx + 5, baseY - towerH * 0.42);
      ctx.stroke();

      // Tower mast extension (Δh) with subtle wind deflection
      const bendPx = (this.smooth.gustTowerMomentKNm / 100) * 3.5 * dirSign * (0.85 + 0.15 * Math.sin(this.simTime * 3.5));
      ctx.strokeStyle = strain.severity === "high" ? "#ef4444" : "#f97316";
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(tx, hubY);
      ctx.lineTo(tx + bendPx, topY);
      ctx.stroke();

      // Anchor hub pulley
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(tx, hubY, 3.6, 0, Math.PI * 2);
      ctx.fill();

      return tx + bendPx;
    };

    const aMastTipX = drawTower(ax, aCliffY, aHubY, aMastTopY);
    const bMastTipX = drawTower(bx, bCliffY, bHubY, bMastTopY);

    // 6. Animated Wind Sock on Left Rim showing Wind Direction & Speed
    this.drawWindSock(ctx, ax - (isCompact ? 22 : 34), aCliffY - 2, windMs, dirSign);

    // 7. Animated Load-Bearing Steel Haul Cable (lower) & Upper Marker Cable (swaying in wind)
    const spanScale = Math.max(0.65, Math.min(1.45, this.target.spanM / 500));
    const gustOsc = Math.sin(this.simTime * (1.8 + windMs * 0.09)) * (0.14 + (windMs / 35) * 0.12);
    const flutter = Math.sin(this.simTime * 5.2) * (windMs / 35) * 2.2;

    // Lower heavy haul cable (deep sag, heavier damping)
    const haulMidX = (ax + bx) / 2 + dirSign * (windMs / 35) * 5;
    const haulMidY = Math.max(aHubY, bHubY) + h * 0.19 * spanScale + Math.sin(this.simTime * 1.4) * (windMs / 35) * 3.5;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = Math.max(2.0, Math.min(4.6, (this.smooth.ropeDiameterMm / 20) * 3.2));
    ctx.beginPath();
    ctx.moveTo(ax, aHubY);
    ctx.quadraticCurveTo(haulMidX, haulMidY, bx, bHubY);
    ctx.stroke();

    // Upper marker cable (physics-driven vertical sag + sideways perspective sway)
    const sagPx = Math.min(h * 0.23, Math.max(8, (this.smooth.gustVerticalSagM / 14) * (h * 0.17)));
    const swingPx = Math.min(w * 0.09, (this.smooth.gustLateralSwingM / 14) * (w * 0.055));
    const markerMidX = (aMastTipX + bMastTipX) / 2 + dirSign * swingPx * (0.85 + gustOsc);
    const markerMidY = (aMastTopY + bMastTopY) / 2 + sagPx * 2 + flutter;

    // Draw faint still-air reference curve when wind > 4 m/s so user sees the cable move!
    if (windMs > 4) {
      const stillSagPx = Math.min(h * 0.23, Math.max(8, (this.target.stillSagM / 14) * (h * 0.17)));
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.26)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(aMastTipX, aMastTopY);
      ctx.quadraticCurveTo((aMastTipX + bMastTipX) / 2, (aMastTopY + bMastTopY) / 2 + stillSagPx * 2, bMastTipX, bMastTopY);
      ctx.stroke();
      ctx.restore();
    }

    // Active swaying marker cable
    ctx.strokeStyle = this.target.isSpinner ? "#34d399" : "#fb923c";
    ctx.lineWidth = this.target.isSpinner ? 1.8 : 2.1;
    ctx.beginPath();
    ctx.moveTo(aMastTipX, aMastTopY);
    ctx.quadraticCurveTo(markerMidX, markerMidY, bMastTipX, bMastTopY);
    ctx.stroke();

    // Draw markers (orange spheres OR spinning reflective vanes)
    const drawCount = Math.min(isCompact ? 9 : 14, Math.max(5, Math.round(this.target.markerCount)));
    for (let i = 1; i <= drawCount; i++) {
      const t = i / (drawCount + 1);
      const pt = quadPoint(t, aMastTipX, aMastTopY, markerMidX, markerMidY, bMastTipX, bMastTopY);
      if (this.target.isSpinner) {
        // Aerodynamic spinner vane rotating faster with wind speed
        const spinAngle = this.simTime * (2.5 + windMs * 0.45) + i * 0.8;
        const vaneW = Math.max(1.5, Math.abs(Math.cos(spinAngle)) * 6.5);
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(dirSign * (this.smooth.blowoutAngleDeg * Math.PI) / 360);
        ctx.fillStyle = Math.cos(spinAngle) >= 0 ? "#f97316" : "#f8fafc";
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = 0.8;
        ctx.fillRect(-vaneW / 2, -5.5, vaneW, 11);
        ctx.strokeRect(-vaneW / 2, -5.5, vaneW, 11);
        ctx.restore();
      } else {
        // International-orange 600 mm ICAO aviation marker sphere with 3D specular highlight
        const r = isCompact ? 4.4 : 5.4;
        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#9a3412";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
        ctx.beginPath();
        ctx.arc(pt.x - r * 0.3, pt.y - r * 0.3, r * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 8. Back Fog Layer (behind helicopter, rolling over valley cables)
    this.drawFogLayer(ctx, w, h, fogOp * 0.72, 0, 8);

    // 9. Animated Wind Streamlines (clearly showing direction & force)
    if (windMs > 1.5) {
      this.drawWindStreamlines(ctx, w, h, windMs, this.target.windDir);
    }

    // 10. Animated Airbus H125 Helicopter + Forward Alert/Visibility Cone
    const heli = computeHelicopterPassState(this.heliProgress, {
      mode: this.target.flightMode,
      speedKnots: this.target.speedKnots,
      fogDistanceM: this.target.fogDistanceM,
      efbAlertDistanceM: this.target.efbAlertDistanceM
    });
    const hx = heli.xNorm * w;
    const hy = heli.yNorm * h;
    this.drawHelicopter(ctx, hx, hy, heli.pitchRad, heli.alertState, w, isCompact);

    // 11. Front Valley Fog Veil (partially obscures cables when fog is dense!)
    this.drawFogLayer(ctx, w, h, fogOp * 0.55, 8, this.fogPuffs.length);

    // 12. HUD Overlays (Top-Left Flight Alert Pill, Top-Right End-On Blowout Inset, Bottom Wind Badge)
    this.drawFlightHud(ctx, heli, w, isCompact);
    if (showInset) {
      this.drawEndOnBlowoutInset(ctx, w - 134, 10, 124, 106, dirSign);
    }
    this.drawBottomTelemetryStrip(ctx, w, h, isCompact);
  }

  private drawWindSock(
    ctx: CanvasRenderingContext2D,
    x: number,
    baseY: number,
    windMs: number,
    dirSign: number
  ): void {
    const poleH = 26;
    const topY = baseY - poleH;
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, topY);
    ctx.stroke();

    // Sock inflates horizontally as wind increases; droops when calm
    const infl = Math.min(1, windMs / 18);
    const sockLen = 18 + infl * 10;
    const droop = (1 - infl) * 16;
    const flutter = Math.sin(this.simTime * (4 + windMs * 0.35)) * (1.2 + infl * 2.2);
    const tipX = x + dirSign * sockLen;
    const tipY = topY + droop + flutter;

    // Draw striped orange/white cone
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, topY - 3.5);
    ctx.lineTo(tipX, tipY - 1.4);
    ctx.lineTo(tipX, tipY + 1.4);
    ctx.lineTo(x, topY + 3.5);
    ctx.closePath();
    ctx.fillStyle = "#f97316";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(lerp(x, tipX, 0.45), lerp(topY - 3, tipY - 1.2, 0.45));
    ctx.lineTo(lerp(x, tipX, 0.45), lerp(topY + 3, tipY + 1.2, 0.45));
    ctx.stroke();
    ctx.restore();
  }

  private drawWindStreamlines(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    windMs: number,
    windDir: WindDirection
  ): void {
    const intensity = Math.min(1, windMs / 30);
    const count = Math.max(6, Math.round(this.streaks.length * intensity));
    const dir = windDir === "ltr" ? 1 : -1;

    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < count; i++) {
      const s = this.streaks[i]!;
      const x1 = s.x * w;
      const y1 = s.y * h;
      const len = s.len * w * (0.55 + intensity * 0.85);
      const x2 = x1 + dir * len;
      const wave = Math.sin(this.simTime * 3 + s.phase) * (2 + intensity * 4);

      const grad = ctx.createLinearGradient(x1, y1, x2, y1);
      grad.addColorStop(0, "rgba(255, 255, 255, 0)");
      grad.addColorStop(0.5, `rgba(224, 242, 254, ${(s.alpha * (0.35 + intensity * 0.65)).toFixed(2)})`);
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");

      ctx.strokeStyle = grad;
      ctx.lineWidth = 1 + intensity * 1.4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, y1 + wave, x2, y1);
      ctx.stroke();

      // Tiny wind arrowhead on strongest ribbons
      if (i % 4 === 0 && windMs >= 8) {
        const ax = x2 - dir * 4;
        ctx.strokeStyle = `rgba(224, 242, 254, ${(s.alpha * intensity * 0.85).toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(ax - dir * 4, y1 - 2.6);
        ctx.lineTo(ax, y1);
        ctx.lineTo(ax - dir * 4, y1 + 2.6);
        ctx.stroke();
      }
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
      const a = Math.min(0.82, layerAlpha * f.alphaMul);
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

  private drawHelicopter(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    pitchRad: number,
    alertState: string,
    w: number,
    isCompact: boolean
  ): void {
    const scale = isCompact ? 0.82 : 1.05;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(pitchRad);

    // Forward visibility / EFB alert cone projecting right (direction of flight)
    const isEfb = this.target.flightMode === "efb";
    const coneLen = isEfb
      ? Math.min(w * 0.28, (this.target.efbAlertDistanceM / 1000) * (w * 0.24))
      : Math.min(w * 0.18, (this.target.fogDistanceM / 250) * (w * 0.16));

    const coneGrad = ctx.createLinearGradient(12 * scale, 0, coneLen, 0);
    if (alertState === "fog_danger") {
      coneGrad.addColorStop(0, "rgba(239, 68, 68, 0.52)");
      coneGrad.addColorStop(1, "rgba(239, 68, 68, 0)");
    } else if (isEfb) {
      coneGrad.addColorStop(0, "rgba(16, 185, 129, 0.42)");
      coneGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
    } else {
      coneGrad.addColorStop(0, "rgba(250, 204, 21, 0.40)");
      coneGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
    }
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(10 * scale, 0);
    ctx.lineTo(coneLen, -coneLen * 0.28);
    ctx.lineTo(coneLen, coneLen * 0.28);
    ctx.closePath();
    ctx.fill();

    // Danger pulsing ring if in fog strike zone
    if (alertState === "fog_danger") {
      const r = (18 + 8 * Math.sin(this.simTime * 14)) * scale;
      ctx.strokeStyle = "rgba(239, 68, 68, 0.9)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Main rotor mast & animated blur disc
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(0, -4 * scale);
    ctx.lineTo(0, -11 * scale);
    ctx.stroke();

    const rotorSpan = (22 + Math.sin(this.simTime * 42) * 3) * scale;
    ctx.strokeStyle = "rgba(15, 23, 42, 0.78)";
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.moveTo(-rotorSpan, -11 * scale);
    ctx.lineTo(rotorSpan, -11 * scale);
    ctx.stroke();

    // Tail boom & tail rotor
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2.6 * scale;
    ctx.beginPath();
    ctx.moveTo(-9 * scale, -1 * scale);
    ctx.lineTo(-27 * scale, -3.5 * scale);
    ctx.stroke();

    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(-27 * scale, -8.5 * scale);
    ctx.lineTo(-27 * scale, 1.5 * scale);
    ctx.stroke();

    // Fuselage body (white/red Himalayan utility H125 livery)
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14 * scale, 6.5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Red stripe along belly
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(-10 * scale, 1 * scale, 19 * scale, 2.6 * scale);

    // Cockpit tinted glass windshield
    ctx.fillStyle = "#0284c7";
    ctx.beginPath();
    ctx.ellipse(7.5 * scale, -1.5 * scale, 5.5 * scale, 3.6 * scale, 0.25, -Math.PI * 0.55, Math.PI * 0.45);
    ctx.fill();

    // Landing skids
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.moveTo(-9 * scale, 9.5 * scale);
    ctx.lineTo(12 * scale, 9.5 * scale);
    ctx.moveTo(-4 * scale, 6 * scale);
    ctx.lineTo(-5 * scale, 9.5 * scale);
    ctx.moveTo(5 * scale, 6 * scale);
    ctx.lineTo(6 * scale, 9.5 * scale);
    ctx.stroke();

    // Blinking anti-collision strobe
    if (Math.sin(this.simTime * 9) > 0.35) {
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(-26 * scale, -7 * scale, 2.4 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawFlightHud(
    ctx: CanvasRenderingContext2D,
    heli: ReturnType<typeof computeHelicopterPassState>,
    w: number,
    isCompact: boolean
  ): void {
    const pad = 10;
    const maxW = Math.min(w - (isCompact ? 20 : 156), 310);
    const boxH = isCompact ? 34 : 38;

    let bg = "rgba(15, 23, 42, 0.80)";
    let accent = "#38bdf8";
    if (heli.alertState === "fog_danger") {
      bg = "rgba(153, 27, 27, 0.90)";
      accent = "#fca5a5";
    } else if (heli.alertState === "efb_alert" || heli.alertState === "safe_clearance") {
      bg = "rgba(6, 78, 59, 0.88)";
      accent = "#6ee7b7";
    } else if (heli.alertState === "fog_caution") {
      bg = "rgba(146, 64, 14, 0.88)";
      accent = "#fcd34d";
    }

    ctx.save();
    ctx.fillStyle = bg;
    drawRoundedRect(ctx, pad, pad, maxW, boxH, 6);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(pad, pad + 5, 3.5, boxH - 10);

    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${isCompact ? 10.5 : 11.5}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(heli.hudHeadline, pad + 10, pad + (isCompact ? 14 : 16), maxW - 16);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = `400 ${isCompact ? 9.5 : 10.2}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(heli.hudDetail, pad + 10, pad + (isCompact ? 27 : 30), maxW - 16);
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
    const pivotY = y + 26;
    const armLen = 46;
    const angleRad = (this.smooth.blowoutAngleDeg * Math.PI) / 180;
    const oscRad = Math.sin(this.simTime * 3.2) * (this.smooth.windSpeedMs / 35) * 0.08;
    const finalAngle = dirSign * Math.min(Math.PI * 0.48, angleRad + oscRad);

    // Vertical still-air dashed plumb line
    ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(pivotX, pivotY);
    ctx.lineTo(pivotX, pivotY + armLen);
    ctx.stroke();
    ctx.setLineDash([]);

    // Swung pendulum cable
    const bobX = pivotX + Math.sin(finalAngle) * armLen;
    const bobY = pivotY + Math.cos(finalAngle) * armLen;

    ctx.strokeStyle = this.target.isSpinner ? "#34d399" : "#fb923c";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(pivotX, pivotY);
    ctx.lineTo(bobX, bobY);
    ctx.stroke();

    // Pivot dot & cable marker bob
    ctx.fillStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.arc(pivotX, pivotY, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = this.target.isSpinner ? "#10b981" : "#f97316";
    ctx.beginPath();
    ctx.arc(bobX, bobY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Numeric angle + sideways meters readout
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 10px ui-monospace, SFMono-Regular, monospace";
    const readout = `${this.smooth.blowoutAngleDeg.toFixed(0)}° · ${this.smooth.gustLateralSwingM.toFixed(1)} m`;
    ctx.textAlign = "center";
    ctx.fillText(readout, x + boxW / 2, y + boxH - 17);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "400 8.8px system-ui, -apple-system, sans-serif";
    const dirArrow = this.target.windDir === "ltr" ? "Wind L → R" : "Wind R → L";
    ctx.fillText(dirArrow, x + boxW / 2, y + boxH - 6);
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

    const barH = isCompact ? 22 : 24;
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    ctx.fillRect(0, h - barH, w, barH);

    ctx.fillStyle = "#f8fafc";
    ctx.font = `600 ${isCompact ? 9.5 : 10.5}px system-ui, -apple-system, sans-serif`;
    const leftText = isCompact
      ? `Wind ${arrow} ${Math.round(this.smooth.windSpeedMs)} m/s · Swing ${this.smooth.gustLateralSwingM.toFixed(1)}m (${this.smooth.blowoutAngleDeg.toFixed(0)}°) · Fog ${this.target.fogDistanceM}m`
      : `Wind ${arrow} ${Math.round(this.smooth.windSpeedMs)} m/s (${windDesc.kmh} km/h, ${windDesc.label})  |  ${fogDesc.label} (${this.target.fogDistanceM} m)  |  Tower load: ${this.smooth.gustTowerMomentKNm.toFixed(1)} kN·m`;
    ctx.fillText(leftText, 10, h - (isCompact ? 7 : 8), w - 20);
    ctx.restore();
  }
}
