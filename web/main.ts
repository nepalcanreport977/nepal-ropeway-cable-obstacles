import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  GPUInitializationError,
  Map as LibreMap,
  Marker,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
  type StyleSpecification
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

import sampleSpansJson from "../data/examples/sample-spans.json";
import { findSpatialDuplicates } from "../src/dedup.js";
import {
  buildForeFlightManifest,
  exportForeFlightKml,
  exportForeFlightWaypointsCsv
} from "../src/exporters/foreflight.js";
import { exportGeoJson, filterExportableSpans } from "../src/exporters/geojson.js";
import { exportSkyDemonGpx } from "../src/exporters/skydemon.js";
import {
  buildCorridorPolygon,
  clearanceCeilingMeters,
  computeSpanSlopeMetrics,
  initialBearingDeg,
  metersToFeet,
  midpoint
} from "../src/geo.js";
import {
  confirmRemoval,
  confirmSpanStillActive,
  createSpan,
  LifecycleError,
  rejectProvisionalSpan,
  requestRemoval,
  verifyProvisionalSpan
} from "../src/lifecycle.js";
import { safeJsonParse, sanitizeText, SecurityError } from "../src/sanitize.js";
import type {
  Actor,
  AnchorPoint,
  CableSpan,
  CaptureMethod,
  ReporterTier,
  WireCategory
} from "../src/types.js";
import { validateDataset, validateSpan } from "../src/validator.js";

import { stampPhotoWithCoordinates, type StampedPhotoResult } from "./camera-stamp.js";
import {
  clearLocalDatabase,
  countQueuedPhotos,
  loadInitialStoreSnapshot,
  loadPhotoRecord,
  replaceSavedSpans,
  savePhotoRecord,
  saveSpanRecord
} from "./db.js";
import {
  GPS_MAX_ACCURACY_M,
  isGpsAccuracyAcceptable,
  sanitizeDownloadFilename
} from "./stamp-format.js";
import {
  isPhoneLayout,
  layoutDisplayLabel,
  resolveActiveLayout,
  type ActiveLayout,
  type DevicePref,
  type MobilePane
} from "./layout-mode.js";
import {
  clearDraftStorage,
  loadDraftFromStorage,
  resolveCaptureMethod,
  saveDraftToStorage,
  type DraftFormState
} from "./draft-state.js";
import {
  CircuitBreaker,
  debounce,
  filterSpans,
  MemoizedSpanGeoJson
} from "./resilience.js";
import {
  initAuditSandbox,
  loadSpanIntoSandbox,
  resizeSandboxStage,
  setSandboxVisibility,
  syncSandboxLayout,
  updateSandboxRegisteredSpans
} from "./sandbox.js";
import { buildBrowserZipBytes } from "./zip-browser.js";
import {
  animatePanelReveal,
  animateSandboxEnter,
  animateShellEntrance,
  initSmoothScroll
} from "./motion.js";

// Tell MapLibre GL JS v6 where Vite emitted the self-hosted worker bundle
setWorkerUrl(workerUrl);

type GeoJsonData = Parameters<GeoJSONSource["setData"]>[0];
type BasemapKey = "sat" | "osm";
type PickMode = "none" | "a" | "b";

const SAMPLE_SPANS = sampleSpansJson as unknown as CableSpan[];

const NEPAL_CENTER: [number, number] = [84.6, 28.25];
const NEPAL_ZOOM = 6.7;

const BASEMAP_STYLES: Record<BasemapKey, StyleSpecification> = {
  sat: {
    version: 8,
    sources: {
      "base-tiles": {
        type: "raster",
        tiles: [
          "https://services.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        ],
        tileSize: 256,
        minzoom: 0,
        maxzoom: 19,
        attribution:
          "Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community"
      }
    },
    layers: [
      {
        id: "base-layer",
        type: "raster",
        source: "base-tiles"
      }
    ]
  },
  osm: {
    version: 8,
    sources: {
      "base-tiles": {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        minzoom: 0,
        maxzoom: 19,
        attribution: "© OpenStreetMap contributors"
      }
    },
    layers: [
      {
        id: "base-layer",
        type: "raster",
        source: "base-tiles"
      }
    ]
  }
};

// Application state
let spans: CableSpan[] = [];
let selectedSpanId: string | null = null;
let currentBasemap: BasemapKey = "sat";
let pickMode: PickMode = "none";
let map: LibreMap | null = null;
let mapReady = false;
let draftMarkerA: Marker | null = null;
let draftMarkerB: Marker | null = null;
let anchorAGpsAccuracyM: number | undefined;
let anchorACapturedViaGps = false;
let anchorBGpsAccuracyM: number | undefined;
let anchorBCapturedViaGps = false;
let stagedPhoto: StampedPhotoResult | null = null;
let stagedPhotoUrl: string | null = null;
let inspPhotoUrl: string | null = null;
let toastTimer: number | null = null;
let viewPref: DevicePref = "auto";
let activeLayout: ActiveLayout = "laptop";
let mobilePane: MobilePane = "split";
let paneBeforePick: MobilePane | null = null;
let mapResizeRaf: number | null = null;
let mapResizeObserver: ResizeObserver | null = null;
let inspectorRenderSeq = 0;
let registrySearchQuery = "";
const geoJsonCache = new MemoizedSpanGeoJson();
const tileCircuitBreaker = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 15_000 });
let pendingFlyTo: { center: [number, number]; zoom: number } | null = null;

// Typed DOM lookup helper
function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing required element #${id}`);
  return node as T;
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
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}


function safeFlyTo(center: [number, number], zoom: number): void {
  if (!map) return;
  const container = byId("map");
  if (container.clientWidth === 0 || container.clientHeight === 0) {
    pendingFlyTo = { center, zoom };
    return;
  }
  pendingFlyTo = null;
  map.flyTo({ center, zoom, essential: true });
}

function scheduleMapResize(): void {
  if (mapResizeRaf !== null) window.cancelAnimationFrame(mapResizeRaf);
  mapResizeRaf = window.requestAnimationFrame(() => {
    mapResizeRaf = null;
    if (!map) return;
    map.resize();
    const container = byId("map");
    if (pendingFlyTo && container.clientWidth > 0 && container.clientHeight > 0) {
      const target = pendingFlyTo;
      pendingFlyTo = null;
      map.flyTo({ center: target.center, zoom: target.zoom, essential: true });
    }
  });
}

function setMobilePane(next: MobilePane): void {
  mobilePane = next;
  document.body.dataset.mobilePane = next;
  document.querySelectorAll<HTMLButtonElement>(".mobile-pane-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mobilePane === next);
  });
  syncSandboxLayout(activeLayout);
  scheduleMapResize();
  resizeSandboxStage();
}

function syncLayoutMode(): void {
  activeLayout = resolveActiveLayout(viewPref, window.innerWidth, window.innerHeight);
  document.body.dataset.viewPref = viewPref;
  document.body.dataset.activeLayout = activeLayout;
  document.body.dataset.mobilePane = mobilePane;

  document.querySelectorAll<HTMLButtonElement>(".layout-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.viewMode === viewPref);
  });

  const badge = byId<HTMLSpanElement>("layout-badge");
  const shortLabel = layoutDisplayLabel(activeLayout).replace(" view", "");
  badge.textContent = viewPref === "auto" ? `Auto · ${shortLabel}` : `Preview · ${shortLabel}`;

  const sandboxOpen = !byId("panel-audit-sandbox").classList.contains("hidden");
  byId("mobile-view-bar").classList.toggle("hidden", sandboxOpen || !isPhoneLayout(activeLayout));

  syncSandboxLayout(activeLayout);
  scheduleMapResize();
}

function setViewPref(next: DevicePref): void {
  viewPref = next;
  syncLayoutMode();
  window.setTimeout(() => {
    scheduleMapResize();
    resizeSandboxStage();
  }, 80);
  window.setTimeout(() => {
    scheduleMapResize();
    resizeSandboxStage();
  }, 220);
}

function showToast(message: string, kind: "ok" | "err" | "info" = "ok"): void {
  const el = byId<HTMLDivElement>("global-toast");
  el.textContent = message;
  el.className = `toast toast-${kind}`;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.classList.add("hidden");
  }, 5500);
}

function getCurrentActor(): Actor {
  const tier = byId<HTMLSelectElement>("actor-tier").value as ReporterTier;
  const rawId = byId<HTMLInputElement>("actor-id").value.trim();
  const id = sanitizeText(rawId || "demo-actor-01", 64);
  return { id, tier };
}

