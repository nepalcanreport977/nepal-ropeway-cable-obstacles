import {
  evaluateMarkerCableSuite,
  renderFogVsEfbSvg,
  renderGorgeCrossSectionSvg,
  renderMarkerCableMechanicsSvg,
  renderWspsComparisonSvg,
  type MarkerCableSuiteEntry
} from "../src/figures.js";
import {
  getHelicopterById,
  NEPAL_HELICOPTERS,
  type HelicopterSilhouetteId
} from "../src/helicopters.js";
import {
  analyzeHelicopterClimb,
  analyzeTwoWireEncounter,
  compareRopeAgainstWsps,
  solarBeaconBudget
} from "../src/physics.js";
import type { CableSpan } from "../src/types.js";
import { spanToSandboxConfig } from "./resilience.js";
import { GorgePhysicsAnimator } from "./gorge-animator.js";
import { renderHelicopterProfileSvg } from "./helicopter-art.js";
import type { ActiveLayout } from "./layout-mode.js";
import {
  describeFogVisibility,
  describeMarkerPlainRow,
  describeWindStrength,
  resolveEffectiveCameraMode,
  type CameraViewMode,
  type FlightMode,
  type WindDirection
} from "./sandbox-helpers.js";

export interface SandboxParams {
  helicopterId: HelicopterSilhouetteId;
  spanM: number;
  altitudeM: number;
  elevationDiffM: number;
  tempOffsetC: number;
  windSpeedMs: number;
  windDir: WindDirection;
  alongTrackWindMs: number;
  downdraftMs: number;
  weightPercent: number;
  towerExtensionM: number;
  speedKnots: number;
  fogDistanceM: number;
  efbAlertDistanceM: number;
  horizontalBufferM: number;
  verticalBufferM: number;
  ropeDiameterMm: number;
  winterPsh: number;
  autonomyDays: number;
  flightMode: FlightMode;
  showMarkerCable: boolean;
  selectedCableIndex: number;
}

export const DOLAKHA_BASELINE: SandboxParams = {
  helicopterId: "h125",
  spanM: 500,
  altitudeM: 2200,
  elevationDiffM: 0,
  tempOffsetC: 0,
  windSpeedMs: 25,
  windDir: "ltr",
  alongTrackWindMs: 0,
  downdraftMs: 1.5,
  weightPercent: 90,
  towerExtensionM: 5,
  speedKnots: 100,
  fogDistanceM: 100,
  efbAlertDistanceM: 800,
  horizontalBufferM: 300,
  verticalBufferM: 150,
  ropeDiameterMm: 20,
  winterPsh: 2.0,
  autonomyDays: 7,
  flightMode: "visual",
  showMarkerCable: false,
  selectedCableIndex: 0
};

export const SANDBOX_PRESETS: Record<string, SandboxParams> = {
  dolakha: { ...DOLAKHA_BASELINE },
  dolakha_efb: {
    ...DOLAKHA_BASELINE,
    flightMode: "efb",
    showMarkerCable: true
  },
  double_strike: {
    helicopterId: "h125",
    spanM: 500,
    altitudeM: 2200,
    elevationDiffM: 0,
    tempOffsetC: 0,
    windSpeedMs: 10,
    windDir: "ltr",
    alongTrackWindMs: 0,
    downdraftMs: 1.5,
    weightPercent: 90,
    towerExtensionM: 5,
    speedKnots: 80,
    fogDistanceM: 200,
    efbAlertDistanceM: 800,
    horizontalBufferM: 300,
    verticalBufferM: 150,
    ropeDiameterMm: 20,
    winterPsh: 2.0,
    autonomyDays: 7,
    flightMode: "visual",
    showMarkerCable: true,
    selectedCableIndex: 1
  },
  hot_r66: {
    helicopterId: "r66",
    spanM: 450,
    altitudeM: 2800,
    elevationDiffM: 120,
    tempOffsetC: 15,
    windSpeedMs: 18,
    windDir: "ltr",
    alongTrackWindMs: 8,
    downdraftMs: 2.5,
    weightPercent: 95,
    towerExtensionM: 5,
    speedKnots: 95,
    fogDistanceM: 120,
    efbAlertDistanceM: 800,
    horizontalBufferM: 300,
    verticalBufferM: 150,
    ropeDiameterMm: 18,
    winterPsh: 2.0,
    autonomyDays: 7,
    flightMode: "visual",
    showMarkerCable: false,
    selectedCableIndex: 0
  }
};

