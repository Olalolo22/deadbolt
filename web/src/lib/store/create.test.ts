// The Operating Table's create path, end to end without the page: encrypt, split, hand C to the chain
// clock, save, seal. Checks the invariants (security-invariants.md sections 1 and 6) on what it produced.
import { afterEach, describe, expect, it, vi } from "vitest";
import { openBackup, sealBackup } from "../crypto/backup";
import { manageHashOf } from "../crypto/proof";
import { createVault, decodeShard, decryptSecret, rebuildKey } from "../crypto/vault";
import { DAY } from "../lifecycle";
import { newVault } from "./newVault";
import { DeadBoltRuntime } from "./runtime";
import { STORE_KEY, type StorageLike } from "./vaultStore";

const T0 = 1_767_225_600_000;
const SECRET = "wallet words: ghost lantern velvet — and a very private PIN 4471";

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}
const owner = { account: "owner@example.com", address: "0x" + "ab".repeat(32) };

async function build(intervalDays: 7 | 30 | 90 = 30) {
  const created = await createVault(SECRET);
  const v = newVault({
    heirName: " Aisha Bello ",
    heirEmail: " aisha@example.com ",
    intervalDays,
    channel: "Email",
    vault: created.vault,
    owner,
    shards: { a: created.shards.a, c: created.shards.c },
    manageHash: await manageHashOf(created.shards.b),
    born: T0,
  });
  return { created, v };
}

afterEach(() => vi.restoreAllMocks());

describe("newVault", () => {
  it("trims the heir, starts ALIVE at birth, and keeps shard B out", async () => {
    const { created, v } = await build();
    expect(v.heirName).toBe("Aisha Bello");
    expect(v.heirEmail).toBe("aisha@example.com");
    expect(v.lastPulse).toBe(T0);
    expect(v.simNow).toBe(T0);
    expect(v.inviteToken).toMatch(/^[0-9a-f]{32}$/);
    expect(v.heir.accepted).toBe(false);
    expect(v.demoShards).toEqual({ a: created.shards.a, c: created.shards.c });
    expect(JSON.stringify(v)).not.toContain(created.shards.b);
    expect(v.log).toHaveLength(4);
  });
});

describe("throwing the switch", () => {
  it("hands C to the chain clock, saves the vault, and never stores the plaintext or B", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const storage = memoryStorage();
    const rt = new DeadBoltRuntime({ storage, startMs: T0, autoRetry: false });
    const { created, v } = await build();

    const res = await rt.createVault(v, created.shards.c);
    expect(res.ok).toBe(true);
    expect(rt.vault?.id).toBe(v.id);
    expect(rt.display()?.state).toBe("ALIVE");

    // C is locked by the chain until release
    expect(await rt.clock.releasedShard(v.id)).toBeNull();
    rt.clock.jumpToRelease({ lastPulse: v.lastPulse, intervalMs: 30 * DAY });
    expect(await rt.clock.releasedShard(v.id)).toBe(created.shards.c);

    // what is saved
    const saved = storage.data.get(STORE_KEY)!;
    expect(saved).toBeDefined();
    expect(saved).not.toContain(SECRET);
    expect(saved).not.toContain("ghost lantern");
    expect(saved).not.toContain(created.shards.b);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("A + C rebuild the key, A + B too, and the key opens the vault", async () => {
    const { created } = await build();
    const [a, b, c] = [created.shards.a, created.shards.b, created.shards.c].map(decodeShard) as [
      ReturnType<typeof decodeShard>, ReturnType<typeof decodeShard>, ReturnType<typeof decodeShard>,
    ];
    for (const pair of [[a, c], [a, b], [b, c]] as const) {
      const key = rebuildKey(pair[0], pair[1]);
      expect(new TextDecoder().decode(await decryptSecret(created.vault, key))).toBe(SECRET);
    }
  });

  it("is refused while the chain is cut: nothing is created, nothing saved", async () => {
    const storage = memoryStorage();
    const rt = new DeadBoltRuntime({ storage, startMs: T0, autoRetry: false });
    const { created, v } = await build();
    rt.setCut(true);
    await rt.connection.read();
    const res = await rt.createVault(v, created.shards.c);
    expect(res).toEqual({
      ok: false,
      message: "Can't reach the chain, so locking shard C on the chain clock wasn't sent. Nothing changed. Try again when it's back.",
    });
    expect(rt.vault).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it("is refused if the chain is cut but we haven't noticed yet, and puts the clock back", async () => {
    const rt = new DeadBoltRuntime({ storage: memoryStorage(), startMs: T0, autoRetry: false });
    const { created, v } = await build();
    rt.clock.setReachable(false); // status still "ok"
    const res = await rt.createVault(v, created.shards.c);
    expect(res.ok).toBe(false);
    expect(rt.vault).toBeNull();
    expect(rt.clock.time).toBe(T0);
  });

  it("survives a reload: the simulated chain gets its lock back", async () => {
    const storage = memoryStorage();
    const a = new DeadBoltRuntime({ storage, startMs: T0, autoRetry: false });
    const { created, v } = await build();
    await a.createVault(v, created.shards.c);
    const b = new DeadBoltRuntime({ storage, startMs: T0 + 5 * DAY, autoRetry: false });
    b.hydrate();
    expect(await b.clock.status(v.id)).toEqual({ lastPulse: T0, released: false });
  });
});

describe("the sealed backup from the keepsakes step", () => {
  it("opens with the password, and never goes anywhere", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { created } = await build();
    const sealed = await sealBackup({ shardB: created.shards.b, vault: created.vault }, "correct horse battery");
    expect(sealed.startsWith("DBB2-")).toBe(true);
    expect(sealed).not.toContain(created.shards.b);
    const opened = await openBackup(sealed, "correct horse battery");
    expect(opened.vault).toEqual(created.vault);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