function getExportOptions(): { includeSynthetic: boolean; includeProvisional: boolean } {
  return {
    includeSynthetic: byId<HTMLInputElement>("exp-include-synthetic").checked,
    includeProvisional: byId<HTMLInputElement>("exp-include-provisional").checked
  };
}

function parseOptionalNumber(input: HTMLInputElement): number | undefined {
  const raw = input.value.trim();
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function parseBufferInput(input: HTMLInputElement, defaultMeters: number): number {
  const raw = input.value.trim();
  if (raw === "") return defaultMeters;
  return Number(raw);
}

function getDraftAnchor(prefix: "a" | "b"): AnchorPoint | null {
  const lat = parseOptionalNumber(byId<HTMLInputElement>(`${prefix}-lat`));
  const lon = parseOptionalNumber(byId<HTMLInputElement>(`${prefix}-lon`));
  if (lat === undefined || lon === undefined) return null;
  const elev = parseOptionalNumber(byId<HTMLInputElement>(`${prefix}-elev`));
  return {
    lat: Math.round(lat * 1e6) / 1e6,
    lon: Math.round(lon * 1e6) / 1e6,
    elev_m: elev !== undefined ? Math.round(elev) : undefined,
    elev_source:
      elev !== undefined
        ? (prefix === "a" ? anchorACapturedViaGps : anchorBCapturedViaGps)
          ? "gps"
          : "unknown"
        : undefined
  };
}

function setAnchorInputs(prefix: "a" | "b", lat: number, lon: number, elev?: number): void {
  byId<HTMLInputElement>(`${prefix}-lat`).value = (Math.round(lat * 1e6) / 1e6).toFixed(6);
  byId<HTMLInputElement>(`${prefix}-lon`).value = (Math.round(lon * 1e6) / 1e6).toFixed(6);
  if (elev !== undefined && Number.isFinite(elev)) {
    byId<HTMLInputElement>(`${prefix}-elev`).value = String(Math.round(elev));
  }
}

function snapshotDraftForm(): DraftFormState {
  return {
    name: byId<HTMLInputElement>("in-name").value,
    district: byId<HTMLInputElement>("in-district").value,
    category: byId<HTMLSelectElement>("in-category").value as WireCategory,
    bufH: byId<HTMLInputElement>("in-buf-h").value,
    bufV: byId<HTMLInputElement>("in-buf-v").value,
    aLat: byId<HTMLInputElement>("a-lat").value,
    aLon: byId<HTMLInputElement>("a-lon").value,
    aElev: byId<HTMLInputElement>("a-elev").value,
    aViaGps: anchorACapturedViaGps,
    aAccuracyM: anchorAGpsAccuracyM,
    bLat: byId<HTMLInputElement>("b-lat").value,
    bLon: byId<HTMLInputElement>("b-lon").value,
    bElev: byId<HTMLInputElement>("b-elev").value,
    bViaGps: anchorBCapturedViaGps,
    bAccuracyM: anchorBGpsAccuracyM
  };
}

function persistDraftNow(): void {
  saveDraftToStorage(snapshotDraftForm());
}

function restoreSavedDraftIfPresent(): boolean {
  const saved = loadDraftFromStorage();
  if (!saved) return false;
  byId<HTMLInputElement>("in-name").value = saved.name;
  byId<HTMLInputElement>("in-district").value = saved.district;
  byId<HTMLSelectElement>("in-category").value = saved.category;
  byId<HTMLInputElement>("in-buf-h").value = saved.bufH;
  byId<HTMLInputElement>("in-buf-v").value = saved.bufV;
  byId<HTMLInputElement>("a-lat").value = saved.aLat;
  byId<HTMLInputElement>("a-lon").value = saved.aLon;
  byId<HTMLInputElement>("a-elev").value = saved.aElev;
  anchorACapturedViaGps = saved.aViaGps;
  anchorAGpsAccuracyM = saved.aAccuracyM;
  byId<HTMLInputElement>("b-lat").value = saved.bLat;
  byId<HTMLInputElement>("b-lon").value = saved.bLon;
  byId<HTMLInputElement>("b-elev").value = saved.bElev;
  anchorBCapturedViaGps = saved.bViaGps;
  anchorBGpsAccuracyM = saved.bAccuracyM;

  if (saved.aLat && saved.aLon) {
    byId("gps-a-status").textContent = saved.aViaGps
      ? `Restored GPS lock${saved.aAccuracyM !== undefined ? ` (±${Math.round(saved.aAccuracyM)} m)` : ""}.`
      : "Restored Anchor A pin from local draft.";
  }
  if (saved.bLat && saved.bLon) {
    byId("gps-b-status").textContent = saved.bViaGps
      ? `Restored GPS lock${saved.bAccuracyM !== undefined ? ` (±${Math.round(saved.bAccuracyM)} m)` : ""}.`
      : "Restored Anchor B pin from local draft.";
  }
  return true;
}

function emptyFeatureCollection(): GeoJsonData {
  return { type: "FeatureCollection" as const, features: [] };
}

function buildDraftGeoJson(): GeoJsonData {
  const a = getDraftAnchor("a");
  const b = getDraftAnchor("b");
  const rawBufH = parseBufferInput(byId<HTMLInputElement>("in-buf-h"), 300);
  const previewBufH = Number.isFinite(rawBufH) ? Math.min(2000, Math.max(100, rawBufH)) : 300;
  if (!a || !b) return emptyFeatureCollection();

  const features = [
    {
      type: "Feature",
      properties: { kind: "draft_corridor" },
      geometry: {
        type: "Polygon",
        coordinates: [buildCorridorPolygon(a, b, previewBufH)]
      }
    },
    {
      type: "Feature",
      properties: { kind: "draft_wire" },
      geometry: {
        type: "LineString",
        coordinates: [
          [a.lon, a.lat],
          [b.lon, b.lat]
        ]
      }
    }
  ];
  return { type: "FeatureCollection", features } as unknown as GeoJsonData;
}

function buildObstaclePointsGeoJson(): GeoJsonData {
  const visible = filterExportableSpans(spans, getExportOptions());
  const features = visible.map((span) => {
    const mid = midpoint(span.anchor_a, span.anchor_b);
    return {
      type: "Feature",
      id: `${span.id}-dot`,
      properties: {
        id: span.id,
        name: span.name,
        status: span.status
      },
      geometry: {
        type: "Point",
        coordinates: [mid.lon, mid.lat]
      }
    };
  });
  return { type: "FeatureCollection", features } as unknown as GeoJsonData;
}

function attachObstacleLayers(m: LibreMap): void {
  const opts = getExportOptions();
  const data = exportGeoJson(spans, opts) as unknown as GeoJsonData;

  if (!m.getSource("obstacles")) {
    m.addSource("obstacles", { type: "geojson", data });
  }
  if (!m.getSource("obstacle-points")) {
    m.addSource("obstacle-points", { type: "geojson", data: buildObstaclePointsGeoJson() });
  }
  if (!m.getSource("draft-span")) {
    m.addSource("draft-span", { type: "geojson", data: buildDraftGeoJson() });
  }

  // Corridor fill polygons (distinct colors: Red, Orange, Purple)
  if (!m.getLayer("obstacle-corridors-fill")) {
    m.addLayer({
      id: "obstacle-corridors-fill",
      type: "fill",
      source: "obstacles",
      filter: ["==", ["get", "feature_kind"], "buffer_corridor"],
      paint: {
        "fill-color": [
          "match",
          ["get", "status"],
          "active",
          "#ef4444",
          "pending_removal",
          "#f97316",
          "provisional",
          "#a855f7",
          "#6b7280"
        ],
        "fill-opacity": 0.28
      }
    });
  }

  // Corridor outlines
  if (!m.getLayer("obstacle-corridors-outline")) {
    m.addLayer({
      id: "obstacle-corridors-outline",
      type: "line",
      source: "obstacles",
      filter: ["==", ["get", "feature_kind"], "buffer_corridor"],
      paint: {
        "line-color": [
          "match",
          ["get", "status"],
          "active",
          "#dc2626",
          "pending_removal",
          "#ea580c",
          "provisional",
          "#9333ea",
          "#4b5563"
        ],
        "line-width": 2,
        "line-dasharray": [3, 2]
      }
    });
  }

  // Wire centerlines
  if (!m.getLayer("obstacle-wires")) {
    m.addLayer({
      id: "obstacle-wires",
      type: "line",
      source: "obstacles",
      filter: ["==", ["get", "feature_kind"], "wire_centerline"],
      paint: {
        "line-color": [
          "match",
          ["get", "status"],
          "active",
          "#ef4444",
          "pending_removal",
          "#fb923c",
          "provisional",
          "#c084fc",
          "#1f2937"
        ],
        "line-width": 3.5
      }
    });
  }

  // High-visibility midpoint markers so spans show immediately at national zoom
  if (!m.getLayer("obstacle-dots")) {
    m.addLayer({
      id: "obstacle-dots",
      type: "circle",
      source: "obstacle-points",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 7.5, 12, 6, 15, 5],
        "circle-color": [
          "match",
          ["get", "status"],
          "active",
          "#dc2626",
          "pending_removal",
          "#f97316",
          "provisional",
          "#9333ea",
          "#6b7280"
        ],
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2.2
      }
    });
  }

  // Draft intake preview (distinct Cyan-Blue)
  if (!m.getLayer("draft-corridor-fill")) {
    m.addLayer({
      id: "draft-corridor-fill",
      type: "fill",
      source: "draft-span",
      filter: ["==", ["get", "kind"], "draft_corridor"],
      paint: {
        "fill-color": "#06b6d4",
        "fill-opacity": 0.24
      }
    });
  }
  if (!m.getLayer("draft-corridor-line")) {
    m.addLayer({
      id: "draft-corridor-line",
      type: "line",
      source: "draft-span",
      filter: ["==", ["get", "kind"], "draft_corridor"],
      paint: {
        "line-color": "#0284c7",
        "line-width": 2,
        "line-dasharray": [2, 2]
      }
    });
  }
  if (!m.getLayer("draft-wire-line")) {
    m.addLayer({
      id: "draft-wire-line",
      type: "line",
      source: "draft-span",
      filter: ["==", ["get", "kind"], "draft_wire"],
      paint: {
        "line-color": "#0284c7",
        "line-width": 3.5
      }
    });
  }
}

