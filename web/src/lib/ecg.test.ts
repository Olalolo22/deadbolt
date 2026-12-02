import { describe, expect, it } from "vitest";
import { ECG_COLORS, ecgBpm, ecgIsFlat, ecgSample, ecgWave } from "./ecg";

describe("ecg", () => {
  it("matches the design system: 68 bpm alive, 138 bpm grace", () => {
    expect(ecgBpm("ALIVE")).toBe(68);
    expect(ecgBpm("GRACE")).toBe(138);
  });
  it("uses one colour per meaning", () => {
    expect(ECG_COLORS.ALIVE).toBe("#9dff3a");
    expect(ECG_COLORS.GRACE).toBe("#e5484d");
    expect(ECG_COLORS.RELEASED).toBe("#a99bff");
    expect(ECG_COLORS.FLATLINE).toBe("#ede6d6");
  });
  it("flatline and released are flat", () => {
    for (const m of ["FLATLINE", "RELEASED"] as const) {
      expect(ecgIsFlat(m)).toBe(true);
      for (const r of [0, 0.5, 1]) expect(Math.abs(ecgSample(m, 0.235, () => r))).toBeLessThanOrEqual(0.0075);
    }
  });
  it("alive peaks at the R wave and is steady", () => {
    expect(ecgWave(0.235)).toBeGreaterThan(0.9);
    expect(ecgSample("ALIVE", 0.235, () => 0)).toBe(ecgWave(0.235));
  });
  it("grace is erratic: same phase, different heights", () => {
    expect(ecgSample("GRACE", 0.235, () => 0)).not.toBe(ecgSample("GRACE", 0.235, () => 1));
  });
});
