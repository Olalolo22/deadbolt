// Cross-checks the TypeScript state machine against the Python engine's output
// (tests/vectors/lifecycle.json, written by scripts/export_vectors.py).
// If this fails, change the TypeScript or the test. Never edit the engine to suit it.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DAY, GRACE_DAYS, MISSES_TO_GRACE, canCheckIn, missedCount, stateOf } from "./lifecycle";

interface Vector {
  id: number;
  name: string;
  group: string;
  interval_days: number;
  last_checkin_ms: number;
  now_ms: number;
  expected_state: string;
  missed_count: number;
  checkin_rejected: boolean;
}

const file = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../tests/vectors/lifecycle.json", import.meta.url)), "utf8"),
) as {
  state_names: Record<string, string>;
  grace_days: number;
  max_missed: number;
  vectors: Vector[];
};

describe("Python lifecycle vectors", () => {
  it("uses the same constants as the engine", () => {
    expect(file.grace_days).toBe(GRACE_DAYS);
    expect(file.max_missed).toBe(MISSES_TO_GRACE);
  });

  it("has the 90 vectors the exporter promises", () => {
    expect(file.vectors).toHaveLength(90);
  });

  it.each(file.vectors.map((v) => [`#${v.id} ${v.name}`, v] as const))("%s", (_name, v) => {
    const input = { lastPulse: v.last_checkin_ms, intervalMs: v.interval_days * DAY };
    const state = stateOf(input, v.now_ms);
    expect(state).toBe(v.expected_state);
    expect(missedCount(input, v.now_ms)).toBe(v.missed_count);
    // a check-in the engine rejected was attempted on a released vault, and we refuse it too
    if (v.checkin_rejected) expect(canCheckIn(state)).toBe(false);
    // the engine never rejects a check-in made before release
    if (state !== "RELEASED") expect(v.checkin_rejected).toBe(false);
  });
});
