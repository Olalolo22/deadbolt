import { describe, expect, it } from "vitest";
import { DAY, releaseAt, graceAt, stateOf } from "../lifecycle";
import { ChainUnreachableError } from "./ChainClock";
import { SimulatedClock } from "./SimulatedClock";

const T0 = 1_767_225_600_000;

describe("SimulatedClock speeds", () => {
  it.each([[0, 0], [1, 1], [5, 5]] as const)("speed %i moves %i days per real second", (s, days) => {
    const c = new SimulatedClock(T0);
    c.setSpeed(s);
    c.tick(1000);
    expect(c.time - T0).toBe(days * DAY);
  });
  it("defaults to 1 day per second and labels itself", () => {
    const c = new SimulatedClock(T0);
    expect(c.pillLabel()).toBe("Demo · 1 day = 1 s");
    c.setSpeed(5);
    expect(c.pillLabel()).toBe("Demo · 5 days = 1 s");
    c.setSpeed(0);
    expect(c.pillLabel()).toBe("Paused");
  });
  it("toggling the pill switches to real time and back", () => {
    const c = new SimulatedClock(T0);
    expect(c.toggleDemo()).toBe(false);
    expect(c.pillLabel()).toBe("Real time");
    c.tick(1000);
    expect(c.time - T0).toBe(1000);
    expect(c.toggleDemo()).toBe(true);
  });
  it("picking a speed leaves real time", () => {
    const c = new SimulatedClock(T0);
    c.setDemo(false);
    c.setSpeed(5);
    expect(c.isDemo).toBe(true);
  });
});

describe("jumps", () => {
  const v = { lastPulse: T0, intervalMs: 30 * DAY };
  it("land inside GRACE and RELEASED", () => {
    const c = new SimulatedClock(T0);
    c.jumpToGrace(v);
    expect(stateOf(v, c.time)).toBe("GRACE");
    c.jumpToRelease(v);
    expect(stateOf(v, c.time)).toBe("RELEASED");
  });
  it("never move time backwards", () => {
    const c = new SimulatedClock(T0);
    c.jumpToRelease(v);
    const t = c.time;
    c.jumpToGrace(v);
    expect(c.time).toBe(t);
    expect(t).toBeGreaterThan(releaseAt(v));
    expect(graceAt(v)).toBeLessThan(t);
  });
});

describe("ChainClock behaviour", () => {
  it("a lock starts when it is submitted, even if the demo clock ticks while the chain answers", async () => {
    const c = new SimulatedClock(T0, { readLatencyMs: 30 });
    const ticking = setInterval(() => c.tick(10), 5); // 1 day/s keeps running during the pretend latency
    try {
      await c.lockShard("v", "DB1-3-ab", 30 * DAY, 14 * DAY);
    } finally {
      clearInterval(ticking);
    }
    expect(c.time).toBeGreaterThan(T0);
    expect((await c.status("v")).lastPulse).toBe(T0);
    // so a jump computed from the vault's own lastPulse releases on the chain too
    c.jumpToRelease({ lastPulse: T0, intervalMs: 30 * DAY });
    expect(await c.releasedShard("v")).toBe("DB1-3-ab");
  });
  const I = 7 * DAY;
  it("locks C until release, refuses pulses after, resets on a pulse", async () => {
    const c = new SimulatedClock(T0);
    await c.lockShard("v", "DB1-3-ab", I, 14 * DAY);
    expect(await c.releasedShard("v")).toBeNull();
    c.jumpTo(T0 + 5 * DAY);
    expect((await c.recordPulse("v")).lastPulse).toBe(T0 + 5 * DAY);
    c.jumpTo(T0 + 5 * DAY + 3 * I + 14 * DAY);
    expect(await c.status("v")).toEqual({ lastPulse: T0 + 5 * DAY, released: true });
    expect(await c.releasedShard("v")).toBe("DB1-3-ab");
    await expect(c.recordPulse("v")).rejects.toThrow(/released/i);
  });
  it("rejects every call while cut, and time keeps moving", async () => {
    const c = new SimulatedClock(T0);
    await c.lockShard("v", "s", I, 14 * DAY);
    c.setReachable(false);
    for (const p of [c.now(), c.status("v"), c.releasedShard("v"), c.recordPulse("v"), c.lockShard("w", "s", I, 1)]) {
      await expect(p).rejects.toBeInstanceOf(ChainUnreachableError);
    }
    c.tick(1000);
    expect(c.time).toBeGreaterThan(T0);
    c.setReachable(true);
    expect(await c.now()).toBe(c.time);
  });
});
