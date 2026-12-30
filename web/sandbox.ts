import {
  evaluateMarkerCableSuite,
  renderFogVsEfbSvg,
  renderGorgeCrossSectionSvg,
  renderMarkerCableMechanicsSvg,
  renderWspsComparisonSvg
} from "../src/figures.js";
import {
  closingTimeSeconds,
  compareRopeAgainstWsps,
  isaAtmosphere,
  solarBeaconBudget
} from "../src/physics.js";

export interface SandboxParams {
  spanM: number;
  altitudeM: number;
  windSpeedMs: number;
  towerExtensionM: number;
  speedKnots: number;
  fogDistanceM: number;
  efbAlertDistanceM: number;
  horizontalBufferM: number;
  verticalBufferM: number;
  ropeDiameterMm: number;
  winterPsh: number;
  autonomyDays: number;
}

export const DOLAKHA_BASELINE: SandboxParams = {
  spanM: 500,
  altitudeM: 2200,
  windSpeedMs: 25,
  towerExtensionM: 5,
  speedKnots: 100,
  fogDistanceM: 100,
  efbAlertDistanceM: 800,
  horizontalBufferM: 300,
  verticalBufferM: 150,
  ropeDiameterMm: 20,
  winterPsh: 2.0,
  autonomyDays: 7
};

export const SANDBOX_PRESETS: Record<string, SandboxParams> = {
  dolakha: { ...DOLAKHA_BASELINE },
  khumbu: {
    spanM: 350,
    altitudeM: 3500,
    windSpeedMs: 30,
    towerExtensionM: 5,
    speedKnots: 85,
    fogDistanceM: 80,
    efbAlertDistanceM: 1000,
    horizontalBufferM: 350,
    verticalBufferM: 180,
    ropeDiameterMm: 22,
    winterPsh: 2.5,
    autonomyDays: 7
  },
  wide_valley: {
    spanM: 800,
    altitudeM: 1200,
    windSpeedMs: 20,
    towerExtensionM: 6,
    speedKnots: 110,
    fogDistanceM: 120,
    efbAlertDistanceM: 900,
    horizontalBufferM: 300,
    verticalBufferM: 150,
    ropeDiameterMm: 24,
    winterPsh: 2.2,
    autonomyDays: 5
  }
};

type DownloadFn = (filename: string, data: string | Uint8Array, mime: string) => void;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing sandbox element #${id}`);
  return el as T;
}

function clearNode(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/**
 * Mounts a generated SVG string safely using DOMParser (image/svg+xml) and
 * document.importNode — no raw HTML string injection and strict SVG root verification.
 */
function mountSafeSvg(container: HTMLElement, svgString: string): void {
  clearNode(container);
  const doc = new DOMParser().parseFromString(svgString, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg" || doc.getElementsByTagName("parsererror").length > 0) {
    const err = document.createElement("p");
    err.className = "hint";
    err.textContent = "Could not render SVG figure.";
    container.appendChild(err);
    return;
  }
  const imported = document.importNode(root, true);
  imported.setAttribute("class", "sandbox-svg");
  container.appendChild(imported);
}

let currentParams: SandboxParams = { ...DOLAKHA_BASELINE };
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
}

