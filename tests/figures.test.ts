import { describe, expect, it } from "vitest";
import {
  renderAllFigures,
  renderFogVsEfbSvg,
  renderGorgeCrossSectionSvg,
  renderMarkerCableMechanicsSvg,
  renderWspsComparisonSvg
} from "../src/figures.js";

describe("engineering SVG figures (src/figures.ts)", () => {
  it("generates all four deterministic, accessible, script-free SVG files", () => {
    const figsA = renderAllFigures();
    const figsB = renderAllFigures();

    expect(figsA).toHaveLength(4);
    expect(figsA).toEqual(figsB);

    for (const { filename, svg } of figsA) {
      expect(filename).toMatch(/^fig[1-4]-[a-z0-9-]+\.svg$/);
      expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
      expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(svg).toContain('role="img"');
      expect(svg).toContain("<title ");
      expect(svg).toContain("<desc ");
      expect(svg).toContain('font-family="Helvetica, Arial, DejaVu Sans, sans-serif"');
      expect(svg.trim().endsWith("</svg>")).toBe(true);

      // Security & coordinate sanity
      expect(svg).not.toMatch(/<script\b/i);
      expect(svg).not.toMatch(/on[a-z]+\s*=/i);
      expect(svg).not.toMatch(/(?:href|src)\s*=\s*["']https?:/i);
      expect(svg).not.toMatch(/url\(\s*["']?https?:/i);
      expect(svg).not.toContain("NaN");
      expect(svg).not.toContain("Infinity");
    }
  });

  it("embeds exact audited values from src/physics.ts inside figures 1-4", () => {
    const f1 = renderFogVsEfbSvg();
    expect(f1).toContain("1.94 s");
    expect(f1).toContain("15.55 s");
    expect(f1).toContain("32.4 s");

    const f2 = renderMarkerCableMechanicsSvg();
    expect(f2).toContain("0.9864 kg/m");
    expect(f2).toContain("80.7");
    expect(f2).toContain("35.8");
    expect(f2).toContain("1,695 N");
    expect(f2).toContain("628 N");

    const f3 = renderWspsComparisonSvg();
    expect(f3).toContain("48.0 kN");
    expect(f3).toContain("178.7 kN");
    expect(f3).toContain("279.2 kN");
    expect(f3).toContain("402.0 kN");
    expect(f3).toContain("8.38× WSPS");

    const f4 = renderGorgeCrossSectionSvg();
    expect(f4).toContain("+150 m");
    expect(f4).toContain("±300 m");
  });
});
