// The ECG monitor's rules, kept apart from the canvas so they can be tested.
// ALIVE = steady volt PQRST at 68 bpm; GRACE = erratic stitch red at 138 bpm;
// FLATLINE and RELEASED are flat (bone and ether). IDLE is the landing page's decorative heartbeat.
export type EcgMode = "ALIVE" | "FLATLINE" | "GRACE" | "RELEASED" | "IDLE";

export const ECG_COLORS: Record<EcgMode, string> = {
  ALIVE: "#9dff3a",
  FLATLINE: "#ede6d6",
  GRACE: "#e5484d",
  RELEASED: "#a99bff",
  IDLE: "#9dff3a",
};

export const ecgBpm = (mode: EcgMode): number => (mode === "GRACE" ? 138 : 68);
export const ecgIsFlat = (mode: EcgMode): boolean => mode === "FLATLINE" || mode === "RELEASED";

/** One PQRST complex over phase 0..1. */
export function ecgWave(p: number): number {
  const g = (c: number, wd: number, a: number) => a * Math.exp(-((p - c) ** 2) / (2 * wd * wd));
  return g(0.12, 0.025, 0.12) - g(0.21, 0.008, 0.12) + g(0.235, 0.01, 1) - g(0.262, 0.01, 0.28) + g(0.42, 0.045, 0.22);
}

/** The next sample for a mode. `rand` is injectable for tests. */
export function ecgSample(mode: EcgMode, phase: number, rand: () => number = Math.random): number {
  if (ecgIsFlat(mode)) return (rand() - 0.5) * 0.015;
  if (mode === "GRACE") return ecgWave(phase) * (0.55 + rand() * 0.6) + (rand() - 0.5) * 0.06;
  return ecgWave(phase);
}