function refreshMapSources(): void {
  if (!map || !mapReady) return;
  const obs = map.getSource("obstacles") as GeoJSONSource | undefined;
  if (obs) {
    void obs.setData(geoJsonCache.get(spans, getExportOptions()) as unknown as GeoJsonData);
  }
  const pts = map.getSource("obstacle-points") as GeoJSONSource | undefined;
  if (pts) {
    void pts.setData(buildObstaclePointsGeoJson());
  }
  refreshDraftPreview();
}

function refreshDraftPreview(): void {
  const a = getDraftAnchor("a");
  const b = getDraftAnchor("b");

  if (map) {
    if (a) {
      if (!draftMarkerA) {
        draftMarkerA = new Marker({ color: "#0284c7" }).setLngLat([a.lon, a.lat]).addTo(map);
      } else {
        draftMarkerA.setLngLat([a.lon, a.lat]);
      }
    } else if (draftMarkerA) {
      draftMarkerA.remove();
      draftMarkerA = null;
    }

    if (b) {
      if (!draftMarkerB) {
        draftMarkerB = new Marker({ color: "#0f172a" }).setLngLat([b.lon, b.lat]).addTo(map);
      } else {
        draftMarkerB.setLngLat([b.lon, b.lat]);
      }
    } else if (draftMarkerB) {
      draftMarkerB.remove();
      draftMarkerB = null;
    }

    if (mapReady) {
      const draftSrc = map.getSource("draft-span") as GeoJSONSource | undefined;
      if (draftSrc) {
        void draftSrc.setData(buildDraftGeoJson());
      }
    }
  }

  updateDraftMetricsAndDuplicates(a, b);
}

function updateDraftMetricsAndDuplicates(a: AnchorPoint | null, b: AnchorPoint | null): void {
  const metricsEl = byId<HTMLDivElement>("draft-metrics");
  const dupEl = byId<HTMLDivElement>("dup-alert");
  clearNode(metricsEl);
  clearNode(dupEl);

  if (!a || !b) {
    metricsEl.classList.add("hidden");
    dupEl.classList.add("hidden");
    return;
  }

  const slope = computeSpanSlopeMetrics(a, b);
  const lenM = Math.round(slope.horizontalLengthM);
  const brg = Math.round(initialBearingDeg(a, b));
  const slopeSuffix =
    slope.deltaElevM !== undefined && Math.abs(slope.deltaElevM) >= 1
      ? ` · Chord ${Math.round(slope.chordLengthM)} m (Slope ${slope.slopeDeg >= 0 ? "+" : ""}${slope.slopeDeg.toFixed(1)}°, ΔE ${slope.deltaElevM > 0 ? "+" : ""}${Math.round(slope.deltaElevM)} m)`
      : "";
  const bufH = parseBufferInput(byId<HTMLInputElement>("in-buf-h"), 300);
  const bufV = parseBufferInput(byId<HTMLInputElement>("in-buf-v"), 150);
  const maxElev = [a.elev_m, b.elev_m].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  const ceilText =
    maxElev.length > 0
      ? `${metersToFeet(Math.round(Math.max(...maxElev) + bufV))} ft MSL (${Math.round(Math.max(...maxElev) + bufV)} m)`
      : "Unknown (add elevation)";

  metricsEl.classList.remove("hidden");
  metricsEl.appendChild(
    makeEl("div", "", `Span: ${lenM} m${slopeSuffix} | Bearing A→B: ${brg}° | Buffer: ±${bufH} m H / +${bufV} m V`)
  );
  const modeLabel =
    resolveCaptureMethod(anchorACapturedViaGps, anchorBCapturedViaGps) === "dual_gps"
      ? "Capture: dual_gps (both banks GPS-locked)"
      : "Capture: one_bank_gps_sat_tap";
  metricsEl.appendChild(makeEl("div", "", `Clearance ceiling: ${ceilText} · ${modeLabel}`));

  const matches = findSpatialDuplicates({ anchor_a: a, anchor_b: b }, spans);
  if (matches.length === 0) {
    dupEl.classList.add("hidden");
    return;
  }

  const top = matches[0]!;
  dupEl.classList.remove("hidden");
  dupEl.className = `alert-box ${top.severity === "exact_duplicate" ? "alert-error" : "alert-warn"}`;
  dupEl.appendChild(
    makeEl(
      "div",
      "",
      top.severity === "exact_duplicate"
        ? `Duplicate blocked: ${top.reason}`
        : `Possible duplicate warning: ${top.reason}`
    )
  );

  const jumpBtn = makeEl("button", "btn btn-outline", `Inspect existing ${top.existingSpanId}`);
  jumpBtn.type = "button";
  jumpBtn.addEventListener("click", () => {
    selectSpan(top.existingSpanId, true);
    switchSideTab("registry");
  });
  dupEl.appendChild(jumpBtn);
}

function setPickMode(next: PickMode): void {
  pickMode = next;
  const note = byId<HTMLDivElement>("pick-mode-note");
  const banner = byId<HTMLDivElement>("map-pick-banner");
  const bannerText = byId<HTMLSpanElement>("map-pick-banner-text");
  const btnA = byId<HTMLButtonElement>("btn-pick-a");
  const btnB = byId<HTMLButtonElement>("btn-pick-b");
  btnA.classList.toggle("active-pick", next === "a");
  btnB.classList.toggle("active-pick", next === "b");

  if (next === "none") {
    note.classList.add("hidden");
    banner.classList.add("hidden");
    if (map) map.getCanvas().style.cursor = "";
    if (paneBeforePick !== null && isPhoneLayout(activeLayout)) {
      const restore = paneBeforePick;
      paneBeforePick = null;
      setMobilePane(restore);
    } else {
      paneBeforePick = null;
    }
    return;
  }

  const promptText =
    next === "a"
      ? "Tap the map to place Anchor A (starting riverbank)."
      : "Tap the opposite riverbank on Satellite view for Anchor B.";
  note.classList.remove("hidden");
  note.textContent = promptText;
  bannerText.textContent = promptText;
  banner.classList.remove("hidden");

  if (isPhoneLayout(activeLayout) && mobilePane !== "map") {
    paneBeforePick = mobilePane;
    setMobilePane("map");
  }
  if (map) map.getCanvas().style.cursor = "crosshair";
}

