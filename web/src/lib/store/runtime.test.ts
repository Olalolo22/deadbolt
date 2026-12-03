import { afterEach, describe, expect, it, vi } from "vitest";
import { DAY, graceAt, releaseAt } from "../lifecycle";
import { DeadBoltRuntime, lifecycleOf } from "./runtime";
import type { StorageLike, Vault } from "./vaultStore";

const T0 = 1_767_225_600_000;

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const vault = (over: Partial<Vault> = {}): Vault => ({
  id: "v1",
  heirName: "Aisha",
  heirEmail: "aisha@example.com",
  intervalDays: 30,
  channel: "Email",
  iv: "00",
  ciphertext: "00",
  born: T0,
  lastPulse: T0,
  simNow: T0,
  unseen: 0,
  owner: null,
  heir: { accepted: false, account: null, address: null },
  inviteToken: "ab",
  manageHash: "",
  outbox: [],
  retired: { cards: [], backups: [], invites: [] },
  log: [],
  ...over,
});

function make(v: Vault = vault()) {
  const rt = new DeadBoltRuntime({ storage: memoryStorage(), startMs: T0, autoRetry: false });
  rt.startVault(v);
  return rt;
}

afterEach(() => vi.useRealTimers());

describe("a read failure never renders RELEASED", () => {
  it("a read failure during GRACE past the release time never renders RELEASED", async () => {
    const rt = make();
    const input = lifecycleOf(rt.vault!);
    rt.jumpToGrace();
    expect(rt.display()?.state).toBe("GRACE");

    rt.setCut(true);
    await rt.read(); // fails
    expect(rt.connection.status).toBe("unreachable");

    // the chain's clock runs past the release time while we can't see it
    rt.clock.jumpTo(releaseAt(input) + 5 * DAY);
    for (let i = 0; i < 100; i++) rt.tick(100);
    expect(rt.clock.time).toBeGreaterThan(releaseAt(input));

    const shown = rt.display()!;
    expect(shown.state).toBe("GRACE");
    expect(shown.stale).toBe(true);
    expect(shown.headline).toBe("Grace period. Tap to live.");
    expect(rt.vault!.simNow).toBeLessThan(releaseAt(input));
    expect(rt.vault!.unseen).toBeGreaterThan(5 * DAY);

    // retries keep failing: still never RELEASED
    await rt.retryNow();
    expect(rt.display()?.state).toBe("GRACE");

    // the chain comes back: catch up first, then show the real state
    rt.setCut(false);
    await rt.retryNow();
    expect(rt.display()).toMatchObject({ state: "RELEASED", stale: false });
    expect(rt.vault!.unseen).toBe(0);
  });

  it("also holds while the first read is still pending", async () => {
    const rt = make();
    rt.jumpToGrace();
    rt.setCut(true);
    rt.clock.jumpTo(releaseAt(lifecycleOf(rt.vault!)) + DAY);
    const p = rt.read();
    expect(rt.connection.status).toBe("reading");
    expect(rt.display()).toMatchObject({ state: "GRACE", stale: true });
    await p;
    expect(rt.display()).toMatchObject({ state: "GRACE", stale: true });
  });

  it("a jump while cut is banked, not seen", async () => {
    const rt = make();
    rt.setCut(true);
    await rt.read();
    rt.jumpToRelease();
    expect(rt.display()?.state).toBe("ALIVE");
    expect(rt.vault!.unseen).toBeGreaterThan(graceAt(lifecycleOf(rt.vault!)) - T0);
  });

  it("the last-seen label names the day of the last answer", async () => {
    const rt = make();
    rt.tick(0);
    rt.clock.jumpTo(T0 + 42 * DAY);
    rt.connection.observe(rt.clock.time);
    rt.setCut(true);
    await rt.read();
    rt.clock.jumpTo(T0 + 200 * DAY);
    expect(rt.display()?.lastSeenDay).toBe("day 042");
  });
});

describe("writes while the chain is not ok", () => {
  it("are refused with 'wasn't sent, nothing changed' and never run or queue", async () => {
    const rt = make();
    rt.setCut(true);
    await rt.read();
    const fn = vi.fn(async () => 1);
    const r = await rt.write("your check-in", fn);
    expect(r).toEqual({
      ok: false,
      message: "Can't reach the chain, so your check-in wasn't sent. Nothing changed. Try again when it's back.",
    });
    expect(fn).not.toHaveBeenCalled();
    rt.setCut(false);
    await rt.read();
    expect(fn).not.toHaveBeenCalled(); // nothing queued
  });

  it("are refused while reading", async () => {
    const rt = make();
    const p = rt.read();
    const r = await rt.write("x", () => 1);
    expect(r.ok).toBe(false);
    await p;
  });

  it("run when ok", async () => {
    const rt = make();
    await rt.read();
    expect(await rt.write("x", () => 7)).toEqual({ ok: true, value: 7 });
  });
});

describe("connection events and back-off", () => {
  it("logs the loss once and the catch-up on return", async () => {
    const rt = make();
    rt.setCut(true);
    await rt.read();
    await rt.retryNow();
    rt.clock.jumpTo(T0 + 3 * DAY);
    rt.setCut(false);
    await rt.retryNow();
    const msgs = rt.vault!.log.map((l) => l.msg);
    expect(msgs.filter((m) => m.startsWith("Lost contact"))).toHaveLength(1);
    expect(msgs.at(-1)).toBe("Back in contact with the chain. Caught up 3 days we couldn't see.");
  });

  it("retries on 1s, 2s, 5s, 10s, then 30s", async () => {
    vi.useFakeTimers();
    const rt = new DeadBoltRuntime({ storage: memoryStorage(), startMs: T0 });
    rt.startVault(vault());
    const spy = vi.spyOn(rt.clock, "now");
    rt.setCut(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(spy).toHaveBeenCalledTimes(1);
    for (const [wait, calls] of [[1000, 2], [2000, 3], [5000, 4], [10_000, 5], [30_000, 6], [30_000, 7]] as const) {
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(spy).toHaveBeenCalledTimes(calls - 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(spy).toHaveBeenCalledTimes(calls);
    }
    rt.dispose();
  });
});

describe("persistence", () => {
  it("round-trips through hydrate and keeps the unseen time", async () => {
    const storage = memoryStorage();
    const a = new DeadBoltRuntime({ storage, startMs: T0, autoRetry: false });
    a.startVault(vault());
    a.setCut(true);
    await a.read();
    a.clock.jumpTo(T0 + 9 * DAY);
    a.tick(0);
    a.save();
    const b = new DeadBoltRuntime({ storage, startMs: T0 + 999 * DAY, autoRetry: false });
    b.hydrate();
    expect(b.vault?.unseen).toBe(9 * DAY);
    expect(b.clock.time).toBe(T0 + 9 * DAY);
    expect(b.display()?.state).toBe("ALIVE");
  });

  it("clearVault removes the saved vault", () => {
    const storage = memoryStorage();
    const rt = new DeadBoltRuntime({ storage, startMs: T0 });
    rt.startVault(vault());
    expect(storage.data.size).toBe(1);
    rt.clearVault();
    expect(storage.data.size).toBe(0);
    expect(rt.display()).toBeNull();
  });
});
