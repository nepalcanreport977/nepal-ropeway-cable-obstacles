import { describe, expect, it } from "vitest";
import {
  confirmRemoval,
  confirmSpanStillActive,
  createSpan,
  LifecycleError,
  rejectProvisionalSpan,
  requestRemoval,
  verifyProvisionalSpan
} from "../src/lifecycle.js";
import type { Actor, CreateSpanInput } from "../src/types.js";

const pilotA: Actor = { id: "pilot-a", tier: "tier1_aviation" };
const pilotB: Actor = { id: "pilot-b", tier: "tier1_aviation" };
const hydroEng: Actor = { id: "hydro-1", tier: "tier2_project" };
const citizen: Actor = { id: "citizen-1", tier: "tier3_public" };

const baseInput: CreateSpanInput = {
  id: "NRCO-TST-001",
  synthetic: true,
  name: "Test Gorge Ropeway",
  district: "Dolakha",
  category: "material_ropeway",
  anchor_a: { lat: 27.9, lon: 86.2, elev_m: 2000, elev_source: "gps" },
  anchor_b: { lat: 27.904, lon: 86.205, elev_m: 2100, elev_source: "dem" },
  capture_method: "one_bank_gps_sat_tap"
};

describe("lifecycle state machine", () => {
  it("auto-activates spans submitted by tier1 or tier2 actors", () => {
    const s1 = createSpan(baseInput, pilotA, "2026-12-29T00:00:00Z");
    const s2 = createSpan(baseInput, hydroEng, "2026-12-29T00:00:00Z");
    expect(s1.status).toBe("active");
    expect(s2.status).toBe("active");
  });

  it("blocks public submissions lacking live photo evidence", () => {
    expect(() => createSpan(baseInput, citizen)).toThrow(LifecycleError);
  });

  it("marks photo-backed public submissions as provisional until verified", () => {
    const prov = createSpan(
      {
        ...baseInput,
        evidence: { type: "live_photo", captured_at: "2026-12-29T00:00:00Z" }
      },
      citizen,
      "2026-12-29T00:01:00Z"
    );
    expect(prov.status).toBe("provisional");
    expect(() => verifyProvisionalSpan(prov, citizen)).toThrow(LifecycleError);

    const active = verifyProvisionalSpan(prov, pilotA, "2026-12-29T00:10:00Z");
    expect(active.status).toBe("active");
  });

  it("enforces two-key removal lock and blocks public removal attempts", () => {
    const active = createSpan(baseInput, pilotA, "2026-12-29T00:00:00Z");

    expect(() => requestRemoval(active, citizen)).toThrow(LifecycleError);

    const pending = requestRemoval(active, pilotA, {}, "2026-12-29T02:00:00Z");
    expect(pending.status).toBe("pending_removal");
    expect(pending.removal_flag?.actor_id).toBe("pilot-a");

    expect(() => confirmRemoval(pending, pilotA)).toThrow(LifecycleError);
    expect(() => confirmRemoval(pending, citizen)).toThrow(LifecycleError);

    const archived = confirmRemoval(pending, pilotB, undefined, "2026-12-29T05:00:00Z");
    expect(archived.status).toBe("archived");
  });

  it("reinstates a pending_removal span if a verified actor confirms it is still standing", () => {
    const active = createSpan(baseInput, pilotA, "2026-12-29T00:00:00Z");
    const pending = requestRemoval(active, pilotA, {}, "2026-12-29T02:00:00Z");
    const reinstated = confirmSpanStillActive(pending, hydroEng, "2026-12-29T03:00:00Z");

    expect(reinstated.status).toBe("active");
    expect(reinstated.removal_flag).toBeUndefined();
    expect(reinstated.history.at(-1)?.action).toBe("reinstated");
  });

  it("allows tier1 moderators to reject false provisional reports directly", () => {
    const prov = createSpan(
      {
        ...baseInput,
        evidence: { type: "live_photo", captured_at: "2026-12-29T00:00:00Z" }
      },
      citizen
    );
    expect(() => rejectProvisionalSpan(prov, hydroEng)).toThrow(LifecycleError);
    const rejected = rejectProvisionalSpan(prov, pilotA);
    expect(rejected.status).toBe("archived");
  });

  it("blocks same-actor two-key bypass via whitespace, zero-width chars, or case changes", () => {
    const active = createSpan(baseInput, pilotA, "2026-12-29T00:00:00Z");
    const pending = requestRemoval(active, pilotA, {}, "2026-12-29T02:00:00Z");

    expect(() => confirmRemoval(pending, { id: "pilot-a ", tier: "tier1_aviation" })).toThrow(
      LifecycleError
    );
    expect(() => confirmRemoval(pending, { id: "pilot-a\u200B", tier: "tier1_aviation" })).toThrow(
      LifecycleError
    );
    expect(() => confirmRemoval(pending, { id: "PILOT-A", tier: "tier1_aviation" })).toThrow(
      LifecycleError
    );
  });
});