function switchSideTab(tab: "report" | "registry" | "exports"): void {
  document.querySelectorAll<HTMLButtonElement>(".sub-tab").forEach((btn) => {
    const active = btn.dataset.sideTab === tab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  const reportEl = byId("side-report");
  const registryEl = byId("side-registry");
  const exportsEl = byId("side-exports");
  reportEl.classList.toggle("hidden", tab !== "report");
  registryEl.classList.toggle("hidden", tab !== "registry");
  exportsEl.classList.toggle("hidden", tab !== "exports");
  const activePanel = tab === "report" ? reportEl : tab === "registry" ? registryEl : exportsEl;
  animatePanelReveal(activePanel);
  if (tab === "exports") updateExportSummary();
  if (tab === "registry") void renderInspector();
}

function switchMainTab(tab: "map-intake" | "audit-sandbox"): void {
  document.querySelectorAll<HTMLButtonElement>(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mainTab === tab);
  });
  byId("panel-map-intake").classList.toggle("hidden", tab !== "map-intake");
  byId("panel-audit-sandbox").classList.toggle("hidden", tab !== "audit-sandbox");
  setSandboxVisibility(tab === "audit-sandbox");
  syncLayoutMode();
  if (tab === "map-intake" && map) {
    window.setTimeout(scheduleMapResize, 50);
  } else if (tab === "audit-sandbox") {
    animateSandboxEnter();
    window.setTimeout(resizeSandboxStage, 60);
  }
}

function generateNextSpanId(district: string): string {
  const letters = district.toUpperCase().replace(/[^A-Z]/g, "");
  const code = (letters.slice(0, 3) || "NPL").padEnd(3, "X");
  let maxNum = 0;
  const re = new RegExp(`^NRCO-${code}-(\\d+)$`);
  for (const s of spans) {
    const m = re.exec(s.id);
    if (m && m[1]) {
      maxNum = Math.max(maxNum, Number(m[1]));
    }
  }
  return `NRCO-${code}-${String(maxNum + 1).padStart(3, "0")}`;
}

function flyToTarget(target: string): void {
  if (!map) return;
  if (target === "nepal") {
    safeFlyTo(NEPAL_CENTER, NEPAL_ZOOM);
    return;
  }
  const found = spans.find((s) => s.id === target);
  if (!found) return;
  const midLon = (found.anchor_a.lon + found.anchor_b.lon) / 2;
  const midLat = (found.anchor_a.lat + found.anchor_b.lat) / 2;
  safeFlyTo([midLon, midLat], 14.3);
  selectSpan(found.id, false);
  if (isPhoneLayout(activeLayout) && mobilePane === "panel") {
    setMobilePane("split");
  }
}

function selectSpan(spanId: string, shouldFly: boolean): void {
  selectedSpanId = spanId;
  renderSpanList();
  void renderInspector();
  if (shouldFly) {
    const found = spans.find((s) => s.id === spanId);
    if (found && map) {
      safeFlyTo(
        [
          (found.anchor_a.lon + found.anchor_b.lon) / 2,
          (found.anchor_a.lat + found.anchor_b.lat) / 2
        ],
        14.4
      );
    }
  }
}

function renderSpanList(): void {
  const container = byId<HTMLDivElement>("span-list");
  clearNode(container);
  const filter = byId<HTMLSelectElement>("filter-status").value;
  const list = filterSpans(spans, filter, registrySearchQuery);

  if (list.length === 0) {
    const empty = makeEl("div", "empty-state");
    empty.appendChild(makeEl("div", "empty-state-title", "No matching cable spans"));
    empty.appendChild(
      makeEl(
        "p",
        "hint",
        registrySearchQuery.trim()
          ? `No obstacles match "${registrySearchQuery.trim()}" under this status filter.`
          : "No spans match this status filter yet."
      )
    );
    const resetBtn = makeEl("button", "btn btn-outline btn-compact", "Reset Search & Filters");
    resetBtn.type = "button";
    resetBtn.addEventListener("click", () => {
      byId<HTMLSelectElement>("filter-status").value = "all";
      byId<HTMLInputElement>("filter-search").value = "";
      registrySearchQuery = "";
      renderSpanList();
    });
    empty.appendChild(resetBtn);
    container.appendChild(empty);
    return;
  }

  for (const s of list) {
    const btn = makeEl("button", `span-item${s.id === selectedSpanId ? " selected" : ""}`);
    btn.type = "button";
    const top = makeEl("div", "span-item-top");
    top.appendChild(makeEl("span", "span-item-id", s.synthetic ? `${s.id} · DEMO` : s.id));
    top.appendChild(makeEl("span", `badge badge-${s.status}`, s.status.replace("_", " ")));
    btn.appendChild(top);
    btn.appendChild(makeEl("div", "span-item-name", s.name));
    const slope = computeSpanSlopeMetrics(s.anchor_a, s.anchor_b);
    const lenM = Math.round(slope.horizontalLengthM);
    const ceilM = clearanceCeilingMeters(s);
    const ceilStr = ceilM !== undefined ? `${metersToFeet(ceilM)} ft MSL` : "Elev TBD";
    const slopeStr =
      slope.deltaElevM !== undefined && Math.abs(slope.deltaElevM) >= 5
        ? ` · ${slope.slopeDeg >= 0 ? "+" : ""}${slope.slopeDeg.toFixed(1)}°`
        : "";
    btn.appendChild(makeEl("div", "span-item-sub", `${s.district} · ${lenM} m${slopeStr} · ${ceilStr}`));
    btn.addEventListener("click", () => selectSpan(s.id, true));
    container.appendChild(btn);
  }
}

