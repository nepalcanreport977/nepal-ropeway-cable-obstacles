/**
 * Responsive 3-tier layout resolver for Phone, Tablet / iPad (portrait & landscape),
 * and Laptop / Desktop displays. Defaults to "auto" based on viewport dimensions.
 */

export type DevicePref = "auto" | "phone" | "tablet" | "laptop";
export type ActiveLayout = "phone" | "tablet-portrait" | "tablet-landscape" | "laptop";
export type MobilePane = "split" | "map" | "panel";

export const PHONE_MAX_WIDTH = 639;
export const TABLET_PORTRAIT_MAX_WIDTH = 899;
export const TABLET_MAX_WIDTH = 1099;

export function resolveActiveLayout(
  pref: DevicePref,
  viewportWidth: number,
  viewportHeight = 800
): ActiveLayout {
  if (pref === "phone") return "phone";
  if (pref === "laptop") return "laptop";
  if (pref === "tablet") {
    return viewportWidth >= 900 && viewportWidth > viewportHeight && viewportWidth <= TABLET_MAX_WIDTH
      ? "tablet-landscape"
      : "tablet-portrait";
  }

  if (viewportWidth <= PHONE_MAX_WIDTH) return "phone";
  if (viewportWidth <= TABLET_PORTRAIT_MAX_WIDTH) return "tablet-portrait";
  if (viewportWidth <= TABLET_MAX_WIDTH) return "tablet-landscape";
  return "laptop";
}

export function isPhoneLayout(layout: ActiveLayout): boolean {
  return layout === "phone";
}

export function layoutDisplayLabel(layout: ActiveLayout): string {
  if (layout === "phone") return "Phone view";
  if (layout === "tablet-portrait") return "Tablet portrait view";
  if (layout === "tablet-landscape") return "Tablet landscape view";
  return "Laptop view";
}
