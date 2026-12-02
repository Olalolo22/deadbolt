import { prefersReducedMotion } from "./motion";

/**
 * The full-screen lightning flash. Reserved for throwing the switch, shard C release and the reveal.
 * Does nothing under prefers-reduced-motion (the Flash layer is also display:none there).
 */
export function lightning(): void {
  if (typeof document === "undefined" || prefersReducedMotion()) return;
  const el = document.getElementById("flash");
  if (!el) return;
  el.removeAttribute("data-go");
  void el.offsetWidth; // restart the animation
  el.setAttribute("data-go", "true");
}