function applyTransition(spanId: string, fn: (span: CableSpan, actor: Actor) => CableSpan): void {
  const idx = spans.findIndex((s) => s.id === spanId);
  if (idx < 0) return;
  const errBox = byId<HTMLDivElement>("insp-error");
  errBox.classList.add("hidden");
  const previous = spans[idx]!;
  try {
    const updated = fn(previous, getCurrentActor());
    spans[idx] = updated;
    refreshMapSources();
    renderSpanList();
    updateExportSummary();
    updateSandboxRegisteredSpans(spans);
    void renderInspector();
    showToast(`${updated.id} → ${updated.status.toUpperCase()}`, "ok");

    void saveSpanRecord(updated).catch(() => {
      const rollbackIdx = spans.findIndex((s) => s.id === spanId);
      if (rollbackIdx >= 0) spans[rollbackIdx] = previous;
      refreshMapSources();
      renderSpanList();
      updateExportSummary();
      updateSandboxRegisteredSpans(spans);
      void renderInspector();
      showToast("Storage write failed — rolled back lifecycle change.", "err");
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Lifecycle action rejected.";
    errBox.textContent = msg;
    errBox.classList.remove("hidden");
  }
}

function syncActorInputs(source: "report" | "inspector", suggestDefaultId = false): void {
  const repTier = byId<HTMLSelectElement>("actor-tier");
  const repId = byId<HTMLInputElement>("actor-id");
  const inspTier = byId<HTMLSelectElement>("insp-actor-tier");
  const inspId = byId<HTMLInputElement>("insp-actor-id");

  const nextTier = source === "report" ? repTier.value : inspTier.value;
  let nextId = source === "report" ? repId.value : inspId.value;

  if (suggestDefaultId && nextId.trim().startsWith("demo-")) {
    if (nextTier === "tier1_aviation") nextId = "demo-pilot-a";
    if (nextTier === "tier2_project") nextId = "demo-hydro-01";
    if (nextTier === "tier3_public") nextId = "demo-citizen-01";
  }

  repTier.value = nextTier;
  inspTier.value = nextTier;
  if (repId.value !== nextId) repId.value = nextId;
  if (inspId.value !== nextId) inspId.value = nextId;

  updateInspectorRoleSummary();
}

function updateInspectorRoleSummary(): void {
  const actor = getCurrentActor();
  byId("insp-role-summary").textContent = `Acting as: ${actor.id} (${actor.tier})`;
  const tierShort =
    actor.tier === "tier1_aviation"
      ? "Tier 1 Aviation"
      : actor.tier === "tier2_project"
        ? "Tier 2 Project"
        : "Tier 3 Public";
  const disclosureLabel = document.getElementById("role-disclosure-label");
  if (disclosureLabel) {
    disclosureLabel.textContent = `${tierShort} · ${actor.id}`;
  }
}

async function renderInspector(): Promise<void> {
  const renderSeq = ++inspectorRenderSeq;
  const card = byId<HTMLDivElement>("inspector-card");
  const emptyCard = byId<HTMLDivElement>("insp-empty");
  const span = spans.find((s) => s.id === selectedSpanId);
  if (!span) {
    card.classList.add("hidden");
    emptyCard.classList.remove("hidden");
    return;
  }
  emptyCard.classList.add("hidden");
  card.classList.remove("hidden");

  byId("insp-title").textContent = `${span.id}: ${span.name}`;
  const badge = byId("insp-status");
  badge.textContent = span.status.replace("_", " ");
  badge.className = `badge badge-${span.status}`;

  const meta = byId<HTMLDivElement>("insp-meta");
  clearNode(meta);
  const slope = computeSpanSlopeMetrics(span.anchor_a, span.anchor_b);
  const lenM = Math.round(slope.horizontalLengthM);
  const ceilM = clearanceCeilingMeters(span);
  const slopeText =
    slope.deltaElevM !== undefined
      ? `${slope.slopeDeg >= 0 ? "+" : ""}${slope.slopeDeg.toFixed(1)}° (Chord ${Math.round(slope.chordLengthM)} m, ΔE ${slope.deltaElevM > 0 ? "+" : ""}${Math.round(slope.deltaElevM)} m)`
      : "Unknown (add both bank elevations)";
  const fields: Array<[string, string]> = [
    ["District", span.district],
    ["Category", span.category],
    ["Span & Slope", `${lenM} m H · ${slopeText}`],
    ["Ceiling", ceilM !== undefined ? `${metersToFeet(ceilM)} ft (${ceilM} m)` : "Unknown"],
    ["Buffers", `±${span.buffer_horizontal_m} m H / +${span.buffer_vertical_m} m V`],
    ["Capture", span.capture_method],
    ["Last Active", span.last_confirmed_at.slice(0, 19).replace("T", " ") + "Z"],
    ["Key #1 Flag", span.removal_flag ? span.removal_flag.actor_id : "None"]
  ];
  for (const [k, v] of fields) {
    const row = makeEl("div");
    const strong = makeEl("strong", "", `${k}: `);
    row.appendChild(strong);
    row.appendChild(document.createTextNode(v));
    meta.appendChild(row);
  }

  updateInspectorRoleSummary();

  const actions = byId<HTMLDivElement>("insp-actions");
  clearNode(actions);
  byId("insp-error").classList.add("hidden");

  if (span.status === "provisional") {
    const bVerify = makeEl("button", "btn btn-primary", "Verify → Active");
    bVerify.type = "button";
    bVerify.addEventListener("click", () =>
      applyTransition(span.id, (s, a) => verifyProvisionalSpan(s, a, new Date().toISOString(), "Verified in Phase 2a demo"))
    );
    const bReject = makeEl("button", "btn btn-danger-outline", "Reject (Tier 1)");
    bReject.type = "button";
    bReject.addEventListener("click", () =>
      applyTransition(span.id, (s, a) => rejectProvisionalSpan(s, a, new Date().toISOString(), "Rejected as false report"))
    );
    actions.append(bVerify, bReject);
  } else if (span.status === "active") {
    const bConfirm = makeEl("button", "btn btn-primary", "Confirm Still Active");
    bConfirm.type = "button";
    bConfirm.addEventListener("click", () =>
      applyTransition(span.id, (s, a) => confirmSpanStillActive(s, a, new Date().toISOString(), "Visual re-confirmation"))
    );
    const bFlag = makeEl("button", "btn btn-warn", "Flag Removed (Key #1)");
    bFlag.type = "button";
    bFlag.addEventListener("click", () =>
      applyTransition(span.id, (s, a) =>
        requestRemoval(s, a, { note: "Not observed during pass; awaiting Key #2." })
      )
    );
    actions.append(bConfirm, bFlag);
  } else if (span.status === "pending_removal") {
    const bReinstate = makeEl("button", "btn btn-primary", "Reinstate Active");
    bReinstate.type = "button";
    bReinstate.addEventListener("click", () =>
      applyTransition(span.id, (s, a) =>
        confirmSpanStillActive(s, a, new Date().toISOString(), "Wire still standing; reinstated.")
      )
    );
    const bConfirmRem = makeEl("button", "btn btn-danger-outline", "Confirm Removal (Key #2)");
    bConfirmRem.type = "button";
    bConfirmRem.addEventListener("click", () =>
      applyTransition(span.id, (s, a) =>
        confirmRemoval(s, a, undefined, new Date().toISOString(), "Confirmed dismantled by second actor.")
      )
    );
    actions.append(bReinstate, bConfirmRem);
  } else {
    actions.appendChild(makeEl("span", "hint", "Archived spans are read-only; submit a new record if re-erected."));
  }

  const histEl = byId<HTMLUListElement>("insp-history");
  clearNode(histEl);
  for (const ev of span.history) {
    const li = makeEl("li");
    const ts = ev.at.slice(0, 19).replace("T", " ") + "Z";
    let line = `${ts} — ${ev.action} by ${ev.actor_id} (${ev.actor_tier})`;
    if (ev.evidence?.sha256) {
      line += ` [photo sha256:${ev.evidence.sha256.slice(0, 10)}…]`;
    }
    if (ev.note) {
      line += ` — ${ev.note}`;
    }
    li.textContent = line;
    histEl.appendChild(li);
  }

  // Load locally stored stamped photo asynchronously with sequence guard
  const photoWrap = byId<HTMLDivElement>("insp-photo-wrap");
  const photoImg = byId<HTMLImageElement>("insp-photo-img");
  const photoStamp = byId<HTMLElement>("insp-photo-stamp");
  const photoRec = await loadPhotoRecord(span.id);
  if (renderSeq !== inspectorRenderSeq) return;

  if (inspPhotoUrl) {
    URL.revokeObjectURL(inspPhotoUrl);
    inspPhotoUrl = null;
  }
  if (photoRec) {
    inspPhotoUrl = URL.createObjectURL(photoRec.blob);
    photoImg.src = inspPhotoUrl;
    photoStamp.textContent = `${photoRec.stampLine} | SHA-256 ${photoRec.sha256.slice(0, 16)}…`;
    photoWrap.classList.remove("hidden");
  } else {
    photoImg.removeAttribute("src");
    photoWrap.classList.add("hidden");
  }
}

function requestLiveGps(
  timeoutMs = 15000
): Promise<{ lat: number; lon: number; elevM?: number; accuracyM: number }> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("Geolocation API is unavailable in this browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          elevM:
            typeof pos.coords.altitude === "number" && Number.isFinite(pos.coords.altitude)
              ? pos.coords.altitude
              : undefined,
          accuracyM: pos.coords.accuracy
        });
      },
      (err) => reject(new Error(err.message || "GPS permission denied or timed out.")),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}

async function handleLiveGpsAnchor(bank: "a" | "b"): Promise<void> {
  const status = byId<HTMLDivElement>(`gps-${bank}-status`);
  const label = bank === "a" ? "Anchor A" : "Anchor B";
  status.textContent = `Acquiring high-accuracy GNSS lock for ${label}…`;
  try {
    const fix = await requestLiveGps();
    if (bank === "a") {
      anchorAGpsAccuracyM = fix.accuracyM;
      anchorACapturedViaGps = true;
    } else {
      anchorBGpsAccuracyM = fix.accuracyM;
      anchorBCapturedViaGps = true;
    }
    setAnchorInputs(bank, fix.lat, fix.lon, fix.elevM);
    const accOk = isGpsAccuracyAcceptable(fix.accuracyM, GPS_MAX_ACCURACY_M);
    const nextHint =
      bank === "a"
        ? "Set Anchor B via Live GPS or Tap Map."
        : anchorACapturedViaGps
          ? "Dual-bank GPS lock ready!"
          : "Set Anchor A via Live GPS or Tap Map.";
    status.textContent = accOk
      ? `GPS locked (±${Math.round(fix.accuracyM)} m)${fix.elevM !== undefined ? `, alt ${Math.round(fix.elevM)} m` : ""}. ${nextHint}`
      : `Coarse GPS fix (±${Math.round(fix.accuracyM)} m > ±${GPS_MAX_ACCURACY_M} m). Wait for open sky or verify pin manually.`;
    persistDraftNow();
    refreshDraftPreview();
    if (map) {
      safeFlyTo([fix.lon, fix.lat], 15.2);
    }
  } catch (err) {
    status.textContent = `GPS error: ${err instanceof Error ? err.message : "unknown"}`;
    showToast(status.textContent, "err");
  }
}

