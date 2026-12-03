import { describe, expect, it } from "vitest";
import { DAY, graceAt, releaseAt } from "./lifecycle";
import { BADGE_TEXT, fmtDur, hudOf, pulseHint, trackOf } from "./vitals";

const T0 = 1_767_225_600_000;
const v = { lastPulse: T0, intervalMs: 30 * DAY };

describe("fmtDur", () => {
  it("days and hours, or hours and minutes, with 'ago' for the past", () => {
    expect(fmtDur(3 * DAY + 5 * 3_600_000)).toBe("3d 5h");
    expect(fmtDur(2 * 3_600_000 + 7 * 60_000)).toBe("2h 7m");
    expect(fmtDur(-DAY)).toBe("1d 0h ago");
  });
});

describe("hudOf", () => {
  it("shows what the state needs", () => {
    expect(hudOf(v, T0 + 10 * DAY, "Email", 0)).toEqual({ dueLabel: "next check-in", dueValue: "in 20d 0h", since: "10d 0h", channel: "Email" });
    expect(hudOf(v, T0 + 31 * DAY, "SMS", 1)).toMatchObject({ dueLabel: "missed in a row", dueValue: "1 of 3" });
    expect(hudOf(v, graceAt(v) + DAY, "SMS", 3)).toMatchObject({ dueLabel: "opens in", dueValue: "13d 0h" });
    expect(hudOf(v, releaseAt(v) + DAY, "SMS", 3)).toMatchObject({ dueLabel: "status", dueValue: "released" });
  });
});

describe("trackOf", () => {
  it("is empty at the last pulse and full at release", () => {
    expect(trackOf(v, T0)).toMatchObject({ fill: 0, cursor: 0, missedWidth: 0, graceWidth: 0 });
    const end = trackOf(v, releaseAt(v));
    expect(end.cursor).toBe(100);
    expect(end.fill).toBe(end.missedLeft);
    expect(end.graceLeft + end.graceWidth).toBeCloseTo(100, 1);
  });
  it("hatches the missed stretch and then the grace stretch", () => {
    const mid = trackOf(v, T0 + 60 * DAY);
    expect(mid.missedWidth).toBeGreaterThan(0);
    expect(mid.graceWidth).toBe(0);
    expect(trackOf(v, graceAt(v) + 5 * DAY).graceWidth).toBeGreaterThan(0);
  });
  it("clamps a clock that is behind or far ahead", () => {
    expect(trackOf(v, T0 - DAY).cursor).toBe(0);
    expect(trackOf(v, T0 + 9999 * DAY).cursor).toBe(100);
  });
});

describe("copy", () => {
  it("has a hint and a badge for every state", () => {
    expect(pulseHint("RELEASED", 3)).toBe("Too late: shard C is public. Your heir can claim now.");
    expect(pulseHint("FLATLINE", 2)).toContain("You've missed 2 of 3 check-ins.");
    expect(BADGE_TEXT).toEqual({ ALIVE: "ALIVE", FLATLINE: "FLATLINE", GRACE: "GRACE", RELEASED: "RESURRECTED" });
  });
});
