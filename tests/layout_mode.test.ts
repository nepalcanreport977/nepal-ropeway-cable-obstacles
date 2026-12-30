import { describe, expect, it } from "vitest";
import {
  isPhoneLayout,
  layoutDisplayLabel,
  resolveActiveLayout
} from "../web/layout-mode.js";

describe("3-tier responsive layout resolver (Phone, Tablet / iPad, Laptop)", () => {
  it("auto-detects phone, tablet portrait, tablet landscape, and laptop accurately", () => {
    expect(resolveActiveLayout("auto", 390, 844)).toBe("phone");
    expect(resolveActiveLayout("auto", 639, 900)).toBe("phone");
    expect(resolveActiveLayout("auto", 640, 960)).toBe("tablet-portrait");
    expect(resolveActiveLayout("auto", 768, 1024)).toBe("tablet-portrait");
    expect(resolveActiveLayout("auto", 899, 1180)).toBe("tablet-portrait");
    expect(resolveActiveLayout("auto", 900, 768)).toBe("tablet-landscape");
    expect(resolveActiveLayout("auto", 1024, 768)).toBe("tablet-landscape");
    expect(resolveActiveLayout("auto", 1099, 820)).toBe("tablet-landscape");
    expect(resolveActiveLayout("auto", 1100, 768)).toBe("laptop");
    expect(resolveActiveLayout("auto", 1440, 900)).toBe("laptop");
  });

  it("honors explicit preview overrides for testing all three modes on one device", () => {
    expect(resolveActiveLayout("phone", 1440, 900)).toBe("phone");
    expect(resolveActiveLayout("tablet", 1440, 900)).toBe("tablet-portrait");
    expect(resolveActiveLayout("tablet", 1024, 768)).toBe("tablet-landscape");
    expect(resolveActiveLayout("laptop", 390, 844)).toBe("laptop");

    expect(isPhoneLayout("phone")).toBe(true);
    expect(isPhoneLayout("tablet-portrait")).toBe(false);
    expect(layoutDisplayLabel("tablet-portrait")).toBe("Tablet portrait view");
  });
});