async function handlePhotoSelected(file: File): Promise<void> {
  const status = byId<HTMLDivElement>("photo-status");
  const allowFallback = byId<HTMLInputElement>("photo-allow-fallback").checked;
  status.textContent = "Locking GPS at shutter time and stamping photo…";

  try {
    let lat: number | undefined;
    let lon: number | undefined;
    let accuracyM: number | undefined;
    let elevM: number | undefined;
    let statusTag = "NRCO-PROV";

    try {
      const fix = await requestLiveGps(10000);
      lat = fix.lat;
      lon = fix.lon;
      accuracyM = fix.accuracyM;
      elevM = fix.elevM;
    } catch (gpsErr) {
      if (!allowFallback) {
        throw new Error(
          `Blocked stale gallery upload without live GPS (${gpsErr instanceof Error ? gpsErr.message : "no fix"}). Enable Desktop test mode only when testing offline on a PC.`
        );
      }
      const fallbackAnchor = getDraftAnchor("a") ?? getDraftAnchor("b");
      if (!fallbackAnchor) {
        throw new Error("Desktop test mode needs Anchor A or B coordinates entered before stamping.");
      }
      lat = fallbackAnchor.lat;
      lon = fallbackAnchor.lon;
      accuracyM = getDraftAnchor("a") ? anchorAGpsAccuracyM : anchorBGpsAccuracyM;
      elevM = fallbackAnchor.elev_m;
      statusTag = "DEMO-STAMP";
    }

    if (!isGpsAccuracyAcceptable(accuracyM, GPS_MAX_ACCURACY_M) && !allowFallback) {
      throw new Error(
        `GPS accuracy (±${Math.round(accuracyM ?? 999)} m) exceeds ±${GPS_MAX_ACCURACY_M} m cutoff. Move to clearer sky before photographing.`
      );
    }

    const result = await stampPhotoWithCoordinates(file, {
      lat,
      lon,
      accuracyM,
      elevM,
      capturedAt: new Date(),
      statusTag
    });

    if (stagedPhotoUrl) URL.revokeObjectURL(stagedPhotoUrl);
    stagedPhoto = result;
    stagedPhotoUrl = URL.createObjectURL(result.blob);

    byId<HTMLImageElement>("photo-preview-img").src = stagedPhotoUrl;
    byId<HTMLElement>("photo-sha-text").textContent = `SHA-256: ${result.sha256.slice(0, 20)}… (${result.extension.toUpperCase()}, ${Math.round(result.sizeBytes / 1024)} KB)`;
    const dlLink = byId<HTMLAnchorElement>("photo-download-link");
    dlLink.href = stagedPhotoUrl;
    dlLink.download = `nrco-stamped-${Date.now()}.${result.extension}`;
    byId("photo-preview-wrap").classList.remove("hidden");
    status.textContent = `Stamped (${result.extension.toUpperCase()}): ${result.stampLine}`;
    showToast(`Photo encoded to compact ${result.extension.toUpperCase()}, stamped & EXIF stripped.`, "ok");
  } catch (err) {
    stagedPhoto = null;
    byId("photo-preview-wrap").classList.add("hidden");
    const msg = err instanceof Error ? err.message : "Failed to stamp photo.";
    status.textContent = msg;
    showToast(msg, "err");
  }
}

async function handleSubmitSpan(): Promise<void> {
  const actor = getCurrentActor();
  const name = byId<HTMLInputElement>("in-name").value.trim();
  const district = byId<HTMLInputElement>("in-district").value.trim() || "Unknown";
  const category = byId<HTMLSelectElement>("in-category").value as WireCategory;
  const bufH = parseBufferInput(byId<HTMLInputElement>("in-buf-h"), 300);
  const bufV = parseBufferInput(byId<HTMLInputElement>("in-buf-v"), 150);
  const anchorA = getDraftAnchor("a");
  const anchorB = getDraftAnchor("b");

  if (!anchorA || !anchorB) {
    showToast("Set both Anchor A and Anchor B before saving.", "err");
    return;
  }

  const nowIso = new Date().toISOString();
  const id = generateNextSpanId(district);
  const captureMethod: CaptureMethod = resolveCaptureMethod(
    anchorACapturedViaGps,
    anchorBCapturedViaGps
  );

  try {
    const newSpan = createSpan(
      {
        id,
        synthetic: true,
        name: name || `${district} Cable Span`,
        district,
        category,
        anchor_a: anchorA,
        anchor_b: anchorB,
        capture_method: captureMethod,
        buffer_horizontal_m: bufH,
        buffer_vertical_m: bufV,
        evidence: stagedPhoto
          ? {
              type: "live_photo",
              sha256: stagedPhoto.sha256,
              captured_at: nowIso,
              note: stagedPhoto.stampLine
            }
          : undefined,
        note: captureMethod === "dual_gps" ? "Submitted via web intake (dual-bank live GPS)." : anchorACapturedViaGps || anchorBCapturedViaGps ? "Submitted via web intake (one-bank live GPS + map tap)." : "Submitted via web intake (manual map tap demo)."
      },
      actor,
      nowIso,
      { existingSpans: spans }
    );

    const issues = validateSpan(newSpan);
    const errors = issues.filter((i) => i.severity === "error");
    if (errors.length > 0) {
      throw new LifecycleError(errors.map((e) => e.message).join(" | "));
    }

    const photoToSave = stagedPhoto;
    spans.unshift(newSpan);
    clearDraftForm();
    refreshMapSources();
    renderSpanList();
    updateExportSummary();
    updateSandboxRegisteredSpans(spans);
    selectSpan(newSpan.id, true);
    switchSideTab("registry");
    showToast(`Saved ${newSpan.id} (${newSpan.status}) locally. Ready to simulate in Flight Audit Sandbox.`, "ok");

    try {
      await saveSpanRecord(newSpan);
      if (photoToSave) {
        await savePhotoRecord({
          spanId: newSpan.id,
          sha256: photoToSave.sha256,
          stampLine: photoToSave.stampLine,
          blob: photoToSave.blob,
          savedAt: nowIso,
          syncState: "local_only_offline_queue"
        });
      }
      await updateQueueBadge();
    } catch {
      spans = spans.filter((s) => s.id !== newSpan.id);
      selectedSpanId = spans[0]?.id ?? null;
      refreshMapSources();
      renderSpanList();
      updateExportSummary();
      updateSandboxRegisteredSpans(spans);
      void renderInspector();
      showToast("IndexedDB write failed — rolled back new obstacle.", "err");
    }
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Could not save span.", "err");
  }
}

function clearDraftForm(): void {
  ["a-lat", "a-lon", "a-elev", "b-lat", "b-lon", "b-elev", "in-name", "in-district"].forEach((id) => {
    byId<HTMLInputElement>(id).value = "";
  });
  anchorAGpsAccuracyM = undefined;
  anchorACapturedViaGps = false;
  anchorBGpsAccuracyM = undefined;
  anchorBCapturedViaGps = false;
  clearDraftStorage();
  stagedPhoto = null;
  if (stagedPhotoUrl) {
    URL.revokeObjectURL(stagedPhotoUrl);
    stagedPhotoUrl = null;
  }
  byId("photo-preview-wrap").classList.add("hidden");
  byId<HTMLInputElement>("photo-input").value = "";
  byId("photo-status").textContent = "No photo attached.";
  byId("gps-a-status").textContent = "No GPS fix or map pin yet.";
  byId("gps-b-status").textContent = "No GPS fix or map pin yet.";
  setPickMode("none");
  refreshDraftPreview();
}

