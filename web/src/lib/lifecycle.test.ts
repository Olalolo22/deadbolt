import { describe, expect, it } from "vitest";
import {
  DAY,
  GRACE_MS,
  canCheckIn,
  dayStamp,
  dueAt,
  graceAt,
  headline,
  missedCount,
  releaseAt,
  stateOf,
  worstCaseDays,
  type LifecycleInput,
} from "./lifecycle";

const T0 = 1_767_225_600_000;

describe.each([7, 30, 90])("%i-day interval", (days) => {
  const v: LifecycleInput = { lastPulse: T0, intervalMs: days * DAY };

  it("derives the three deadlines from lastPulse and the interval", () => {
    expect(dueAt(v)).toBe(T0 + days * DAY);
    expect(graceAt(v)).toBe(T0 + 3 * days * DAY);
    expect(releaseAt(v)).toBe(T0 + 3 * days * DAY + GRACE_MS);
  });

  // [deadline, state just before, state at it, state just after, missed count at it]
  const edges = [
    ["first miss", dueAt(v), "ALIVE", "FLATLINE", 1],
    ["grace opens", graceAt(v), "FLATLINE", "GRACE", 3],
    ["release", releaseAt(v), "GRACE", "RELEASED", 3],
  ] as const;

  it.each(edges)("%s: deadline-1ms, deadline, deadline+1ms", (_n, at, before, on, missedOn) => {
    expect(stateOf(v, at - 1)).toBe(before);
    expect(stateOf(v, at)).toBe(on); // inclusive: now >= deadline
    expect(stateOf(v, at + 1)).toBe(on);
    expect(missedCount(v, at)).toBe(missedOn);
  });

  it("counts the 2nd miss without leaving FLATLINE", () => {
    const second = T0 + 2 * days * DAY;
    expect(stateOf(v, second - 1)).toBe("FLATLINE");
    expect(missedCount(v, second - 1)).toBe(1);
    expect(stateOf(v, second)).toBe("FLATLINE");
    expect(missedCount(v, second)).toBe(2);
  });

  it("never reaches GRACE or RELEASED on a single miss", () => {
    for (const t of [dueAt(v), dueAt(v) + 1, dueAt(v) + days * DAY - 1]) {
      expect(stateOf(v, t)).toBe("FLATLINE");
    }
  });

  it("keeps RELEASED however far the clock runs", () => {
    for (const years of [1, 10, 100]) expect(stateOf(v, releaseAt(v) + years * 365 * DAY)).toBe("RELEASED");
  });
});

describe("check-ins", () => {
  const v: LifecycleInput = { lastPulse: T0, intervalMs: 30 * DAY };

  it("a check-in in any state but RELEASED returns the vault to ALIVE", () => {
    for (const t of [dueAt(v) + 1, graceAt(v), releaseAt(v) - 1]) {
      expect(canCheckIn(stateOf(v, t))).toBe(true);
      expect(stateOf({ ...v, lastPulse: t }, t)).toBe("ALIVE");
    }
  });

  it("is refused at the release instant and after", () => {
    expect(canCheckIn(stateOf(v, releaseAt(v) - 1))).toBe(true);
    expect(canCheckIn(stateOf(v, releaseAt(v)))).toBe(false);
  });
});

describe("missedCount", () => {
  const v: LifecycleInput = { lastPulse: T0, intervalMs: 7 * DAY };
  it("is 0 before the first deadline and never negative if the clock is behind lastPulse", () => {
    expect(missedCount(v, T0)).toBe(0);
    expect(missedCount(v, T0 - 5 * DAY)).toBe(0);
  });
  it("caps at 3", () => {
    expect(missedCount(v, releaseAt(v) + 1000 * DAY)).toBe(3);
  });
});

describe("headline", () => {
  it("matches the spec copy", () => {
    expect(headline("ALIVE", 0)).toBe("Subject is alive.");
    expect(headline("FLATLINE", 1)).toBe("Check-in missed (1 of 3).");
    expect(headline("FLATLINE", 2)).toBe("Check-in missed (2 of 3).");
    expect(headline("GRACE", 3)).toBe("Grace period. Tap to live.");
    expect(headline("RELEASED", 3)).toBe("It has risen.");
  });
});

describe("helpers", () => {
  it("worstCaseDays is 3 intervals plus 14 days", () => {
    expect(worstCaseDays(7)).toBe(35);
    expect(worstCaseDays(30)).toBe(104);
    expect(worstCaseDays(90)).toBe(284);
  });
  it("dayStamp pads to three digits and never goes negative", () => {
    expect(dayStamp(T0, T0 + 7 * DAY + 5)).toBe("day 007");
    expect(dayStamp(T0, T0 - DAY)).toBe("day 000");
  });
});
