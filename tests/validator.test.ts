import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { CableSpan } from "../src/types.js";
import { validateDataset, validateSpan } from "../src/validator.js";

const samplePath = resolve("data/examples/sample-spans.json");
const sampleSpans = JSON.parse(readFileSync(samplePath, "utf8")) as CableSpan[];

describe("validator", () => {
  it("accepts the bundled synthetic example dataset", () => {
    const report = validateDataset(sampleSpans, new Date("2026-12-29T12:00:00Z"));
    expect(report.valid).toBe(true);
    expect(report.errors).toHaveLength(0);
  });

  it("rejects coordinates outside Nepal bounds", () => {
    const bad: CableSpan = {
      ...sampleSpans[0]!,
      anchor_a: { lat: 46.5, lon: 8.0, elev_m: 1500 }
    };
    const issues = validateSpan(bad);
    expect(issues.some((i) => i.severity === "error" && i.field === "anchor_a.lat")).toBe(true);
    expect(issues.some((i) => i.severity === "error" && i.field === "anchor_a.lon")).toBe(true);
  });

  it("rejects duplicate bank pins shorter than 20 meters", () => {
    const shortSpan: CableSpan = {
      ...sampleSpans[0]!,
      anchor_b: { ...sampleSpans[0]!.anchor_a }
    };
    const issues = validateSpan(shortSpan);
    expect(issues.some((i) => i.severity === "error" && i.message.includes("below 20 m"))).toBe(
      true
    );
  });

  it("catches two-key violation in archived history", () => {
    const forgedArchive: CableSpan = {
      ...sampleSpans[0]!,
      status: "archived",
      history: [
        ...sampleSpans[0]!.history,
        {
          at: "2026-12-29T01:00:00Z",
          actor_id: "same-pilot",
          actor_tier: "tier1_aviation",
          action: "flagged_removed"
        },
        {
          at: "2026-12-29T02:00:00Z",
          actor_id: "same-pilot",
          actor_tier: "tier1_aviation",
          action: "removal_confirmed"
        }
      ]
    };
    const issues = validateSpan(forgedArchive);
    expect(issues.some((i) => i.message.includes("Two-key violation"))).toBe(true);
  });

  it("rejects invalid status/category enums and out-of-range buffers", () => {
    const invalidEnums = {
      ...sampleSpans[0]!,
      status: "bogus" as unknown as CableSpan["status"],
      category: "invalid_wire" as unknown as CableSpan["category"],
      capture_method: "guess" as unknown as CableSpan["capture_method"],
      buffer_horizontal_m: 999999,
      buffer_vertical_m: 5000
    };
    const issues = validateSpan(invalidEnums);
    expect(issues.some((i) => i.field === "status" && i.severity === "error")).toBe(true);
    expect(issues.some((i) => i.field === "category" && i.severity === "error")).toBe(true);
    expect(issues.some((i) => i.field === "capture_method" && i.severity === "error")).toBe(true);
    expect(issues.some((i) => i.field === "buffer_horizontal_m" && i.severity === "error")).toBe(true);
    expect(issues.some((i) => i.field === "buffer_vertical_m" && i.severity === "error")).toBe(true);
  });

  it("catches two-key violation in latest removal cycle after an earlier reinstatement", () => {
    const multiCycleForge: CableSpan = {
      ...sampleSpans[0]!,
      status: "archived",
      history: [
        ...sampleSpans[0]!.history,
        {
          at: "2026-12-29T01:00:00Z",
          actor_id: "pilot-old",
          actor_tier: "tier1_aviation",
          action: "flagged_removed"
        },
        {
          at: "2026-12-29T02:00:00Z",
          actor_id: "pilot-other",
          actor_tier: "tier1_aviation",
          action: "reinstated"
        },
        {
          at: "2026-12-29T03:00:00Z",
          actor_id: "pilot-sneaky",
          actor_tier: "tier1_aviation",
          action: "flagged_removed"
        },
        {
          at: "2026-12-29T04:00:00Z",
          actor_id: "PILOT-SNEAKY ",
          actor_tier: "tier1_aviation",
          action: "removal_confirmed"
        }
      ]
    };
    const issues = validateSpan(multiCycleForge);
    expect(issues.some((i) => i.message.includes("Two-key violation"))).toBe(true);
  });
});