function triggerDownload(filename: string, data: string | Uint8Array, mime: string): void {
  const safeName = sanitizeDownloadFilename(filename);
  const blob =
    typeof data === "string"
      ? new Blob([data], { type: mime })
      : new Blob([data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer], {
          type: mime
        });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function updateExportSummary(): void {
  const opts = getExportOptions();
  const geo = exportGeoJson(spans, opts) as { features?: unknown[] };
  const spanCount = Math.floor((geo.features?.length ?? 0) / 2);
  byId("export-summary").textContent = `Currently eligible for export: ${spanCount} non-archived span(s) (of ${spans.length} total in local browser memory).`;
}

function exportForeFlightPackZip(): void {
  const opts = getExportOptions();
  if (filterExportableSpans(spans, opts).length === 0) {
    showToast("No eligible spans to export with current filters.", "err");
    return;
  }
  const kml = exportForeFlightKml(spans, opts);
  const csv = exportForeFlightWaypointsCsv(spans, opts);
  const manifest = buildForeFlightManifest({
    name: opts.includeSynthetic
      ? "Nepal Ropeway & Cable Obstacles (DEMO)"
      : "Nepal Ropeway & Cable Obstacles",
    abbreviation: "NRCO.NP",
    version: 1,
    organizationName: "Nepal Can Report (nepalcanreport.com)",
    effectiveDate: new Date().toISOString().slice(0, 10).replace(/-/g, "") + "T00:00:00"
  });

  const zipBytes = buildBrowserZipBytes([
    { name: "manifest.json", content: manifest },
    { name: "layers/nepal-cable-obstacles.kml", content: kml },
    { name: "navdata/user_waypoints.csv", content: csv }
  ]);
  triggerDownload("nrco-foreflight-pack.zip", zipBytes, "application/zip");
  showToast("Downloaded clean ForeFlight Content Pack (.zip).", "ok");
}

async function handleImportJson(file: File): Promise<void> {
  try {
    if (file.size > 5 * 1024 * 1024) {
      throw new SecurityError("Imported JSON must be under 5 MiB.");
    }
    const text = await file.text();
    const parsed = safeJsonParse<CableSpan[]>(text, 5 * 1024 * 1024);
    if (!Array.isArray(parsed)) {
      throw new SecurityError("Imported file must be a JSON array of CableSpan records.");
    }
    const report = validateDataset(parsed);
    if (!report.valid) {
      throw new Error(`Validation failed: ${report.errors[0]?.message ?? "invalid dataset"}`);
    }
    spans = parsed;
    selectedSpanId = spans[0]?.id ?? null;
    await replaceSavedSpans(spans);
    refreshMapSources();
    renderSpanList();
    void renderInspector();
    updateExportSummary();
    updateSandboxRegisteredSpans(spans);
    showToast(`Imported ${spans.length} validated span(s) (${report.warnings.length} warning(s)).`, "ok");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "JSON import rejected.", "err");
  }
}

async function updateQueueBadge(): Promise<void> {
  const count = await countQueuedPhotos();
  byId("queue-badge").textContent = `${count} local photo${count === 1 ? "" : "s"}`;
}

function updateNetworkBadge(): void {
  const badge = byId("network-badge");
  const online = navigator.onLine;
  badge.textContent = online ? "Online" : "Offline (local queue active)";
  badge.className = `pill ${online ? "pill-online" : "pill-offline"}`;
}

function initMap(): void {
  const fallback = byId<HTMLDivElement>("map-fallback");
  try {
    map = new LibreMap({
      container: "map",
      style: BASEMAP_STYLES[currentBasemap],
      center: NEPAL_CENTER,
      zoom: NEPAL_ZOOM,
      maxBounds: [
        [78.5, 25.0],
        [90.5, 32.0]
      ],
      attributionControl: { compact: true }
    });

    map.addControl(new NavigationControl({ visualizePitch: false }), "top-right");
    map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");

    const hideMapSkeleton = () => {
      byId("map-skeleton").classList.add("hidden");
    };
    const updateCircuitBanner = () => {
      const banner = byId("map-circuit-banner");
      const text = byId("map-circuit-text");
      if (tileCircuitBreaker.getState() === "OPEN") {
        const secs = Math.max(1, Math.ceil(tileCircuitBreaker.getRemainingCooldownMs() / 1000));
        const altLabel = currentBasemap === "sat" ? "OSM Street" : "Satellite";
        text.textContent = `Basemap tiles paused (${tileCircuitBreaker.getFailureCount()} errors, retry in ${secs}s). Try ${altLabel} or keep using offline tools.`;
        byId("btn-circuit-switch").textContent = `Switch to ${altLabel}`;
        banner.classList.remove("hidden");
      } else {
        banner.classList.add("hidden");
      }
    };

    map.on("load", () => {
      mapReady = true;
      hideMapSkeleton();
      tileCircuitBreaker.recordSuccess();
      updateCircuitBanner();
      if (map) attachObstacleLayers(map);
      refreshDraftPreview();
      scheduleMapResize();
    });

    map.on("idle", () => {
      if (mapReady) {
        hideMapSkeleton();
        if (tileCircuitBreaker.getState() === "HALF_OPEN") {
          tileCircuitBreaker.recordSuccess();
          updateCircuitBanner();
        }
      }
    });

    for (const interactiveLayer of ["obstacle-dots", "obstacle-wires", "obstacle-corridors-fill"]) {
      map.on("mouseenter", interactiveLayer, () => {
        if (map && pickMode === "none") map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", interactiveLayer, () => {
        if (map && pickMode === "none") map.getCanvas().style.cursor = "";
      });
    }

    map.on("error", (ev) => {
      if (ev.error instanceof GPUInitializationError) {
        hideMapSkeleton();
        fallback.classList.remove("hidden");
        fallback.textContent =
          "WebGL2 context was lost or could not be restored. You can continue using the sidebar to log coordinates, stamp photos, and export EFB files.";
        return;
      }
      if (tileCircuitBreaker.recordFailure() === "OPEN") {
        hideMapSkeleton();
        updateCircuitBanner();
      }
    });

    map.on("click", (e: MapMouseEvent) => {
      if (!map) return;
      if (pickMode === "a") {
        anchorACapturedViaGps = false;
        anchorAGpsAccuracyM = undefined;
        setAnchorInputs("a", e.lngLat.lat, e.lngLat.lng);
        byId("gps-a-status").textContent = "Anchor A pinned on map.";
        setPickMode("none");
        persistDraftNow();
        refreshDraftPreview();
        return;
      }
      if (pickMode === "b") {
        anchorBCapturedViaGps = false;
        anchorBGpsAccuracyM = undefined;
        setAnchorInputs("b", e.lngLat.lat, e.lngLat.lng);
        byId("gps-b-status").textContent = "Anchor B pinned on map.";
        setPickMode("none");
        persistDraftNow();
        refreshDraftPreview();
        return;
      }

      if (map.getLayer("obstacle-corridors-fill")) {
        const hit = map.queryRenderedFeatures(e.point, {
          layers: ["obstacle-dots", "obstacle-wires", "obstacle-corridors-fill"]
        });
        const firstId = hit[0]?.properties?.id;
        if (typeof firstId === "string") {
          selectSpan(firstId, false);
          switchSideTab("registry");
          if (isPhoneLayout(activeLayout) && mobilePane === "map") {
            setMobilePane("panel");
          }
        }
      }
    });

    if (typeof ResizeObserver !== "undefined") {
      mapResizeObserver?.disconnect();
      mapResizeObserver = new ResizeObserver(() => scheduleMapResize());
      mapResizeObserver.observe(byId("map"));
    }
  } catch (err) {
    byId("map-skeleton").classList.add("hidden");
    fallback.classList.remove("hidden");
    fallback.textContent =
      err instanceof GPUInitializationError
        ? "WebGL2 is unavailable on this browser/device. MapLibre GL v6 requires WebGL2; you can still enter coordinates, stamp photos, manage records, and export EFB files from the sidebar."
        : `Map failed to initialize: ${err instanceof Error ? err.message : "unknown error"}`;
  }
}

function setBasemap(next: BasemapKey): void {
  if (currentBasemap === next || !map) return;
  currentBasemap = next;
  tileCircuitBreaker.reset();
  byId("map-circuit-banner").classList.add("hidden");
  byId("map-skeleton").classList.remove("hidden");
  byId("btn-base-sat").classList.toggle("active", next === "sat");
  byId("btn-base-osm").classList.toggle("active", next === "osm");
  mapReady = false;
  map.once("style.load", () => {
    mapReady = true;
    byId("map-skeleton").classList.add("hidden");
    if (map) attachObstacleLayers(map);
  });
  map.setStyle(BASEMAP_STYLES[next]);
}

