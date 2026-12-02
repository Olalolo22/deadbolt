import { describe, expect, it } from "vitest";
import { STORE_KEY, loadVault, migrateVault, saveVault, type StorageLike } from "./vaultStore";

const base = {
  heirName: "Aisha", interval: 30, channel: "Email", iv: "00", ct: "ff",
  born: 1, lastPulse: 1, simNow: 5, log: [], shards: { a: "A", b: "B", c: "C" },
};

describe("migrateVault", () => {
  it("fills in what an older save lacks, as the prototype does", () => {
    const v = migrateVault(base)!;
    expect(v.heir).toEqual({ accepted: false, account: null, address: null });
    expect(v.inviteToken).toMatch(/^[0-9a-f]{32}$/);
    expect(v.outbox).toEqual([]);
    expect(v.retired).toEqual({ cards: [], backups: [], invites: [] });
    expect(v.unseen).toBe(0);
    expect(v.id).toMatch(/^[0-9a-f]{16}$/);
  });
  it("maps the prototype's field names", () => {
    const v = migrateVault(base)!;
    expect(v.intervalDays).toBe(30);
    expect(v.ciphertext).toBe("ff");
    expect(v.demoShards).toEqual({ a: "A", c: "C" }); // shard B is never kept
  });
  it("keeps what is already there", () => {
    const v = migrateVault({ ...base, inviteToken: "keep", unseen: 7, heir: { accepted: true, account: "a@b.c", address: "0x1" } })!;
    expect(v.inviteToken).toBe("keep");
    expect(v.unseen).toBe(7);
    expect(v.heir.accepted).toBe(true);
  });
  it.each([null, 5, "x", [], {}, { ...base, interval: 12 }, { ...base, channel: "Pigeon" }, { ...base, simNow: "5" }])(
    "rejects junk %#",
    (junk) => expect(migrateVault(junk)).toBeNull(),
  );
});

describe("storage failures never throw", () => {
  const boom: StorageLike = {
    getItem: () => { throw new Error("denied"); },
    setItem: () => { throw new Error("quota"); },
    removeItem: () => { throw new Error("denied"); },
  };
  it("load returns null, save returns false", () => {
    expect(loadVault(boom)).toBeNull();
    expect(saveVault(migrateVault(base)!, boom)).toBe(false);
    expect(loadVault(null)).toBeNull();
    expect(saveVault(migrateVault(base)!, null)).toBe(false);
  });
  it("corrupt JSON loads as no vault", () => {
    const s: StorageLike = { getItem: () => "{not json", setItem() {}, removeItem() {} };
    expect(loadVault(s)).toBeNull();
  });
  it("round-trips", () => {
    const m = new Map<string, string>();
    const s: StorageLike = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
    const v = migrateVault(base)!;
    expect(saveVault(v, s)).toBe(true);
    expect(m.has(STORE_KEY)).toBe(true);
    expect(loadVault(s)).toEqual(v);
  });
});
