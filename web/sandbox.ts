import {
  evaluateMarkerCableSuite,
  renderFogVsEfbSvg,
  renderGorgeCrossSectionSvg,
  renderMarkerCableMechanicsSvg,
  renderWspsComparisonSvg,
  type MarkerCableSuiteEntry
} from "../src/figures.js";
import {
  closingTimeSeconds,
  compareRopeAgainstWsps,
  isaAtmosphere,
  solarBeaconBudget
} from "../src/physics.js";
import { GorgePhysicsAnimator } from "./gorge-animator.js";
import {
  describeFogVisibility,
  describeMarkerPlainRow,
  describeWindStrength,
  type FlightMode,
  type WindDirection
} from "./sandbox-helpers.js";

export interface SandboxParams {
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
  winterPsh: number;
  autonomyDays: number;
  flightMode: FlightMode;
  selectedCableIndex: number;
}

export const DOLAKHA_BASELINE: SandboxParams = {
  spanM: 500,
  altitudeM: 2200,
  windSpeedMs: 25,
  windDir: "ltr",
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
  selectedCableIndex: 0
};

export const SANDBOX_PRESETS: Record<string, SandboxParams> = {
  dolakha: { ...DOLAKHA_BASELINE },
  dolakha_efb: {
    ...DOLAKHA_BASELINE,
    flightMode: "efb"
  },
  khumbu: {
    spanM: 350,
    altitudeM: 3500,
    windSpeedMs: 30,
    windDir: "rtl",
    towerExtensionM: 5,
    speedKnots: 85,
    fogDistanceM: 80,
    efbAlertDistanceM: 1000,
    horizontalBufferM: 350,
    verticalBufferM: 180,
    ropeDiameterMm: 22,
    winterPsh: 2.5,
    autonomyDays: 7,
    flightMode: "efb",
    selectedCableIndex: 3
  },
  wide_valley: {
    spanM: 800,
    altitudeM: 1200,
    windSpeedMs: 20,
    windDir: "ltr",
    towerExtensionM: 6,
    speedKnots: 110,
    fogDistanceM: 140,
    efbAlertDistanceM: 900,
    horizontalBufferM: 300,
    verticalBufferM: 150,
    ropeDiameterMm: 24,
    winterPsh: 2.2,
    autonomyDays: 5,
    flightMode: "visual",
    selectedCableIndex: 2
  }
};

type DownloadFn = (filename: string, data: string | Uint8Array, mime: string) => void;
type TableMode = "easy" | "engineering";
type MobileSliderGroup = "wind" | "heli" | "rope";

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

/**
 * Mounts a generated SVG string safely using DOMParser (image/svg+xml) and
 * document.importNode — no raw HTML string injection and strict SVG root check.
 */
function mountSafeSvg(container: HTMLElement, svgString: string): void {
  clearNode(container);
  const doc = new DOMParser().parseFromString(svgString, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg" || doc.getElementsByTagName("parsererror").length > 0) {
    container.appendChild(makeEl("p", "hint", "Could not render SVG figure."));
    return;
  }
  const imported = document.importNode(root, true);
  imported.setAttribute("class", "sandbox-svg");
  container.appendChild(imported);
}

let currentParams: SandboxParams = { ...DOLAKHA_BASELINE };
let tableMode: TableMode = "easy";
let mobileSliderGroup: MobileSliderGroup = "wind";
let stagePinned = true;
let animator: GorgePhysicsAnimator | null = null;
let renderRaf: number | null = null;
let latestSvgs: Record<"fig1" | "fig2" | "fig3" | "fig4", string> = {
  fig1: "",
  fig2: "",
  fig3: "",
  fig4: ""
};

function writeSlidersFromParams(p: SandboxParams): void {
  byId<HTMLInputElement>("sb-span").value = String(p.spanM);
  byId<HTMLInputElement>("sb-alt").value = String(p.altitudeM);
  byId<HTMLInputElement>("sb-wind").value = String(p.windSpeedMs);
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
}

function syncToggleButtons(p: SandboxParams): void {
  byId("btn-wind-ltr").classList.toggle("active", p.windDir === "ltr");
  byId("btn-wind-rtl").classList.toggle("active", p.windDir === "rtl");
  byId("btn-flight-efb").classList.toggle("active", p.flightMode === "efb");
  byId("btn-flight-visual").classList.toggle("active", p.flightMode === "visual");
  document.querySelectorAll<HTMLButtonElement>("[data-sb-cable]").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.sbCable) === p.selectedCableIndex);
  });
}

