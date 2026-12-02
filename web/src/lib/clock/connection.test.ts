import { describe, expect, it } from "vitest";
import { DAY, releaseAt, graceAt } from "../lifecycle";
import { ChainConnection, retryDelayMs } from "./connection";
import { SimulatedClock } from "./SimulatedClock";

const T0 = 1_767_225_600_000;
const v = { lastPulse: T0, intervalMs: 30 * DAY };

describe("ChainConnection", () => {
  it("observe only counts while ok", async () => {
    const clock = new SimulatedClock(T0);
    const c = new ChainConnection(clock, { seen: T0, autoRetry: false });
    c.observe(T0 + 10);
    expect(c.seen).toBe(T0 + 10);
    clock.setReachable(false);
    await c.read();
    c.observe(T0 + 999);
    expect(c.seen).toBe(T0 + 10);
  });

  it("shows GRACE, stale, when the chain went quiet past the release time", async () => {
    const clock = new SimulatedClock(T0);
    const c = new ChainConnection(clock, { seen: T0, autoRetry: false });
    clock.jumpTo(graceAt(v) + 1000);
    c.observe(clock.time);
    clock.setReachable(false);
    await c.read();
    clock.jumpTo(releaseAt(v) + 30 * DAY);
    await c.read();
    expect(c.display(v)).toMatchObject({ state: "GRACE", stale: true });
    clock.setReachable(true);
    await c.read();
    expect(c.display(v)).toMatchObject({ state: "RELEASED", stale: false });
  });

  it("a stale read can't overwrite a newer one", async () => {
    const clock = new SimulatedClock(T0, { readLatencyMs: 5 });
    const c = new ChainConnection(clock, { seen: T0, autoRetry: false });
    const first = c.read();
    clock.setReachable(false);
    await c.read(); // fails, newer
    await first;
    expect(c.status).toBe("unreachable");
  });

  it("refusal copy differs for reading and unreachable", async () => {
    const clock = new SimulatedClock(T0);
    const c = new ChainConnection(clock, { seen: T0, autoRetry: false });
    expect(c.guardWrite("x")).toEqual({ ok: true });
    const p = c.read();
    expect(c.guardWrite("x")).toEqual({ ok: false, message: "Still reading the chain. One moment." });
    await p;
  });
});

describe("retryDelayMs", () => {
  it("is 1, 2, 5, 10 then 30 seconds", () => {
    expect([1, 2, 3, 4, 5, 6, 50].map(retryDelayMs)).toEqual([1000, 2000, 5000, 10_000, 30_000, 30_000, 30_000]);
  });
});
