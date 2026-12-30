import gsap from "gsap";
import Lenis from "lenis";

let lenisInstance: Lenis | null = null;
let rafHandle: number | null = null;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Returns true only if `node` sits inside an internal container that is actually
 * vertically scrollable right now (e.g. desktop/tablet sidebar or sandbox control rail).
 * Horizontal-only scrollers (tables) and unclipped mobile stacks fall through to page scroll.
 */
function hasScrollableYContainer(node: HTMLElement | null): boolean {
  let el: HTMLElement | null = node;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      el.scrollHeight > el.clientHeight + 1
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * Initializes smooth inertia scrolling for document-level flows (Flight Audit Sandbox)
 * while isolating MapLibre canvases and genuinely scrollable inner panels.
 */
export function initSmoothScroll(): void {
  if (typeof window === "undefined" || prefersReducedMotion()) return;
  if (lenisInstance) return;

  lenisInstance = new Lenis({
    duration: 1.0,
    easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    wheelMultiplier: 0.95,
    touchMultiplier: 1.15,
    prevent: (node: HTMLElement) => {
      if (node.closest("[data-lenis-prevent]")) return true;
      if (node.closest(".map-canvas")) return true;
      if (hasScrollableYContainer(node)) return true;
      return false;
    }
  });

  const tick = (time: number): void => {
    lenisInstance?.raf(time);
    rafHandle = window.requestAnimationFrame(tick);
  };
  rafHandle = window.requestAnimationFrame(tick);
}

/**
 * Initial shell stays 100% visible on first paint (zero opacity flash or stalled fades).
 */
export function animateShellEntrance(): void {
  // Intentionally keeps initial chrome at full contrast immediately on paint.
}

/**
 * Subtle vertical settle when the user switches sidebar panels.
 */
export function animatePanelReveal(panel: HTMLElement | null): void {
  if (!panel || prefersReducedMotion()) return;
  gsap.killTweensOf(panel);
  gsap.fromTo(
    panel,
    { y: 6, opacity: 0.92 },
    {
      y: 0,
      opacity: 1,
      duration: 0.22,
      ease: "power2.out",
      clearProps: "transform,opacity"
    }
  );
}

/**
 * Subtle vertical settle when entering the Flight Audit Sandbox.
 */
export function animateSandboxEnter(): void {
  if (typeof window === "undefined" || prefersReducedMotion()) return;
  const stage = document.querySelector<HTMLElement>("#panel-audit-sandbox .stage-card");
  if (!stage) return;
  gsap.killTweensOf(stage);
  gsap.fromTo(
    stage,
    { y: 6, opacity: 0.94 },
    {
      y: 0,
      opacity: 1,
      duration: 0.24,
      ease: "power2.out",
      clearProps: "transform,opacity"
    }
  );
}

export function destroySmoothScroll(): void {
  if (rafHandle !== null) {
    window.cancelAnimationFrame(rafHandle);
    rafHandle = null;
  }
  lenisInstance?.destroy();
  lenisInstance = null;
}