type DownloadFn = (filename: string, data: string | Uint8Array, mime: string) => void;
type TableMode = "easy" | "engineering";
type MobileSliderGroup = "heli" | "wind" | "rope";

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing sandbox element #${id}`);
  return el as T;
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clearNode(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function mountSafeSvg(container: HTMLElement, svgString: string, cssClass = "sandbox-svg"): void {
  clearNode(container);
  const doc = new DOMParser().parseFromString(svgString, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg" || doc.getElementsByTagName("parsererror").length > 0) {
    container.appendChild(makeEl("p", "hint", "Could not render SVG figure."));
    return;
  }
  const imported = document.importNode(root, true);
  imported.setAttribute("class", cssClass);
  container.appendChild(imported);
}

let currentParams: SandboxParams = { ...DOLAKHA_BASELINE };
let tableMode: TableMode = "easy";
let mobileSliderGroup: MobileSliderGroup = "heli";
let stagePinned = false;
let userToggledPin = false;
let requestedCameraMode: CameraViewMode = "scenic";
let currentActiveLayout: ActiveLayout = "laptop";
let registeredSpansCache: CableSpan[] = [];
let loadedSpanId: string | null = null;
let sandboxActivated = false;

function applyPinVisuals(): void {
  const pinBtn = byId("btn-sb-pin");
  byId("sb-stage-card").classList.toggle("stage-pinned", stagePinned);
  pinBtn.classList.toggle("active", stagePinned);
  pinBtn.textContent = stagePinned ? "Pinned ✓" : "Pin Top";
  pinBtn.setAttribute("aria-pressed", String(stagePinned));
}

function getEffectiveCameraMode(): CameraViewMode {
  return resolveEffectiveCameraMode(requestedCameraMode, currentActiveLayout);
}

function syncCameraButtons(): void {
  const effective = getEffectiveCameraMode();
  document.querySelectorAll<HTMLButtonElement>("[data-cam-mode]").forEach((btn) => {
    const active = btn.dataset.camMode === effective;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  const canvasEl = document.getElementById("sb-gorge-canvas");
  if (canvasEl) {
    canvasEl.classList.toggle("gorge-canvas-quad", effective === "quad");
  }
}

export function syncSandboxLayout(layout: ActiveLayout): void {
  currentActiveLayout = layout;
  if (!userToggledPin) {
    stagePinned = layout === "phone";
    applyPinVisuals();
  }
  syncCameraButtons();
  if (animator) {
    scheduleSandboxRender();
    window.setTimeout(() => animator?.resizeCanvas(), 40);
  }
}
let animator: GorgePhysicsAnimator | null = null;
let renderRaf: number | null = null;
let latestSvgs: Record<"fig1" | "fig2" | "fig3" | "fig4", string> = {
  fig1: "",
  fig2: "",
  fig3: "",
  fig4: ""
};

function populateHelicopterSelect(): void {
  const select = byId<HTMLSelectElement>("sb-heli-model");
  clearNode(select);
  for (const h of NEPAL_HELICOPTERS) {
    const opt = document.createElement("option");
    opt.value = h.id;
    opt.textContent = `${h.name} (${h.seaLevelRocMs.toFixed(1)} m/s · ${h.serviceCeilingM.toLocaleString("en-US")} m)`;
    select.appendChild(opt);
  }
}

function renderHelicopterCard(heliId: HelicopterSilhouetteId): void {
  const h = getHelicopterById(heliId);
  mountSafeSvg(byId("sb-heli-art"), renderHelicopterProfileSvg(h), "heli-profile-svg");
  byId("sb-heli-engine").textContent = h.engineSummary;
  byId("sb-heli-ops").textContent = `Nepal use: ${h.nepalOperators}`;
  byId("sb-heli-specs").textContent =
    `Cruise ${h.cruiseSpeedKt} kt · HOGE ${h.hogeCeilingM.toLocaleString("en-US")} m · Ceiling ${h.serviceCeilingM.toLocaleString("en-US")} m · SL ROC ${h.seaLevelRocMs.toFixed(1)} m/s`;
  byId("sb-heli-sources").textContent = `Sources: ${h.sources}`;
}

function writeSlidersFromParams(p: SandboxParams): void {
  byId<HTMLSelectElement>("sb-heli-model").value = p.helicopterId;
  byId<HTMLInputElement>("sb-span").value = String(p.spanM);
  byId<HTMLInputElement>("sb-alt").value = String(p.altitudeM);
  byId<HTMLInputElement>("sb-slope").value = String(p.elevationDiffM);
  byId<HTMLInputElement>("sb-temp").value = String(p.tempOffsetC);
  byId<HTMLInputElement>("sb-wind").value = String(p.windSpeedMs);
  byId<HTMLInputElement>("sb-along-wind").value = String(p.alongTrackWindMs);
  byId<HTMLInputElement>("sb-downdraft").value = String(p.downdraftMs);
  byId<HTMLInputElement>("sb-weight").value = String(p.weightPercent);
  byId<HTMLInputElement>("sb-mast").value = String(p.towerExtensionM);
  byId<HTMLInputElement>("sb-speed").value = String(p.speedKnots);
  byId<HTMLInputElement>("sb-fog").value = String(p.fogDistanceM);
  byId<HTMLInputElement>("sb-efb").value = String(p.efbAlertDistanceM);
  byId<HTMLInputElement>("sb-buf-h").value = String(p.horizontalBufferM);
  byId<HTMLInputElement>("sb-buf-v").value = String(p.verticalBufferM);
  byId<HTMLInputElement>("sb-rope").value = String(p.ropeDiameterMm);
  byId<HTMLInputElement>("sb-psh").value = String(p.winterPsh);
  byId<HTMLInputElement>("sb-days").value = String(p.autonomyDays);
  syncToggleButtons(p);
  renderHelicopterCard(p.helicopterId);
}

function syncToggleButtons(p: SandboxParams): void {
  const setPressed = (id: string, active: boolean) => {
    const el = byId(id);
    el.classList.toggle("active", active);
    el.setAttribute("aria-pressed", String(active));
  };
  setPressed("btn-wind-ltr", p.windDir === "ltr");
  setPressed("btn-wind-rtl", p.windDir === "rtl");
  setPressed("btn-flight-efb", p.flightMode === "efb");
  setPressed("btn-flight-visual", p.flightMode === "visual");
  setPressed("btn-marker-on", p.showMarkerCable);
  setPressed("btn-marker-off", !p.showMarkerCable);

  document.querySelectorAll<HTMLButtonElement>("[data-sb-cable]").forEach((btn) => {
    const active = p.showMarkerCable && Number(btn.dataset.sbCable) === p.selectedCableIndex;
    btn.classList.toggle("active", active);
    btn.classList.toggle("cable-chip-muted", !p.showMarkerCable);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function readParamsFromSliders(): SandboxParams {
  return {
    ...currentParams,
    helicopterId: byId<HTMLSelectElement>("sb-heli-model").value as HelicopterSilhouetteId,
    spanM: Number(byId<HTMLInputElement>("sb-span").value),
    altitudeM: Number(byId<HTMLInputElement>("sb-alt").value),
    elevationDiffM: Number(byId<HTMLInputElement>("sb-slope").value),
    tempOffsetC: Number(byId<HTMLInputElement>("sb-temp").value),
    windSpeedMs: Number(byId<HTMLInputElement>("sb-wind").value),
    alongTrackWindMs: Number(byId<HTMLInputElement>("sb-along-wind").value),
    downdraftMs: Number(byId<HTMLInputElement>("sb-downdraft").value),
    weightPercent: Number(byId<HTMLInputElement>("sb-weight").value),
    towerExtensionM: Number(byId<HTMLInputElement>("sb-mast").value),
    speedKnots: Number(byId<HTMLInputElement>("sb-speed").value),
    fogDistanceM: Number(byId<HTMLInputElement>("sb-fog").value),
    efbAlertDistanceM: Number(byId<HTMLInputElement>("sb-efb").value),
    horizontalBufferM: Number(byId<HTMLInputElement>("sb-buf-h").value),
    verticalBufferM: Number(byId<HTMLInputElement>("sb-buf-v").value),
    ropeDiameterMm: Number(byId<HTMLInputElement>("sb-rope").value),
    winterPsh: Number(byId<HTMLInputElement>("sb-psh").value),
    autonomyDays: Number(byId<HTMLInputElement>("sb-days").value)
  };
}

function updateSliderReadouts(p: SandboxParams): void {
  const windDesc = describeWindStrength(p.windSpeedMs);
  const fogDesc = describeFogVisibility(p.fogDistanceM);
  const tempSign = p.tempOffsetC > 0 ? `+${p.tempOffsetC}` : String(p.tempOffsetC);
  const alongLabel =
    p.alongTrackWindMs > 0
      ? `+${p.alongTrackWindMs} m/s tailwind`
      : p.alongTrackWindMs < 0
        ? `${p.alongTrackWindMs} m/s headwind`
        : "0 m/s calm";

  byId("sb-span-val").textContent = `${p.spanM} m`;
  byId("sb-alt-val").textContent = `${p.altitudeM.toLocaleString("en-US")} m`;
  const slopeDeg = (Math.atan2(p.elevationDiffM, Math.max(50, p.spanM)) * 180) / Math.PI;
  const dhSign = p.elevationDiffM > 0 ? `+${p.elevationDiffM}` : String(p.elevationDiffM);
  byId("sb-slope-val").textContent =
    p.elevationDiffM === 0 ? "0 m (level)" : `${dhSign} m (${slopeDeg >= 0 ? "+" : ""}${slopeDeg.toFixed(1)}°)`;
  byId("sb-temp-val").textContent = `ISA ${tempSign} °C`;
  byId("sb-wind-val").textContent = `${p.windSpeedMs} m/s (${windDesc.kmh} km/h)`;
  byId("sb-along-wind-val").textContent = alongLabel;
  byId("sb-downdraft-val").textContent = `${p.downdraftMs.toFixed(1)} m/s sink`;
  byId("sb-weight-val").textContent = `${p.weightPercent}% MTOW`;
  byId("sb-mast-val").textContent = `${p.towerExtensionM} m`;
  byId("sb-speed-val").textContent = `${p.speedKnots} kt IAS`;
  byId("sb-fog-val").textContent = `${p.fogDistanceM} m · ${fogDesc.label}`;
  byId("sb-efb-val").textContent = `${p.efbAlertDistanceM} m`;
  byId("sb-buf-h-val").textContent = `±${p.horizontalBufferM} m`;
  byId("sb-buf-v-val").textContent = `+${p.verticalBufferM} m`;
  byId("sb-rope-val").textContent = `${p.ropeDiameterMm} mm`;
  byId("sb-psh-val").textContent = `${p.winterPsh.toFixed(1)} h/day`;
  byId("sb-days-val").textContent = `${p.autonomyDays} days`;
}

function renderComparisonViews(entries: MarkerCableSuiteEntry[]): void {
  const maxDrag = Math.max(1, ...entries.map((e) => e.result.totalWindDragN));
  const maxMoment = Math.max(1, ...entries.map((e) => e.result.gustTowerMomentKNm));

  const easyBody = byId<HTMLTableSectionElement>("sb-easy-tbody");
  clearNode(easyBody);

  const engBody = byId<HTMLTableSectionElement>("sb-marker-tbody");
  clearNode(engBody);

  const cardWrap = byId<HTMLDivElement>("sb-marker-cards");
  clearNode(cardWrap);

  entries.forEach((entry, idx) => {
    const r = entry.result;
    const plain = describeMarkerPlainRow(entry, idx);
    const isSelected = currentParams.showMarkerCable && idx === currentParams.selectedCableIndex;
    const onSelect = () => {
      currentParams.showMarkerCable = true;
      currentParams.selectedCableIndex = idx;
      syncToggleButtons(currentParams);
      scheduleSandboxRender();
    };

    const trEasy = document.createElement("tr");
    trEasy.className = isSelected ? "audit-row-selected" : "audit-row-clickable";
    trEasy.title = "Click to mount this marker cable on the live valley animation";
    trEasy.addEventListener("click", onSelect);

    const tdName = makeEl("td", "col-label");
    tdName.appendChild(makeEl("div", "easy-name", plain.shortName));
    tdName.appendChild(makeEl("div", "easy-sub", plain.subtitle));
    trEasy.appendChild(tdName);

    const tdWeight = makeEl("td", "col-left");
    tdWeight.appendChild(makeEl("div", "easy-metric", `${r.totalMassKg.toFixed(0)} kg`));
    tdWeight.appendChild(makeEl("div", "easy-sub", plain.weightAnalogy));
    trEasy.appendChild(tdWeight);

    const tdDrag = makeEl("td", "col-left");
    tdDrag.appendChild(makeEl("div", "easy-metric", `${Math.round(r.totalWindDragN).toLocaleString("en-US")} N`));
    const dragTrack = makeEl("div", "meter-track");
    const dragFill = makeEl("div", `meter-fill meter-${plain.dragLevel}`);
    dragFill.style.width = `${Math.max(8, Math.round((r.totalWindDragN / maxDrag) * 100))}%`;
    dragTrack.appendChild(dragFill);
    tdDrag.appendChild(dragTrack);
    tdDrag.appendChild(makeEl("div", "easy-sub", plain.dragLabel));
    trEasy.appendChild(tdDrag);

    const tdSwing = makeEl("td", "col-left");
    tdSwing.appendChild(makeEl("div", "easy-metric", `${r.gustLateralSwingM.toFixed(1)} m (${r.blowoutAngleDeg.toFixed(0)}°)`));
    tdSwing.appendChild(makeEl("div", "easy-sub", `Vertical sag: ${r.stillSagParabolicM.toFixed(1)} m`));
    trEasy.appendChild(tdSwing);

    const tdStrain = makeEl("td", "col-left");
    tdStrain.appendChild(makeEl("span", `strain-pill strain-${plain.strain.severity}`, plain.strain.label));
    const momTrack = makeEl("div", "meter-track");
    const momFill = makeEl("div", `meter-fill meter-${plain.strain.severity === "high" ? "high" : plain.strain.severity === "moderate" ? "moderate" : "low"}`);
    momFill.style.width = `${Math.max(10, Math.round((r.gustTowerMomentKNm / maxMoment) * 100))}%`;
    momTrack.appendChild(momFill);
    tdStrain.appendChild(momTrack);
    tdStrain.appendChild(makeEl("div", "easy-sub", `${r.gustTowerMomentKNm.toFixed(1)} kN·m peak`));
    trEasy.appendChild(tdStrain);

    trEasy.appendChild(makeEl("td", "col-verdict", plain.verdict));
    easyBody.appendChild(trEasy);

    const trEng = document.createElement("tr");
    trEng.className = isSelected ? "audit-row-selected" : "audit-row-clickable";
    trEng.title = "Click to mount this marker cable on the live valley animation";
    trEng.addEventListener("click", onSelect);
    const engCells = [
      entry.label,
      `${r.totalMassKg.toFixed(1)} kg`,
      `${r.stillSagParabolicM.toFixed(2)} m`,
      `${Math.round(r.totalWindDragN).toLocaleString("en-US")} N`,
      `${(r.gustHorizontalTensionN / 1000).toFixed(2)} kN`,
      `${r.gustSafetyFactor.toFixed(1)}×`,
      `${r.blowoutAngleDeg.toFixed(1)}°`,
      `${r.gustLateralSwingM.toFixed(2)} m`,
      `${r.stillTowerMomentKNm.toFixed(0)} → ${r.gustTowerMomentKNm.toFixed(1)} kN·m`
    ];
    engCells.forEach((val, cIdx) => {
      const td = document.createElement("td");
      if (cIdx === 0) td.className = "col-label";
      td.textContent = val;
      trEng.appendChild(td);
    });
    engBody.appendChild(trEng);

    const mCard = makeEl("button", `cable-card${isSelected ? " selected" : ""}`);
    mCard.type = "button";
    mCard.addEventListener("click", onSelect);

    const head = makeEl("div", "cable-card-head");
    const titleWrap = makeEl("div");
    titleWrap.appendChild(makeEl("div", "easy-name", plain.shortName));
    titleWrap.appendChild(makeEl("div", "easy-sub", plain.subtitle));
    head.appendChild(titleWrap);
    head.appendChild(makeEl("span", `strain-pill strain-${plain.strain.severity}`, plain.strain.label));
    mCard.appendChild(head);

    const stats = makeEl("div", "cable-card-stats");
    const statItems: Array<[string, string]> = [
      ["Weight", `${r.totalMassKg.toFixed(0)} kg (${plain.weightAnalogy})`],
      ["Wind Push", `${Math.round(r.totalWindDragN).toLocaleString("en-US")} N (${plain.dragLabel})`],
      ["Side Swing", `${r.gustLateralSwingM.toFixed(1)} m (${r.blowoutAngleDeg.toFixed(0)}° angle)`],
      ["Tower Load", `${r.gustTowerMomentKNm.toFixed(1)} kN·m · SF ${r.gustSafetyFactor.toFixed(1)}×`]
    ];
    for (const [k, v] of statItems) {
      const cell = makeEl("div", "cable-stat");
      cell.appendChild(makeEl("span", "cable-stat-k", k));
      cell.appendChild(makeEl("strong", "cable-stat-v", v));
      stats.appendChild(cell);
    }
    mCard.appendChild(stats);
    mCard.appendChild(makeEl("div", "cable-card-verdict", plain.verdict));
    cardWrap.appendChild(mCard);
  });

  byId("sb-table-easy-wrap").classList.toggle("hidden", tableMode !== "easy");
  byId("sb-table-eng-wrap").classList.toggle("hidden", tableMode !== "engineering");
}

function renderSandboxNow(): void {
  const p = currentParams;
  updateSliderReadouts(p);

  const heli = getHelicopterById(p.helicopterId);
  const detectionDist = p.flightMode === "efb" ? p.efbAlertDistanceM : p.fogDistanceM;

  // 1. Evaluate Marker Cable Suite first so exact marker sag & blowout feed the 2-wire collision model!
  const suite = evaluateMarkerCableSuite({
    spanM: p.spanM,
    altitudeM: p.altitudeM,
    elevationDiffM: p.elevationDiffM,
    tempOffsetC: p.tempOffsetC,
    windSpeedMs: p.windSpeedMs,
    towerExtensionM: p.towerExtensionM
  });
  const activeIdx = Math.max(0, Math.min(suite.entries.length - 1, p.selectedCableIndex));
  const activeEntry = suite.entries[activeIdx]!;
  const plainActive = describeMarkerPlainRow(activeEntry, activeIdx);

  // 2. Full 2-Wire Swept-Volume & Post-Strike Ballistic Fall Encounter Analysis
  const encounter = analyzeTwoWireEncounter({
    helicopter: heli,
    altitudeM: p.altitudeM,
    tempOffsetC: p.tempOffsetC,
    indicatedAirspeedKt: p.speedKnots,
    alongTrackWindMs: p.alongTrackWindMs,
    downdraftMs: p.downdraftMs,
    weightFraction: p.weightPercent / 100,
    detectionDistanceM: detectionDist,
    reactionTimeSec: 2.0,
    spanM: p.spanM,
    elevationDiffM: p.elevationDiffM,
    windSpeedMs: p.windSpeedMs,
    windDirSign: p.windDir === "ltr" ? 1 : -1,
    ropeDiameterMm: p.ropeDiameterMm,
    towerExtensionM: p.towerExtensionM,
    showMarkerCable: p.showMarkerCable,
    markerVerticalSagM: activeEntry.result.gustVerticalSagM,
    markerLateralSwingM: activeEntry.result.gustLateralSwingM,
    markerAero: activeEntry.result.aeroelastics,
    safeMarginM: 15
  });
  const climb = encounter.climb;

  const wsps = compareRopeAgainstWsps(p.ropeDiameterMm);
  const solar = solarBeaconBudget({
    avgPowerW: 1.5,
    autonomyDays: p.autonomyDays,
    depthOfDischarge: 0.8,
    coldDerateFactor: 0.7,
    systemEfficiency: 0.85,
    winterPeakSunHours: p.winterPsh
  });

  // KPI 1: Air Density & Density Altitude
  byId("kpi-isa-val").textContent = `${Math.round(climb.densityAltitudeM).toLocaleString("en-US")} m DA`;
  byId("kpi-isa-sub").textContent =
    `Air density ${climb.airDensityKgM3.toFixed(4)} kg/m³ (${Math.round(climb.densityRatioSigma * 100)}% sea level) · OAT ${climb.oatC.toFixed(1)} °C`;

  // KPI 2: Net Climb Rate & Exact 2-Wire Outcome (including Double Collisions & Duck-Under!)
  byId("kpi-fog-val").textContent = `${climb.netRocMs.toFixed(1)} m/s (${Math.round(climb.netRocFpm)} fpm)`;
  const fogVerdict = byId("kpi-fog-sub");
  fogVerdict.textContent = `${encounter.summaryHeadline} — ${encounter.summaryDetail}`;
  if (encounter.willStrike || encounter.outcome === "sink_below_wire_hazard") {
    fogVerdict.className = "kpi-sub kpi-danger";
  } else if (encounter.outcome === "duck_under_hazard" || encounter.outcome === "near_miss") {
    fogVerdict.className = "kpi-sub kpi-warn";
  } else {
    fogVerdict.className = "kpi-sub kpi-ok";
  }

  // KPI 3: Steel Haul Rope vs WSPS Cutter
  byId("kpi-wsps-val").textContent = `${wsps.mblRatioVsWsps.toFixed(2)}× cutter limit`;
  byId("kpi-wsps-sub").textContent = `${p.ropeDiameterMm} mm steel rope ≈ ${wsps.estimatedMblKN.toFixed(0)} kN vs. 48 kN cutter`;

  // KPI 4: Winter Solar RF Beacon
  byId("kpi-solar-val").textContent = `${solar.nominalBatteryWh.toFixed(0)} Wh / ${solar.requiredPvWatts.toFixed(0)} W`;
  byId("kpi-solar-sub").textContent = `Cliff RF beacon needs ${solar.nominalBatteryAh.toFixed(0)} Ah battery for ${p.autonomyDays} cloudy days`;

  // Live Rotor Aerodynamics & Multi-Axis Cable Fluid Dynamics Strip
  const aero = climb.aero;
  byId("aero-power-val").textContent =
    `${aero.availablePowerKw.toFixed(0)} kW avail vs ${aero.totalPowerRequiredKw.toFixed(0)} kW req`;
  byId("aero-power-sub").textContent =
    `Blade friction ${aero.bladeFrictionPowerKw.toFixed(0)} kW (Cd₀ ${aero.bladeCd0.toFixed(4)}, Re ${(aero.reynoldsBlade / 1e6).toFixed(2)}M) · Induced ${aero.inducedPowerKw.toFixed(0)} kW · Parasite ${aero.parasiteDragPowerKw.toFixed(0)} kW`;

  const crabDir = p.windSpeedMs < 1 ? "Aligned" : p.windDir === "ltr" ? "Into L→R wind" : "Into R→L wind";
  byId("aero-crab-val").textContent =
    `Crab ${Math.abs(aero.crabAngleDeg).toFixed(1)}° (${crabDir})`;
  byId("aero-crab-sub").textContent =
    `${p.speedKnots} kt IAS → ${climb.trueAirspeedKt.toFixed(0)} kt TAS → ${climb.groundSpeedKt.toFixed(0)} kt GS · Gust turb ${Math.round(aero.turbulenceIntensity * 100)}%`;

  const hAero = encounter.wires.haulAero;
  const wires = encounter.wires;
  const slopeInfo =
    Math.abs(wires.elevationDiffM) >= 5
      ? ` · Chord ${Math.round(wires.chordLengthM)} m · T_hi ${(wires.haulUpperTensionN / 1000).toFixed(1)} kN`
      : "";
  byId("aero-haul-val").textContent =
    `±${hAero.gustLateralAmpM.toFixed(2)} m H / ±${hAero.gustVerticalAmpM.toFixed(2)} m V`;
  byId("aero-haul-sub").textContent =
    `Re ${Math.round(hAero.reynoldsNumber).toLocaleString("en-US")} (Cd ${hAero.dragCdReynolds.toFixed(2)}) · f₁ ${hAero.naturalFreq1Hz.toFixed(2)} Hz${slopeInfo}`;

  const mAero = encounter.wires.markerAero;
  if (p.showMarkerCable && mAero) {
    byId("aero-marker-val").textContent =
      `±${mAero.gustLateralAmpM.toFixed(2)} m H / ±${mAero.gustVerticalAmpM.toFixed(2)} m V`;
    byId("aero-marker-sub").textContent =
      `Re ${Math.round(mAero.reynoldsNumber).toLocaleString("en-US")} · f₁ ${mAero.naturalFreq1Hz.toFixed(2)} Hz · Vortex ${Math.round(mAero.strouhalVortexHz)} Hz · Sc ${mAero.scrutonNumber.toFixed(0)}`;
  } else {
    byId("aero-marker-val").textContent = "Not mounted (unmarked site)";
    byId("aero-marker-sub").textContent = "Toggle 'Upper Marker ON' to inspect marker-wire vortex & gust wobble";
  }

  byId("sb-table-meta").textContent =
    `${suite.spanM} m valley · ${suite.markerCount} markers · ${suite.windSpeedMs} m/s wind · ${suite.towerExtensionM} m mast · Click any row to mount it on the live gorge`;
  renderComparisonViews(suite.entries);

  // 3. Update 60fps Animated Gorge Stage
  byId("sb-stage-caption").textContent = p.showMarkerCable
    ? `${heli.shortName} · Mounted: ${plainActive.shortName} · Marker Δz=${encounter.wires.markerZ >= 0 ? "+" : ""}${encounter.wires.markerZ.toFixed(1)} m, Δy=${encounter.wires.markerY >= 0 ? "+" : ""}${encounter.wires.markerY.toFixed(1)} m`
    : `${heli.shortName} · Unmarked ${p.ropeDiameterMm} mm steel haul / tuin rope only · DA ${Math.round(climb.densityAltitudeM).toLocaleString("en-US")} m · Net ROC ${climb.netRocMs.toFixed(1)} m/s`;

  animator?.setState({
    helicopter: heli,
    climb,
    encounter,
    cameraMode: getEffectiveCameraMode(),
    spanM: p.spanM,
    altitudeM: p.altitudeM,
    elevationDiffM: p.elevationDiffM,
    tempOffsetC: p.tempOffsetC,
    windSpeedMs: p.windSpeedMs,
    windDir: p.windDir,
    alongTrackWindMs: p.alongTrackWindMs,
    downdraftMs: p.downdraftMs,
    towerExtensionM: p.towerExtensionM,
    fogDistanceM: p.fogDistanceM,
    efbAlertDistanceM: p.efbAlertDistanceM,
    horizontalBufferM: p.horizontalBufferM,
    verticalBufferM: p.verticalBufferM,
    ropeDiameterMm: p.ropeDiameterMm,
    flightMode: p.flightMode,
    showMarkerCable: p.showMarkerCable,
    cableLabel: plainActive.shortName,
    isSpinner: plainActive.isSpinner,
    markerCount: suite.markerCount,
    stillSagM: activeEntry.result.stillSagParabolicM,
    gustVerticalSagM: activeEntry.result.gustVerticalSagM,
    gustLateralSwingM: activeEntry.result.gustLateralSwingM,
    blowoutAngleDeg: activeEntry.result.blowoutAngleDeg,
    gustTowerMomentKNm: activeEntry.result.gustTowerMomentKNm,
    totalWindDragN: activeEntry.result.totalWindDragN
  });

  // Compute paired fog & EFB climb gains for Figure 1 footnote
  const fogOnlyClimb = analyzeHelicopterClimb({
    helicopter: heli,
    altitudeM: p.altitudeM,
    tempOffsetC: p.tempOffsetC,
    indicatedAirspeedKt: p.speedKnots,
    alongTrackWindMs: p.alongTrackWindMs,
    downdraftMs: p.downdraftMs,
    weightFraction: p.weightPercent / 100,
    detectionDistanceM: p.fogDistanceM,
    reactionTimeSec: 2.0,
    requiredClearanceM: 25
  });
  const efbOnlyClimb = analyzeHelicopterClimb({
    helicopter: heli,
    altitudeM: p.altitudeM,
    tempOffsetC: p.tempOffsetC,
    indicatedAirspeedKt: p.speedKnots,
    alongTrackWindMs: p.alongTrackWindMs,
    downdraftMs: p.downdraftMs,
    weightFraction: p.weightPercent / 100,
    detectionDistanceM: p.efbAlertDistanceM,
    reactionTimeSec: 2.0,
    requiredClearanceM: Math.min(70, Math.max(25, Math.round(p.verticalBufferM * 0.3)))
  });

  // 4. Recompute all 4 audited SVG figures directly from src/figures.ts (using actual groundspeed & marker toggle!)
  latestSvgs = {
    fig1: renderFogVsEfbSvg({
      speedKnots: Math.round(climb.groundSpeedKt),
      fogDistanceM: p.fogDistanceM,
      efbAlertDistanceM: p.efbAlertDistanceM,
      helicopterName: heli.shortName,
      netRocMs: climb.netRocMs,
      achievableClimbFogM: fogOnlyClimb.achievableClimbM,
      achievableClimbEfbM: efbOnlyClimb.achievableClimbM
    }),
    fig2: renderMarkerCableMechanicsSvg({
      spanM: p.spanM,
      altitudeM: p.altitudeM,
      elevationDiffM: p.elevationDiffM,
      tempOffsetC: p.tempOffsetC,
      windSpeedMs: p.windSpeedMs,
      towerExtensionM: p.towerExtensionM
    }),
    fig3: renderWspsComparisonSvg({
      customRopeDiameterMm: p.ropeDiameterMm
    }),
    fig4: renderGorgeCrossSectionSvg({
      horizontalBufferM: p.horizontalBufferM,
      verticalBufferM: p.verticalBufferM,
      towerExtensionM: p.towerExtensionM,
      ropeDiameterMm: p.ropeDiameterMm,
      showMarkerCable: p.showMarkerCable,
      elevationDiffM: p.elevationDiffM
    })
  };

  if (sandboxActivated) {
    mountSafeSvg(byId("sb-fig1"), latestSvgs.fig1);
    mountSafeSvg(byId("sb-fig2"), latestSvgs.fig2);
    mountSafeSvg(byId("sb-fig3"), latestSvgs.fig3);
    mountSafeSvg(byId("sb-fig4"), latestSvgs.fig4);
  }
}

function scheduleSandboxRender(): void {
  if (renderRaf !== null) return;
  renderRaf = window.requestAnimationFrame(() => {
    renderRaf = null;
    renderSandboxNow();
  });
}

function setActivePresetButton(presetKey: string | null): void {
  document.querySelectorAll<HTMLButtonElement>("[data-sb-preset]").forEach((btn) => {
    btn.classList.toggle("active", presetKey !== null && btn.dataset.sbPreset === presetKey);
  });
}

function setMobileSliderGroup(next: MobileSliderGroup): void {
  mobileSliderGroup = next;
  document.querySelectorAll<HTMLButtonElement>("[data-sb-group]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.sbGroup === next);
  });
  byId("sb-group-heli").dataset.mobileVisible = String(next === "heli");
  byId("sb-group-wind").dataset.mobileVisible = String(next === "wind");
  byId("sb-group-rope").dataset.mobileVisible = String(next === "rope");
}

function setTableMode(next: TableMode): void {
  tableMode = next;
  byId("btn-tbl-easy").classList.toggle("active", next === "easy");
  byId("btn-tbl-easy").setAttribute("aria-pressed", String(next === "easy"));
  byId("btn-tbl-eng").classList.toggle("active", next === "engineering");
  byId("btn-tbl-eng").setAttribute("aria-pressed", String(next === "engineering"));
  byId("sb-table-easy-wrap").classList.toggle("hidden", next !== "easy");
  byId("sb-table-eng-wrap").classList.toggle("hidden", next !== "engineering");
}

export function setSandboxVisibility(isVisible: boolean): void {
  if (isVisible && !sandboxActivated) {
    sandboxActivated = true;
    renderSandboxNow();
  }
  animator?.setVisible(isVisible);
  if (isVisible) {
    animator?.resizeCanvas();
  }
}

export function updateSandboxRegisteredSpans(spans: readonly CableSpan[]): void {
  registeredSpansCache = [...spans];
  const sel = document.getElementById("sb-registered-span") as HTMLSelectElement | null;
  if (!sel) return;
  clearNode(sel);
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = `Select a registered Tab 1 cable (${spans.length})…`;
  sel.appendChild(placeholder);
  for (const s of spans) {
    const opt = document.createElement("option");
    opt.value = s.id;
    const cfg = spanToSandboxConfig(s);
    const slopeTag =
      cfg.elevationDiffM !== 0
        ? ` · ΔE ${cfg.elevationDiffM > 0 ? "+" : ""}${cfg.elevationDiffM}m`
        : "";
    opt.textContent = `${s.id} — ${s.name} (${cfg.spanM} m${slopeTag})`;
    sel.appendChild(opt);
  }
  if (loadedSpanId && spans.some((s) => s.id === loadedSpanId)) {
    sel.value = loadedSpanId;
  } else {
    loadedSpanId = null;
    sel.value = "";
    const note = document.getElementById("sb-loaded-span-note");
    if (note) note.classList.add("hidden");
  }
}

export function loadSpanIntoSandbox(span: CableSpan): void {
  const cfg = spanToSandboxConfig(span);
  loadedSpanId = span.id;
  currentParams = {
    ...currentParams,
    spanM: cfg.spanM,
    altitudeM: cfg.altitudeM,
    elevationDiffM: cfg.elevationDiffM,
    horizontalBufferM: cfg.horizontalBufferM,
    verticalBufferM: cfg.verticalBufferM,
    ropeDiameterMm: cfg.ropeDiameterMm
  };
  writeSlidersFromParams(currentParams);
  setActivePresetButton(null);
  const sel = document.getElementById("sb-registered-span") as HTMLSelectElement | null;
  if (sel) sel.value = span.id;

  const note = document.getElementById("sb-loaded-span-note");
  if (note) {
    const slopeStr =
      cfg.elevationDiffM !== 0
        ? ` · Slope ${cfg.slopeDeg >= 0 ? "+" : ""}${cfg.slopeDeg.toFixed(1)}° (Chord ${Math.round(cfg.chordLengthM)} m)`
        : " · Level span";
    const clampStr = cfg.wasClamped ? " (clamped to slider bounds)" : "";
    note.textContent = `Simulating ${cfg.spanId}: ${cfg.spanName} (${cfg.district}) · ${cfg.ropeDiameterMm} mm rope${slopeStr}${clampStr}`;
    note.classList.remove("hidden");
  }

  sandboxActivated = true;
  renderSandboxNow();
  animator?.replayPass();
  byId("btn-sb-play").textContent = "Pause";
}

export function resizeSandboxStage(): void {
  animator?.resizeCanvas();
}

export function initAuditSandbox(triggerDownload: DownloadFn): void {
  populateHelicopterSelect();

  const canvas = byId<HTMLCanvasElement>("sb-gorge-canvas");
  const initHeli = getHelicopterById(currentParams.helicopterId);
  const initialSuite = evaluateMarkerCableSuite({
    spanM: currentParams.spanM,
    altitudeM: currentParams.altitudeM,
    elevationDiffM: currentParams.elevationDiffM,
    tempOffsetC: currentParams.tempOffsetC,
    windSpeedMs: currentParams.windSpeedMs,
    towerExtensionM: currentParams.towerExtensionM
  });
  const initEntry = initialSuite.entries[0]!;
  const initEncounter = analyzeTwoWireEncounter({
    helicopter: initHeli,
    altitudeM: currentParams.altitudeM,
    tempOffsetC: currentParams.tempOffsetC,
    indicatedAirspeedKt: currentParams.speedKnots,
    alongTrackWindMs: currentParams.alongTrackWindMs,
    downdraftMs: currentParams.downdraftMs,
    weightFraction: currentParams.weightPercent / 100,
    detectionDistanceM: currentParams.fogDistanceM,
    spanM: currentParams.spanM,
    elevationDiffM: currentParams.elevationDiffM,
    windSpeedMs: currentParams.windSpeedMs,
    windDirSign: currentParams.windDir === "ltr" ? 1 : -1,
    ropeDiameterMm: currentParams.ropeDiameterMm,
    towerExtensionM: currentParams.towerExtensionM,
    showMarkerCable: currentParams.showMarkerCable,
    markerVerticalSagM: initEntry.result.gustVerticalSagM,
    markerLateralSwingM: initEntry.result.gustLateralSwingM,
    markerAero: initEntry.result.aeroelastics
  });

  animator = new GorgePhysicsAnimator(canvas, {
    helicopter: initHeli,
    climb: initEncounter.climb,
    encounter: initEncounter,
    cameraMode: getEffectiveCameraMode(),
    spanM: currentParams.spanM,
    altitudeM: currentParams.altitudeM,
    elevationDiffM: currentParams.elevationDiffM,
    tempOffsetC: currentParams.tempOffsetC,
    windSpeedMs: currentParams.windSpeedMs,
    windDir: currentParams.windDir,
    alongTrackWindMs: currentParams.alongTrackWindMs,
    downdraftMs: currentParams.downdraftMs,
    towerExtensionM: currentParams.towerExtensionM,
    fogDistanceM: currentParams.fogDistanceM,
    efbAlertDistanceM: currentParams.efbAlertDistanceM,
    horizontalBufferM: currentParams.horizontalBufferM,
    verticalBufferM: currentParams.verticalBufferM,
    ropeDiameterMm: currentParams.ropeDiameterMm,
    flightMode: currentParams.flightMode,
    showMarkerCable: currentParams.showMarkerCable,
    cableLabel: initEntry.label,
    isSpinner: false,
    markerCount: initialSuite.markerCount,
    stillSagM: initEntry.result.stillSagParabolicM,
    gustVerticalSagM: initEntry.result.gustVerticalSagM,
    gustLateralSwingM: initEntry.result.gustLateralSwingM,
    blowoutAngleDeg: initEntry.result.blowoutAngleDeg,
    gustTowerMomentKNm: initEntry.result.gustTowerMomentKNm,
    totalWindDragN: initEntry.result.totalWindDragN
  });

  writeSlidersFromParams(currentParams);
  setActivePresetButton("dolakha");
  setMobileSliderGroup("heli");
  setTableMode("easy");
  syncCameraButtons();
  renderSandboxNow();

  byId<HTMLSelectElement>("sb-heli-model").addEventListener("change", () => {
    const nextId = byId<HTMLSelectElement>("sb-heli-model").value as HelicopterSilhouetteId;
    currentParams.helicopterId = nextId;
    const h = getHelicopterById(nextId);
    // Clamp indicated airspeed slider cleanly if selected helicopter has lower cruise/Vne
    if (currentParams.speedKnots > h.cruiseSpeedKt) {
      currentParams.speedKnots = Math.max(60, Math.min(135, Math.round(h.cruiseSpeedKt / 5) * 5));
      byId<HTMLInputElement>("sb-speed").value = String(currentParams.speedKnots);
    }
    renderHelicopterCard(nextId);
    setActivePresetButton(null);
    scheduleSandboxRender();
  });

  const sliderIds = [
    "sb-span",
    "sb-alt",
    "sb-slope",
    "sb-temp",
    "sb-wind",
    "sb-along-wind",
    "sb-downdraft",
    "sb-weight",
    "sb-mast",
    "sb-speed",
    "sb-fog",
    "sb-efb",
    "sb-buf-h",
    "sb-buf-v",
    "sb-rope",
    "sb-psh",
    "sb-days"
  ];
  for (const id of sliderIds) {
    byId<HTMLInputElement>(id).addEventListener("input", () => {
      currentParams = readParamsFromSliders();
      setActivePresetButton(null);
      scheduleSandboxRender();
    });
  }

  byId("btn-wind-ltr").addEventListener("click", () => {
    currentParams.windDir = "ltr";
    syncToggleButtons(currentParams);
    scheduleSandboxRender();
  });
  byId("btn-wind-rtl").addEventListener("click", () => {
    currentParams.windDir = "rtl";
    syncToggleButtons(currentParams);
    scheduleSandboxRender();
  });

  byId("btn-flight-efb").addEventListener("click", () => {
    currentParams.flightMode = "efb";
    syncToggleButtons(currentParams);
    scheduleSandboxRender();
  });
  byId("btn-flight-visual").addEventListener("click", () => {
    currentParams.flightMode = "visual";
    syncToggleButtons(currentParams);
    scheduleSandboxRender();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-cam-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.camMode;
      if (m === "scenic" || m === "side" || m === "top" || m === "front" || m === "dual" || m === "quad") {
        requestedCameraMode = m;
        syncCameraButtons();
        renderSandboxNow();
        window.setTimeout(() => animator?.resizeCanvas(), 30);
      }
    });
  });

  byId("btn-marker-on").addEventListener("click", () => {
    currentParams.showMarkerCable = true;
    syncToggleButtons(currentParams);
    scheduleSandboxRender();
  });
  byId("btn-marker-off").addEventListener("click", () => {
    currentParams.showMarkerCable = false;
    syncToggleButtons(currentParams);
    scheduleSandboxRender();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-sb-cable]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.sbCable);
      if (Number.isInteger(idx) && idx >= 0 && idx <= 3) {
        currentParams.showMarkerCable = true;
        currentParams.selectedCableIndex = idx;
        syncToggleButtons(currentParams);
        scheduleSandboxRender();
      }
    });
  });

  byId("btn-sb-play").addEventListener("click", () => {
    if (!animator) return;
    const nextPlay = !animator.isPlaying();
    animator.setPlaying(nextPlay);
    byId("btn-sb-play").textContent = nextPlay ? "Pause" : "Play";
    byId("btn-sb-play").setAttribute("aria-pressed", String(!nextPlay));
  });

  byId("btn-sb-replay").addEventListener("click", () => {
    if (!animator) return;
    animator.replayPass();
    byId("btn-sb-play").textContent = "Pause";
    byId("btn-sb-play").setAttribute("aria-pressed", "false");
  });

  byId("btn-sb-pin").addEventListener("click", () => {
    userToggledPin = true;
    stagePinned = !stagePinned;
    applyPinVisuals();
    window.setTimeout(() => animator?.resizeCanvas(), 40);
  });

  document.querySelectorAll<HTMLButtonElement>("[data-sb-group]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const grp = btn.dataset.sbGroup;
      if (grp === "heli" || grp === "wind" || grp === "rope") {
        setMobileSliderGroup(grp);
      }
    });
  });

  byId("btn-tbl-easy").addEventListener("click", () => setTableMode("easy"));
  byId("btn-tbl-eng").addEventListener("click", () => setTableMode("engineering"));

  byId<HTMLSelectElement>("sb-registered-span").addEventListener("change", () => {
    const id = byId<HTMLSelectElement>("sb-registered-span").value;
    if (!id) {
      loadedSpanId = null;
      byId("sb-loaded-span-note").classList.add("hidden");
      return;
    }
    const found = registeredSpansCache.find((s) => s.id === id);
    if (found) loadSpanIntoSandbox(found);
  });

  document.querySelectorAll<HTMLButtonElement>("[data-sb-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.sbPreset;
      const preset = key ? SANDBOX_PRESETS[key] : undefined;
      if (!preset) return;
      loadedSpanId = null;
      byId<HTMLSelectElement>("sb-registered-span").value = "";
      byId("sb-loaded-span-note").classList.add("hidden");
      currentParams = { ...preset };
      writeSlidersFromParams(currentParams);
      setActivePresetButton(key ?? null);
      renderSandboxNow();
      animator?.replayPass();
      byId("btn-sb-play").textContent = "Pause";
    });
  });

  byId("btn-sb-reset").addEventListener("click", () => {
    loadedSpanId = null;
    byId<HTMLSelectElement>("sb-registered-span").value = "";
    byId("sb-loaded-span-note").classList.add("hidden");
    currentParams = { ...DOLAKHA_BASELINE };
    writeSlidersFromParams(currentParams);
    setActivePresetButton("dolakha");
    renderSandboxNow();
    animator?.replayPass();
    byId("btn-sb-play").textContent = "Pause";
  });

  const figDownloads: Array<{ btnId: string; key: "fig1" | "fig2" | "fig3" | "fig4"; filename: string }> = [
    { btnId: "btn-dl-fig1", key: "fig1", filename: "fig1-fog-vs-efb-reaction.svg" },
    { btnId: "btn-dl-fig2", key: "fig2", filename: "fig2-marker-cable-mechanics.svg" },
    { btnId: "btn-dl-fig3", key: "fig3", filename: "fig3-wsps-vs-ropeway-mbl.svg" },
    { btnId: "btn-dl-fig4", key: "fig4", filename: "fig4-gorge-cross-section.svg" }
  ];
  for (const item of figDownloads) {
    byId(item.btnId).addEventListener("click", () => {
      const svg = latestSvgs[item.key];
      if (svg) triggerDownload(item.filename, svg, "image/svg+xml;charset=utf-8");
    });
  }
}