function readParamsFromSliders(): SandboxParams {
  return {
    ...currentParams,
    spanM: Number(byId<HTMLInputElement>("sb-span").value),
    altitudeM: Number(byId<HTMLInputElement>("sb-alt").value),
    windSpeedMs: Number(byId<HTMLInputElement>("sb-wind").value),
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
  byId("sb-span-val").textContent = `${p.spanM} m`;
  byId("sb-alt-val").textContent = `${p.altitudeM.toLocaleString("en-US")} m`;
  byId("sb-wind-val").textContent = `${p.windSpeedMs} m/s (${windDesc.kmh} km/h)`;
  byId("sb-mast-val").textContent = `${p.towerExtensionM} m`;
  byId("sb-speed-val").textContent = `${p.speedKnots} kt`;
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

  // 1. Plain-English Easy-Read Table (Desktop & Tablet)
  const easyBody = byId<HTMLTableSectionElement>("sb-easy-tbody");
  clearNode(easyBody);

  // 2. Full Engineering Table (Desktop & Tablet when toggled)
  const engBody = byId<HTMLTableSectionElement>("sb-marker-tbody");
  clearNode(engBody);

  // 3. Stacked Mobile Comparison Cards (Phone view — zero horizontal scroll!)
  const cardWrap = byId<HTMLDivElement>("sb-marker-cards");
  clearNode(cardWrap);

  entries.forEach((entry, idx) => {
    const r = entry.result;
    const plain = describeMarkerPlainRow(entry, idx);
    const isSelected = idx === currentParams.selectedCableIndex;
    const onSelect = () => {
      currentParams.selectedCableIndex = idx;
      syncToggleButtons(currentParams);
      scheduleSandboxRender();
    };

    // --- Easy-Read Table Row ---
    const trEasy = document.createElement("tr");
    trEasy.className = isSelected ? "audit-row-selected" : "audit-row-clickable";
    trEasy.title = "Click to mount this cable on the live gorge animation";
    trEasy.addEventListener("click", onSelect);

    // Col 1: Cable Setup
    const tdName = makeEl("td", "col-label");
    tdName.appendChild(makeEl("div", "easy-name", plain.shortName));
    tdName.appendChild(makeEl("div", "easy-sub", plain.subtitle));
    trEasy.appendChild(tdName);

    // Col 2: Total Weight
    const tdWeight = makeEl("td", "col-left");
    tdWeight.appendChild(makeEl("div", "easy-metric", `${r.totalMassKg.toFixed(0)} kg`));
    tdWeight.appendChild(makeEl("div", "easy-sub", plain.weightAnalogy));
    trEasy.appendChild(tdWeight);

    // Col 3: Wind Push Force + visual bar
    const tdDrag = makeEl("td", "col-left");
    tdDrag.appendChild(makeEl("div", "easy-metric", `${Math.round(r.totalWindDragN).toLocaleString("en-US")} N`));
    const dragTrack = makeEl("div", "meter-track");
    const dragFill = makeEl("div", `meter-fill meter-${plain.dragLevel}`);
    dragFill.style.width = `${Math.max(8, Math.round((r.totalWindDragN / maxDrag) * 100))}%`;
    dragTrack.appendChild(dragFill);
    tdDrag.appendChild(dragTrack);
    tdDrag.appendChild(makeEl("div", "easy-sub", plain.dragLabel));
    trEasy.appendChild(tdDrag);

    // Col 4: Sideways Wind Swing
    const tdSwing = makeEl("td", "col-left");
    tdSwing.appendChild(makeEl("div", "easy-metric", `${r.gustLateralSwingM.toFixed(1)} m (${r.blowoutAngleDeg.toFixed(0)}°)`));
    tdSwing.appendChild(makeEl("div", "easy-sub", `Vertical sag: ${r.stillSagParabolicM.toFixed(1)} m`));
    trEasy.appendChild(tdSwing);

    // Col 5: Tower Strain Badge + bar
    const tdStrain = makeEl("td", "col-left");
    tdStrain.appendChild(makeEl("span", `strain-pill strain-${plain.strain.severity}`, plain.strain.label));
    const momTrack = makeEl("div", "meter-track");
    const momFill = makeEl("div", `meter-fill meter-${plain.strain.severity === "high" ? "high" : plain.strain.severity === "moderate" ? "moderate" : "low"}`);
    momFill.style.width = `${Math.max(10, Math.round((r.gustTowerMomentKNm / maxMoment) * 100))}%`;
    momTrack.appendChild(momFill);
    tdStrain.appendChild(momTrack);
    tdStrain.appendChild(makeEl("div", "easy-sub", `${r.gustTowerMomentKNm.toFixed(1)} kN·m peak`));
    trEasy.appendChild(tdStrain);

    // Col 6: Plain-English Verdict
    const tdVerdict = makeEl("td", "col-verdict", plain.verdict);
    trEasy.appendChild(tdVerdict);
    easyBody.appendChild(trEasy);

    // --- Full Engineering Table Row ---
    const trEng = document.createElement("tr");
    trEng.className = isSelected ? "audit-row-selected" : "audit-row-clickable";
    trEng.title = "Click to mount this cable on the live gorge animation";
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

    // --- Mobile Easy-Read Card ---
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

  // 1. Live KPIs directly from src/physics.ts
  const atm = isaAtmosphere(p.altitudeM);
  const tFog = closingTimeSeconds(p.fogDistanceM, p.speedKnots);
  const tEfb = closingTimeSeconds(p.efbAlertDistanceM, p.speedKnots);
  const wsps = compareRopeAgainstWsps(p.ropeDiameterMm);
  const solar = solarBeaconBudget({
    avgPowerW: 1.5,
    autonomyDays: p.autonomyDays,
    depthOfDischarge: 0.8,
    coldDerateFactor: 0.7,
    systemEfficiency: 0.85,
    winterPeakSunHours: p.winterPsh
  });

  byId("kpi-isa-val").textContent = `${atm.densityKgM3.toFixed(4)} kg/m³`;
  byId("kpi-isa-sub").textContent = `Thinner mountain air (${atm.temperatureC.toFixed(1)} °C, ${(atm.pressurePa / 1000).toFixed(1)} kPa)`;

  byId("kpi-fog-val").textContent = `${tFog.toFixed(2)} s vs ${tEfb.toFixed(1)} s`;
  const fogVerdict = byId("kpi-fog-sub");
  if (tFog <= 2.5) {
    fogVerdict.textContent = `Fog (${p.fogDistanceM} m) is inside 1.5–2.5 s pilot reaction time — UNRECOVERABLE`;
    fogVerdict.className = "kpi-sub kpi-danger";
  } else {
    fogVerdict.textContent = `Fog gives ${tFog.toFixed(2)} s vs. EFB (${p.efbAlertDistanceM} m) = ${tEfb.toFixed(1)} s`;
    fogVerdict.className = "kpi-sub kpi-ok";
  }

  byId("kpi-wsps-val").textContent = `${wsps.mblRatioVsWsps.toFixed(2)}× cutter limit`;
  byId("kpi-wsps-sub").textContent = `${p.ropeDiameterMm} mm steel rope ≈ ${wsps.estimatedMblKN.toFixed(0)} kN vs. 48 kN cutter`;

  byId("kpi-solar-val").textContent = `${solar.nominalBatteryWh.toFixed(0)} Wh / ${solar.requiredPvWatts.toFixed(0)} W`;
  byId("kpi-solar-sub").textContent = `Cliff RF beacon needs ${solar.nominalBatteryAh.toFixed(0)} Ah battery for ${p.autonomyDays} cloudy days`;

  // 2. Marker Cable Suite + Easy-Read & Engineering Comparison Views
  const suite = evaluateMarkerCableSuite({
    spanM: p.spanM,
    altitudeM: p.altitudeM,
    windSpeedMs: p.windSpeedMs,
    towerExtensionM: p.towerExtensionM
  });
  byId("sb-table-meta").textContent =
    `${suite.spanM} m valley · ${suite.markerCount} markers · ${suite.windSpeedMs} m/s wind · ${suite.towerExtensionM} m mast · Click any setup to animate it above`;
  renderComparisonViews(suite.entries);

  // 3. Push live physics state into the 60fps Himalayan Gorge Animator
  const activeIdx = Math.max(0, Math.min(suite.entries.length - 1, p.selectedCableIndex));
  const activeEntry = suite.entries[activeIdx]!;
  const plainActive = describeMarkerPlainRow(activeEntry, activeIdx);
  byId("sb-stage-caption").textContent =
    `Mounted on gorge: ${plainActive.shortName} · Side swing ${activeEntry.result.gustLateralSwingM.toFixed(1)} m (${activeEntry.result.blowoutAngleDeg.toFixed(0)}°) · Tower strain ${activeEntry.result.gustTowerMomentKNm.toFixed(1)} kN·m`;

  animator?.setState({
    spanM: p.spanM,
    altitudeM: p.altitudeM,
    windSpeedMs: p.windSpeedMs,
    windDir: p.windDir,
    towerExtensionM: p.towerExtensionM,
    speedKnots: p.speedKnots,
    fogDistanceM: p.fogDistanceM,
    efbAlertDistanceM: p.efbAlertDistanceM,
    horizontalBufferM: p.horizontalBufferM,
    verticalBufferM: p.verticalBufferM,
    ropeDiameterMm: p.ropeDiameterMm,
    flightMode: p.flightMode,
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

  // 4. Recompute all 4 audited SVG figures directly from src/figures.ts
  latestSvgs = {
    fig1: renderFogVsEfbSvg({
      speedKnots: p.speedKnots,
      fogDistanceM: p.fogDistanceM,
      efbAlertDistanceM: p.efbAlertDistanceM
    }),
    fig2: renderMarkerCableMechanicsSvg({
      spanM: p.spanM,
      altitudeM: p.altitudeM,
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
      ropeDiameterMm: p.ropeDiameterMm
    })
  };

  mountSafeSvg(byId("sb-fig1"), latestSvgs.fig1);
  mountSafeSvg(byId("sb-fig2"), latestSvgs.fig2);
  mountSafeSvg(byId("sb-fig3"), latestSvgs.fig3);
  mountSafeSvg(byId("sb-fig4"), latestSvgs.fig4);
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
  byId("sb-group-wind").dataset.mobileVisible = String(next === "wind");
  byId("sb-group-heli").dataset.mobileVisible = String(next === "heli");
  byId("sb-group-rope").dataset.mobileVisible = String(next === "rope");
}

function setTableMode(next: TableMode): void {
  tableMode = next;
  byId("btn-tbl-easy").classList.toggle("active", next === "easy");
  byId("btn-tbl-eng").classList.toggle("active", next === "engineering");
  byId("sb-table-easy-wrap").classList.toggle("hidden", next !== "easy");
  byId("sb-table-eng-wrap").classList.toggle("hidden", next !== "engineering");
}

export function setSandboxVisibility(isVisible: boolean): void {
  animator?.setVisible(isVisible);
  if (isVisible) {
    animator?.resizeCanvas();
  }
}

export function resizeSandboxStage(): void {
  animator?.resizeCanvas();
}

export function initAuditSandbox(triggerDownload: DownloadFn): void {
  const canvas = byId<HTMLCanvasElement>("sb-gorge-canvas");
  const initialSuite = evaluateMarkerCableSuite({
    spanM: currentParams.spanM,
    altitudeM: currentParams.altitudeM,
    windSpeedMs: currentParams.windSpeedMs,
    towerExtensionM: currentParams.towerExtensionM
  });
  const initEntry = initialSuite.entries[0]!;
  animator = new GorgePhysicsAnimator(canvas, {
    spanM: currentParams.spanM,
    altitudeM: currentParams.altitudeM,
    windSpeedMs: currentParams.windSpeedMs,
    windDir: currentParams.windDir,
    towerExtensionM: currentParams.towerExtensionM,
    speedKnots: currentParams.speedKnots,
    fogDistanceM: currentParams.fogDistanceM,
    efbAlertDistanceM: currentParams.efbAlertDistanceM,
    horizontalBufferM: currentParams.horizontalBufferM,
    verticalBufferM: currentParams.verticalBufferM,
    ropeDiameterMm: currentParams.ropeDiameterMm,
    flightMode: currentParams.flightMode,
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
  setMobileSliderGroup("wind");
  setTableMode("easy");
  renderSandboxNow();

  const sliderIds = [
    "sb-span",
    "sb-alt",
    "sb-wind",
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

  document.querySelectorAll<HTMLButtonElement>("[data-sb-cable]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.sbCable);
      if (Number.isInteger(idx) && idx >= 0 && idx <= 3) {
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
  });

  byId("btn-sb-replay").addEventListener("click", () => {
    if (!animator) return;
    animator.replayPass();
    byId("btn-sb-play").textContent = "Pause";
  });

  byId("btn-sb-pin").addEventListener("click", () => {
    stagePinned = !stagePinned;
    byId("sb-stage-card").classList.toggle("stage-pinned", stagePinned);
    byId("btn-sb-pin").textContent = stagePinned ? "Unpin Stage" : "Pin Stage";
    window.setTimeout(() => animator?.resizeCanvas(), 40);
  });

  document.querySelectorAll<HTMLButtonElement>("[data-sb-group]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const grp = btn.dataset.sbGroup;
      if (grp === "wind" || grp === "heli" || grp === "rope") {
        setMobileSliderGroup(grp);
      }
    });
  });

  byId("btn-tbl-easy").addEventListener("click", () => setTableMode("easy"));
  byId("btn-tbl-eng").addEventListener("click", () => setTableMode("engineering"));

  document.querySelectorAll<HTMLButtonElement>("[data-sb-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.sbPreset;
      const preset = key ? SANDBOX_PRESETS[key] : undefined;
      if (!preset) return;
      currentParams = { ...preset };
      writeSlidersFromParams(currentParams);
      setActivePresetButton(key ?? null);
      renderSandboxNow();
      animator?.replayPass();
      byId("btn-sb-play").textContent = "Pause";
    });
  });

  byId("btn-sb-reset").addEventListener("click", () => {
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