function readParamsFromSliders(): SandboxParams {
  return {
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
  byId("sb-span-val").textContent = `${p.spanM} m`;
  byId("sb-alt-val").textContent = `${p.altitudeM.toLocaleString("en-US")} m`;
  byId("sb-wind-val").textContent = `${p.windSpeedMs} m/s (${Math.round(p.windSpeedMs * 3.6)} km/h)`;
  byId("sb-mast-val").textContent = `${p.towerExtensionM} m`;
  byId("sb-speed-val").textContent = `${p.speedKnots} kt`;
  byId("sb-fog-val").textContent = `${p.fogDistanceM} m`;
  byId("sb-efb-val").textContent = `${p.efbAlertDistanceM} m`;
  byId("sb-buf-h-val").textContent = `±${p.horizontalBufferM} m`;
  byId("sb-buf-v-val").textContent = `+${p.verticalBufferM} m`;
  byId("sb-rope-val").textContent = `${p.ropeDiameterMm} mm`;
  byId("sb-psh-val").textContent = `${p.winterPsh.toFixed(1)} h/day`;
  byId("sb-days-val").textContent = `${p.autonomyDays} days`;
}

function renderSandbox(): void {
  const p = currentParams;
  updateSliderReadouts(p);

  // 1. KPI calculations directly from src/physics.ts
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
  byId("kpi-isa-sub").textContent = `T = ${atm.temperatureC.toFixed(1)} °C · P = ${(atm.pressurePa / 1000).toFixed(1)} kPa`;

  byId("kpi-fog-val").textContent = `${tFog.toFixed(2)} s vs ${tEfb.toFixed(1)} s`;
  const fogVerdict = byId("kpi-fog-sub");
  if (tFog <= 2.5) {
    fogVerdict.textContent = `Fog (${p.fogDistanceM} m) is inside 1.5–2.5 s reaction window — UNRECOVERABLE`;
    fogVerdict.className = "kpi-sub kpi-danger";
  } else {
    fogVerdict.textContent = `Fog gives ${tFog.toFixed(2)} s vs. EFB (${p.efbAlertDistanceM} m) = ${tEfb.toFixed(1)} s`;
    fogVerdict.className = "kpi-sub kpi-ok";
  }

  byId("kpi-wsps-val").textContent = `${wsps.mblRatioVsWsps.toFixed(2)}× WSPS`;
  byId("kpi-wsps-sub").textContent = `${p.ropeDiameterMm} mm rope ≈ ${wsps.estimatedMblKN.toFixed(1)} kN MBL (limit 48 kN)`;

  byId("kpi-solar-val").textContent = `${solar.nominalBatteryWh.toFixed(0)} Wh / ${solar.requiredPvWatts.toFixed(0)} W`;
  byId("kpi-solar-sub").textContent = `${solar.nominalBatteryAh.toFixed(1)} Ah @ 12 V (${p.autonomyDays}d @ ${p.winterPsh.toFixed(1)} PSH)`;

  // 2. Marker Cable Comparison Table (all 4 configs from evaluateMarkerCableSuite)
  const suite = evaluateMarkerCableSuite({
    spanM: p.spanM,
    altitudeM: p.altitudeM,
    windSpeedMs: p.windSpeedMs,
    towerExtensionM: p.towerExtensionM
  });
  byId("sb-table-meta").textContent =
    `L = ${suite.spanM} m · ${suite.markerCount} markers (${suite.actualSpacingM.toFixed(1)} m spacing) · V = ${suite.windSpeedMs} m/s · Δh = ${suite.towerExtensionM} m`;

  const tbody = byId<HTMLTableSectionElement>("sb-marker-tbody");
  clearNode(tbody);
  for (const entry of suite.entries) {
    const r = entry.result;
    const tr = document.createElement("tr");
    const cells = [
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
    cells.forEach((val, idx) => {
      const td = document.createElement("td");
      if (idx === 0) td.className = "col-label";
      td.textContent = val;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  }

  // 3. Render all 4 live SVG figures directly from src/figures.ts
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

function setActivePresetButton(presetKey: string | null): void {
  document.querySelectorAll<HTMLButtonElement>("[data-sb-preset]").forEach((btn) => {
    btn.classList.toggle("active", presetKey !== null && btn.dataset.sbPreset === presetKey);
  });
}

export function initAuditSandbox(triggerDownload: DownloadFn): void {
  writeSlidersFromParams(currentParams);
  setActivePresetButton("dolakha");
  renderSandbox();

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
      renderSandbox();
    });
  }

  document.querySelectorAll<HTMLButtonElement>("[data-sb-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.sbPreset;
      const preset = key ? SANDBOX_PRESETS[key] : undefined;
      if (!preset) return;
      currentParams = { ...preset };
      writeSlidersFromParams(currentParams);
      setActivePresetButton(key ?? null);
      renderSandbox();
    });
  });

  byId("btn-sb-reset").addEventListener("click", () => {
    currentParams = { ...DOLAKHA_BASELINE };
    writeSlidersFromParams(currentParams);
    setActivePresetButton("dolakha");
    renderSandbox();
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