function wireEvents(): void {
  document.querySelectorAll<HTMLButtonElement>(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchMainTab(btn.dataset.mainTab === "audit-sandbox" ? "audit-sandbox" : "map-intake");
    });
  });

  document.querySelectorAll<HTMLButtonElement>(".sub-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.sideTab;
      if (target === "report" || target === "registry" || target === "exports") {
        switchSideTab(target);
      }
    });
  });

  byId("btn-base-sat").addEventListener("click", () => setBasemap("sat"));
  byId("btn-base-osm").addEventListener("click", () => setBasemap("osm"));

  document.querySelectorAll<HTMLButtonElement>("[data-fly]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = btn.dataset.fly;
      if (t) flyToTarget(t);
    });
  });

  byId("btn-gps-a").addEventListener("click", () => void handleLiveGpsAnchor("a"));
  byId("btn-gps-b").addEventListener("click", () => void handleLiveGpsAnchor("b"));
  byId("btn-pick-a").addEventListener("click", () => setPickMode(pickMode === "a" ? "none" : "a"));
  byId("btn-pick-b").addEventListener("click", () => setPickMode(pickMode === "b" ? "none" : "b"));
  byId("btn-clear-draft").addEventListener("click", () => clearDraftForm());

  ["a-lat", "a-lon"].forEach((id) => {
    byId<HTMLInputElement>(id).addEventListener("input", () => {
      anchorACapturedViaGps = false;
      persistDraftNow();
      refreshDraftPreview();
    });
  });
  ["b-lat", "b-lon"].forEach((id) => {
    byId<HTMLInputElement>(id).addEventListener("input", () => {
      anchorBCapturedViaGps = false;
      persistDraftNow();
      refreshDraftPreview();
    });
  });
  ["a-elev", "b-elev"].forEach((id) => {
    byId<HTMLInputElement>(id).addEventListener("input", () => {
      persistDraftNow();
      refreshDraftPreview();
    });
  });
  ["in-buf-h", "in-buf-v"].forEach((id) => {
    byId<HTMLInputElement>(id).addEventListener("input", () => {
      persistDraftNow();
      refreshDraftPreview();
    });
  });
  ["in-name", "in-district"].forEach((id) => {
    byId<HTMLInputElement>(id).addEventListener("input", () => persistDraftNow());
  });
  byId<HTMLSelectElement>("in-category").addEventListener("change", () => persistDraftNow());

  // Keep Report Cable and Registry & 2-Key role selectors synced bidirectionally
  byId<HTMLSelectElement>("actor-tier").addEventListener("change", () => {
    syncActorInputs("report", true);
  });
  byId<HTMLInputElement>("actor-id").addEventListener("input", () => {
    syncActorInputs("report", false);
  });
  byId<HTMLSelectElement>("insp-actor-tier").addEventListener("change", () => {
    syncActorInputs("inspector", true);
  });
  byId<HTMLInputElement>("insp-actor-id").addEventListener("input", () => {
    syncActorInputs("inspector", false);
  });

  byId<HTMLInputElement>("photo-input").addEventListener("change", (ev) => {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) void handlePhotoSelected(file);
  });

  byId("btn-submit-span").addEventListener("click", () => void handleSubmitSpan());
  byId<HTMLSelectElement>("filter-status").addEventListener("change", () => renderSpanList());
  const debouncedRegistrySearch = debounce((q: string) => {
    registrySearchQuery = q;
    renderSpanList();
  }, 150);
  byId<HTMLInputElement>("filter-search").addEventListener("input", (ev) => {
    debouncedRegistrySearch((ev.target as HTMLInputElement).value);
  });

  byId("btn-insp-simulate").addEventListener("click", () => {
    const span = spans.find((s) => s.id === selectedSpanId);
    if (!span) return;
    loadSpanIntoSandbox(span);
    switchMainTab("audit-sandbox");
    showToast(`Loaded ${span.id} into Engineering Audit Sandbox.`, "ok");
  });

  byId("btn-circuit-switch").addEventListener("click", () => {
    setBasemap(currentBasemap === "sat" ? "osm" : "sat");
  });
  byId("btn-circuit-retry").addEventListener("click", () => {
    tileCircuitBreaker.reset();
    byId("map-circuit-banner").classList.add("hidden");
    if (map) {
      byId("map-skeleton").classList.remove("hidden");
      map.once("style.load", () => {
        mapReady = true;
        byId("map-skeleton").classList.add("hidden");
        if (map) attachObstacleLayers(map);
      });
      map.setStyle(BASEMAP_STYLES[currentBasemap]);
    }
  });

  byId<HTMLInputElement>("exp-include-synthetic").addEventListener("change", () => {
    refreshMapSources();
    updateExportSummary();
  });
  byId<HTMLInputElement>("exp-include-provisional").addEventListener("change", () => {
    refreshMapSources();
    updateExportSummary();
  });

  byId("btn-exp-ffzip").addEventListener("click", () => exportForeFlightPackZip());
  byId("btn-exp-geojson").addEventListener("click", () => {
    const data = JSON.stringify(exportGeoJson(spans, getExportOptions()), null, 2) + "\n";
    triggerDownload("nepal-cable-obstacles.geojson", data, "application/geo+json");
  });
  byId("btn-exp-kml").addEventListener("click", () => {
    const opts = getExportOptions();
    if (filterExportableSpans(spans, opts).length === 0) {
      showToast("No eligible spans to export with current filters.", "err");
      return;
    }
    triggerDownload(
      "nepal-cable-obstacles.kml",
      exportForeFlightKml(spans, opts),
      "application/vnd.google-earth.kml+xml"
    );
  });
  byId("btn-exp-csv").addEventListener("click", () => {
    const csv = exportForeFlightWaypointsCsv(spans, getExportOptions());
    if (!csv) {
      showToast("No eligible spans to export with current filters.", "err");
      return;
    }
    triggerDownload("user_waypoints.csv", csv, "text/csv;charset=utf-8");
  });
  byId("btn-exp-gpx").addEventListener("click", () => {
    const opts = getExportOptions();
    if (filterExportableSpans(spans, opts).length === 0) {
      showToast("No eligible spans to export with current filters.", "err");
      return;
    }
    triggerDownload(
      "skydemon-cable-obstacles.gpx",
      exportSkyDemonGpx(spans, opts),
      "application/gpx+xml"
    );
  });
  byId("btn-exp-json").addEventListener("click", () => {
    triggerDownload(
      "nepal-cable-obstacles-registry.json",
      JSON.stringify(spans, null, 2) + "\n",
      "application/json"
    );
  });

  byId<HTMLInputElement>("import-json-input").addEventListener("change", (ev) => {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) void handleImportJson(file);
    input.value = "";
  });

  byId("btn-reset-demo").addEventListener("click", () => {
    void (async () => {
      await clearLocalDatabase();
      spans = structuredClone(SAMPLE_SPANS);
      selectedSpanId = spans[0]?.id ?? null;
      await updateQueueBadge();
      refreshMapSources();
      renderSpanList();
      void renderInspector();
      updateExportSummary();
      showToast("Reset local browser database to the 3 synthetic fixtures.", "ok");
    })();
  });

  document.querySelectorAll<HTMLButtonElement>(".layout-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.viewMode;
      if (m === "auto" || m === "phone" || m === "tablet" || m === "laptop") {
        setViewPref(m);
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>(".mobile-pane-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = btn.dataset.mobilePane;
      if (p === "map" || p === "split" || p === "panel") {
        paneBeforePick = null;
        setMobilePane(p);
      }
    });
  });

  byId("btn-cancel-pick").addEventListener("click", () => setPickMode("none"));

  window.addEventListener("resize", () => syncLayoutMode());
  window.addEventListener("orientationchange", () => window.setTimeout(syncLayoutMode, 120));
  window.addEventListener("online", updateNetworkBadge);
  window.addEventListener("offline", updateNetworkBadge);
}

async function bootstrap(): Promise<void> {
  syncLayoutMode();
  updateNetworkBadge();
  initSmoothScroll();
  const snapshot = await loadInitialStoreSnapshot();
  const hasIdb = snapshot.available;
  const saved = snapshot.spans;
  if (saved.length > 0) {
    const byIdMap = new Map<string, CableSpan>();
    for (const s of SAMPLE_SPANS) byIdMap.set(s.id, structuredClone(s));
    for (const s of saved) byIdMap.set(s.id, s);
    spans = Array.from(byIdMap.values());
  } else {
    spans = structuredClone(SAMPLE_SPANS);
  }
  selectedSpanId = spans[0]?.id ?? null;
  byId("queue-badge").textContent = `${snapshot.photoCount} photo${snapshot.photoCount === 1 ? "" : "s"}`;

  wireEvents();
  renderSpanList();
  void renderInspector();
  updateExportSummary();
  const restoredDraft = restoreSavedDraftIfPresent();
  syncActorInputs("report", false);
  initAuditSandbox(triggerDownload);
  updateSandboxRegisteredSpans(spans);
  syncLayoutMode();
  initMap();
  if (window.location.hash.startsWith("#sandbox")) {
    switchMainTab("audit-sandbox");
    const camMatch = /^#sandbox-(dual|quad|side|top|front|scenic)$/.exec(window.location.hash);
    if (camMatch?.[1]) {
      const btn = document.querySelector<HTMLButtonElement>(`[data-cam-mode="${camMatch[1]}"]`);
      btn?.click();
    }
  }
  animateShellEntrance();
  if (restoredDraft) {
    refreshDraftPreview();
    showToast("Restored in-progress cable draft from local browser storage.", "ok");
  }

  if (!hasIdb) {
    showToast("Browser storage unavailable; changes stay in memory for this tab only.", "info");
  }
}

void bootstrap();
