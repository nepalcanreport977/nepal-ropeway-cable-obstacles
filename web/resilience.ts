import { exportGeoJson, type ExportOptions } from "../src/exporters/geojson.js";
import { computeSpanSlopeMetrics, inferRopeDiameterForCategory } from "../src/geo.js";
import type { CableSpan } from "../src/types.js";

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface CircuitBreakerOptions {
  /** Number of consecutive failures before tripping OPEN (default 3) */
  failureThreshold?: number;
  /** Cooldown window before probing HALF_OPEN (ms, default 15000) */
  cooldownMs?: number;
  /** Optional clock provider for deterministic testing */
  nowFn?: () => number;
}

/**
 * Lightweight client-side Circuit Breaker (CLOSED -> OPEN -> HALF_OPEN) for
 * external map tiles and future open DEM/elevation fetches.
 */
export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly nowFn: () => number;
  private state: CircuitState = "CLOSED";
  private consecutiveFailures = 0;
  private openedAtMs = 0;

  constructor(opts: CircuitBreakerOptions = {}) {
    this.failureThreshold = Math.max(1, opts.failureThreshold ?? 3);
    this.cooldownMs = Math.max(100, opts.cooldownMs ?? 15_000);
    this.nowFn = opts.nowFn ?? (() => Date.now());
  }

  public getState(): CircuitState {
    if (this.state === "OPEN" && this.nowFn() - this.openedAtMs >= this.cooldownMs) {
      this.state = "HALF_OPEN";
    }
    return this.state;
  }

  public getFailureCount(): number {
    return this.consecutiveFailures;
  }

  public getRemainingCooldownMs(): number {
    if (this.getState() !== "OPEN") return 0;
    return Math.max(0, this.cooldownMs - (this.nowFn() - this.openedAtMs));
  }

  public canRequest(): boolean {
    return this.getState() !== "OPEN";
  }

  public recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.state = "CLOSED";
  }

  public recordFailure(): CircuitState {
    this.consecutiveFailures += 1;
    if (this.state === "HALF_OPEN" || this.consecutiveFailures >= this.failureThreshold) {
      this.state = "OPEN";
      this.openedAtMs = this.nowFn();
    }
    return this.state;
  }

  public reset(): void {
    this.consecutiveFailures = 0;
    this.openedAtMs = 0;
    this.state = "CLOSED";
  }

  public async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.canRequest()) {
      throw new Error(
        `Circuit breaker OPEN (${Math.ceil(this.getRemainingCooldownMs() / 1000)}s cooldown remaining)`
      );
    }
    try {
      const result = await fn();
      this.recordSuccess();
      return result;
    } catch (err) {
      this.recordFailure();
      throw err;
    }
  }
}

export interface DebouncedFn<TArgs extends unknown[]> {
  (...args: TArgs): void;
  cancel: () => void;
  flush: () => void;
}

export function debounce<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void,
  delayMs: number
): DebouncedFn<TArgs> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingArgs: TArgs | null = null;

  const debounced = ((...args: TArgs) => {
    pendingArgs = args;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const toRun = pendingArgs;
      pendingArgs = null;
      if (toRun) fn(...toRun);
    }, Math.max(0, delayMs));
  }) as DebouncedFn<TArgs>;

  debounced.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pendingArgs = null;
  };

  debounced.flush = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const toRun = pendingArgs;
    pendingArgs = null;
    if (toRun) fn(...toRun);
  };

  return debounced;
}

export function filterSpans(
  spans: readonly CableSpan[],
  statusFilter: string,
  searchQuery: string
): CableSpan[] {
  const q = searchQuery.trim().toLowerCase();
  return spans.filter((s) => {
    if (statusFilter !== "all" && s.status !== statusFilter) return false;
    if (!q) return true;
    return (
      s.id.toLowerCase().includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.district.toLowerCase().includes(q) ||
      s.category.toLowerCase().replace("_", " ").includes(q)
    );
  });
}

export class MemoizedSpanGeoJson {
  private lastKey = "";
  private cached: ReturnType<typeof exportGeoJson> | null = null;
  private hits = 0;
  private misses = 0;

  public get(
    spans: readonly CableSpan[],
    options: ExportOptions
  ): ReturnType<typeof exportGeoJson> {
    const key =
      `${options.includeSynthetic ? 1 : 0}:${options.includeProvisional ? 1 : 0}|` +
      spans
        .map(
          (s) =>
            `${s.id}@${s.status}@${s.last_confirmed_at}@${s.buffer_horizontal_m}@${s.buffer_vertical_m}@${s.anchor_a.lat},${s.anchor_a.lon},${s.anchor_a.elev_m ?? ""}@${s.anchor_b.lat},${s.anchor_b.lon},${s.anchor_b.elev_m ?? ""}`
        )
        .join(";");

    if (this.cached && key === this.lastKey) {
      this.hits += 1;
      return this.cached;
    }

    this.misses += 1;
    this.lastKey = key;
    this.cached = exportGeoJson(spans as CableSpan[], options);
    return this.cached;
  }

  public getStats(): { hits: number; misses: number } {
    return { hits: this.hits, misses: this.misses };
  }

  public clear(): void {
    this.lastKey = "";
    this.cached = null;
  }
}

export interface SpanSandboxMapping {
  spanId: string;
  spanName: string;
  district: string;
  spanM: number;
  altitudeM: number;
  elevationDiffM: number;
  slopeDeg: number;
  chordLengthM: number;
  horizontalBufferM: number;
  verticalBufferM: number;
  ropeDiameterMm: number;
  wasClamped: boolean;
}

export function spanToSandboxConfig(span: CableSpan): SpanSandboxMapping {
  const slope = computeSpanSlopeMetrics(span.anchor_a, span.anchor_b);
  const rawLen = Math.round(slope.horizontalLengthM);
  const rawAlt = Math.round(slope.midElevationM ?? 2200);
  const rawDeltaH = Math.round(slope.deltaElevM ?? 0);

  const spanM = Math.max(100, Math.min(1000, Math.round(rawLen / 25) * 25));
  const altitudeM = Math.max(200, Math.min(4500, Math.round(rawAlt / 100) * 100));
  const elevationDiffM = Math.max(-250, Math.min(250, Math.round(rawDeltaH / 10) * 10));
  const horizontalBufferM = Math.max(100, Math.min(600, Math.round(span.buffer_horizontal_m / 25) * 25));
  const verticalBufferM = Math.max(50, Math.min(300, Math.round(span.buffer_vertical_m / 10) * 10));
  const ropeDiameterMm = inferRopeDiameterForCategory(span.category);

  const wasClamped =
    rawLen < 100 ||
    rawLen > 1000 ||
    rawAlt < 200 ||
    rawAlt > 4500 ||
    Math.abs(rawDeltaH) > 250;

  return {
    spanId: span.id,
    spanName: span.name,
    district: span.district,
    spanM,
    altitudeM,
    elevationDiffM,
    slopeDeg: slope.slopeDeg,
    chordLengthM: slope.chordLengthM,
    horizontalBufferM,
    verticalBufferM,
    ropeDiameterMm,
    wasClamped
  };
}
