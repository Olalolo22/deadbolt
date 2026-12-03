// Check-in, interval, reseal and destroy, against the real crypto and the simulated chain.
import { beforeAll, describe, expect, it } from "vitest";
import { sealBackup } from "../crypto/backup";
import { manageHashOf, PROOF_COPY } from "../crypto/proof";
import { createVault, decodeShard, decryptSecret, rebuildKey } from "../crypto/vault";
import { DAY, releaseAt } from "../lifecycle";
import { checkIn, changeInterval, destroyVault, reseal, type Outcome } from "./manage";
import { newVault } from "./newVault";
import { isRetiredInvite, isRetiredShard } from "./retired";
import { DeadBoltRuntime, lifecycleOf } from "./runtime";
import { STORE_KEY, type StorageLike } from "./vaultStore";

const msg = (r: Outcome): string => (r.ok ? "" : r.message);
const T0 = 1_767_225_600_000;
const PW = "a password only I know";
const SECRET = "the original secret";
const owner = { account: "owner@example.com", address: "0x" + "ab".repeat(32) };

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

async function setup(withBackup = false, email = "aisha@example.com") {
  const storage = memoryStorage();
  const rt = new DeadBoltRuntime({ storage, startMs: T0, autoRetry: false });
  const created = await createVault(SECRET);
  const v = newVault({
    heirName: "Aisha",
    heirEmail: email,
    intervalDays: 30,
    channel: "Email",
    vault: created.vault,
    owner,
    shards: { a: created.shards.a, c: created.shards.c },
    manageHash: await manageHashOf(created.shards.b),
    born: T0,
  });
  expect((await rt.createVault(v, created.shards.c)).ok).toBe(true);
  // PBKDF2 at 600,000 iterations is slow on purpose, so only seal when a test needs the backup
  const backup = withBackup ? await sealBackup({ shardB: created.shards.b, vault: created.vault }, PW) : "";
  return { rt, storage, created, backup };
}

// PBKDF2 at 600,000 iterations is slow on purpose, so build one world and reuse its backup
let other: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  other = await setup(true);
});

describe("checking in", () => {
  it("resets the timer and returns to ALIVE, signed by the owner", async () => {
    const { rt } = await setup();
    rt.jumpToGrace();
    rt.tick(0);
    expect(rt.display()?.state).toBe("GRACE");
    const r = await checkIn(rt);
    expect(r.ok).toBe(true);
    expect(rt.display()?.state).toBe("ALIVE");
    expect(rt.vault!.lastPulse).toBe(rt.clock.time);
    const msgs = rt.vault!.log.map((l) => l.msg);
    expect(msgs).toContain("Check-in signed by owner@example.com. Fee covered by DeadBolt.");
    expect(msgs).toContain("Subject revived. Timer reset.");
  });
  it("from the owner's own wallet says who paid", async () => {
    const { rt } = await setup();
    await checkIn(rt, "wallet");
    expect(rt.vault!.log.map((l) => l.msg)).toContain("Check-in signed by owner@example.com from their own wallet. They paid the fee.");
  });
  it("is refused while the chain is cut: wasn't sent, nothing changed", async () => {
    const { rt } = await setup();
    rt.clock.jumpTo(T0 + 40 * DAY);
    rt.tick(0);
    const before = rt.vault!.lastPulse;
    rt.setCut(true);
    await rt.connection.read();
    const r = await checkIn(rt);
    expect(r).toEqual({ ok: false, message: "Can't reach the chain, so your check-in wasn't sent. Nothing changed. Try again when it's back." });
    expect(rt.vault!.lastPulse).toBe(before);
  });
  it("can't undo a release", async () => {
    const { rt } = await setup();
    rt.jumpToRelease();
    rt.tick(0);
    const r = await checkIn(rt);
    expect(r.ok).toBe(false);
    expect(rt.display()?.state).toBe("RELEASED");
  });
});

describe("changing the interval (signature only, no backup needed)", () => {
  it("applies at once, counts as a check-in, and the chain uses it", async () => {
    const { rt } = await setup();
    rt.clock.jumpTo(T0 + 40 * DAY);
    rt.tick(0);
    expect(rt.display()?.state).toBe("FLATLINE");
    const r = await changeInterval(rt, 7);
    expect(r.ok).toBe(true);
    expect(rt.vault!.intervalDays).toBe(7);
    expect(rt.display()?.state).toBe("ALIVE");
    expect(rt.vault!.log.map((l) => l.msg)).toContain(
      "Check-in interval changed from every 30 days to every 7. Signed by owner@example.com, so it also counts as a check-in.",
    );
    rt.clock.jumpTo(releaseAt({ lastPulse: rt.vault!.lastPulse, intervalMs: 7 * DAY }) + 1000);
    expect((await rt.clock.status(rt.vault!.id)).released).toBe(true);
  });
  it("is refused while the chain is cut", async () => {
    const { rt } = await setup();
    rt.setCut(true);
    await rt.connection.read();
    const r = await changeInterval(rt, 90);
    expect(r.ok).toBe(false);
    expect(rt.vault!.intervalDays).toBe(30);
  });
  it("is refused after release", async () => {
    const { rt } = await setup();
    rt.jumpToRelease();
    rt.tick(0);
    expect((await changeInterval(rt, 7)).ok).toBe(false);
  });
});

describe("sealing again (reseal): needs the sealed backup", () => {
  const input = (backup: string, pw = PW) => ({ heirName: "Aisha", heirEmail: "aisha@example.com", secret: "new secret", sealedBackup: backup, password: pw });

  it("a stolen sign-in alone can't: no backup, no password, wrong password, another vault's backup", async () => {
    const { rt, backup } = await setup(true);
    const before = JSON.stringify(rt.vault);
    expect(await reseal(rt, input(""))).toEqual({ ok: false, message: PROOF_COPY.noBackup });
    expect(await reseal(rt, input(backup, ""))).toEqual({ ok: false, message: PROOF_COPY.noPassword });
    const wrongPw = await reseal(rt, input(backup, "not the password"));
    expect(wrongPw).toEqual({ ok: false, message: "Wrong password, or that backup belongs to another vault." });
    const foreign = await reseal(rt, input(other.backup));
    expect(foreign).toEqual({ ok: false, message: PROOF_COPY.otherVault });
    expect(JSON.stringify(rt.vault)).toBe(before); // nothing changed
    expect(rt.keepsakes).toBeNull();
  });

  it("with proof: new key and pieces, old card, backup and invitation retired, counts as a check-in", async () => {
    const { rt, created, backup } = await setup(true);
    const v = rt.vault!;
    const oldToken = v.inviteToken;
    const oldA = created.shards.a;
    rt.jumpToGrace();
    rt.tick(0);
    expect(rt.display()?.state).toBe("GRACE");

    const r = await reseal(rt, { heirName: "Aisha", heirEmail: "AISHA@example.com", secret: "new secret", sealedBackup: backup, password: PW });
    expect(r.ok).toBe(true);
    expect(rt.display()?.state).toBe("ALIVE"); // it counted as a check-in

    // new pieces for the owner to save, in memory only
    const k = rt.keepsakes!;
    expect(k.shardA).not.toBe(oldA);
    expect(k.inviteToken).not.toBe(oldToken);
    expect(k.caption).toContain("Print the new card and save a new backup");
    expect(v.inviteToken).toBe(k.inviteToken);
    expect(JSON.stringify(v)).not.toContain(k.shardB); // B is never saved

    // the new pieces open the new contents
    const key = rebuildKey(decodeShard(k.shardA), decodeShard(k.shardB));
    expect(new TextDecoder().decode(await decryptSecret(k.vault, key))).toBe("new secret");
    // the old card and old backup no longer open the vault
    const oldKey = rebuildKey(decodeShard(oldA), decodeShard(created.shards.b));
    await expect(decryptSecret(k.vault, oldKey)).rejects.toThrow(/parts don't fit/);

    // retired, by fingerprint
    expect(await isRetiredShard(v, "cards", oldA)).toBe(true);
    expect(await isRetiredShard(v, "backups", created.shards.b)).toBe(true);
    expect(await isRetiredShard(v, "cards", k.shardA)).toBe(false);
    expect(isRetiredInvite(v, oldToken)).toBe(true);
    expect(isRetiredInvite(v, k.inviteToken)).toBe(false);
    expect(JSON.stringify(v.retired)).not.toContain(oldA);

    // the chain now releases only the new piece
    rt.jumpToRelease();
    expect(await rt.clock.releasedShard(v.id)).toBe(v.demoShards!.c);
    expect(v.demoShards!.c).not.toBe(created.shards.c);

    // and the next reseal needs the NEW backup: the old one is for the old version
    const again = await reseal(rt, input(backup));
    expect(again.ok).toBe(false);
  });

  it("same heir email keeps their acceptance; a new email starts over", async () => {
    const a = await setup(true);
    a.rt.vault!.heir = { accepted: true, account: "aisha@example.com", address: "0x9" };
    expect((await reseal(a.rt, input(a.backup))).ok).toBe(true);
    expect(a.rt.vault!.heir.accepted).toBe(true);

    const b = await setup(true);
    b.rt.vault!.heir = { accepted: true, account: "aisha@example.com", address: "0x9" };
    const r = await reseal(b.rt, { ...input(b.backup), heirName: "Tunde", heirEmail: "tunde@example.com" });
    expect(r.ok).toBe(true);
    expect(b.rt.vault!.heir).toEqual({ accepted: false, account: null, address: null });
    expect(b.rt.vault!.heirName).toBe("Tunde");
    const msgs = b.rt.vault!.log.map((l) => l.msg);
    expect(msgs.some((m) => m.startsWith("Heir changed from Aisha to Tunde."))).toBe(true);
    expect(msgs).toContain("Tunde needs to accept their new card before the chain can release anything to them.");
  });

  it("checks the form before spending a password check", async () => {
    const { rt, backup } = await setup(true);
    expect((await reseal(rt, { ...input(backup), heirName: " " })).ok).toBe(false);
    expect(await reseal(rt, { ...input(backup), heirEmail: "nope" })).toEqual({ ok: false, message: "That email looks cursed. Check the spelling." });
    expect((await reseal(rt, { ...input(backup), secret: "  " })).ok).toBe(false);
  });

  it("is refused while the chain is cut, and after release", async () => {
    const a = await setup(true);
    a.rt.setCut(true);
    await a.rt.connection.read();
    expect(await reseal(a.rt, input(a.backup))).toEqual({
      ok: false,
      message: "Can't reach the chain, so the new seal wasn't sent. Nothing changed. Try again when it's back.",
    });
    const b = await setup(true);
    b.rt.jumpToRelease();
    b.rt.tick(0);
    expect(msg(await reseal(b.rt, input(b.backup)))).toMatch(/Too late to change anything/);
  });
});

describe("destroying", () => {
  it("needs the backup, then deletes the vault and the chain's piece", async () => {
    const { rt, storage, backup } = await setup(true);
    const id = rt.vault!.id;
    expect((await destroyVault(rt, "", PW)).ok).toBe(false);
    expect((await destroyVault(rt, backup, "wrong password!")).ok).toBe(false);
    expect(msg(await destroyVault(rt, other.backup, PW))).toBe(PROOF_COPY.otherVault);
    expect(rt.vault).not.toBeNull();

    expect((await destroyVault(rt, backup, PW)).ok).toBe(true);
    expect(rt.vault).toBeNull();
    expect(storage.data.has(STORE_KEY)).toBe(false);
    await expect(rt.clock.releasedShard(id)).rejects.toThrow(); // nothing left to release
  });
  it("is refused while the chain is cut, and still works after release", async () => {
    const a = await setup(true);
    a.rt.setCut(true);
    await a.rt.connection.read();
    expect(msg(await destroyVault(a.rt, a.backup, PW))).toMatch(/the delete wasn't sent/);
    expect(a.rt.vault).not.toBeNull();

    const b = await setup(true);
    b.rt.jumpToRelease();
    b.rt.tick(0);
    expect((await destroyVault(b.rt, b.backup, PW)).ok).toBe(true);
    expect(b.rt.vault).toBeNull();
  });
});

describe("messages and transitions follow only what the chain reported", () => {
  it("queues r1, r2 and grace as time passes, and the release only once the chain reports it", async () => {
    const { rt } = await setup();
    const kinds = () => rt.vault!.outbox.map((m) => m.kind);
    const seen: string[] = [];
    rt.onTransition((f, t) => seen.push(`${f}>${t}`));

    rt.clock.jumpTo(T0 + 31 * DAY);
    rt.tick(0);
    expect(kinds()).toEqual(["r1"]);
    rt.clock.jumpTo(T0 + 61 * DAY);
    rt.tick(0);
    expect(kinds()).toEqual(["r1", "r2"]);
    rt.jumpToGrace();
    rt.tick(0);
    expect(kinds()).toEqual(["r1", "r2", "grace"]);

    // the chain goes quiet and the clock runs past the release: no state change, no message to the heir
    rt.setCut(true);
    await rt.connection.read();
    rt.jumpToRelease();
    for (let i = 0; i < 20; i++) rt.tick(100);
    expect(kinds()).toEqual(["r1", "r2", "grace"]);
    expect(seen).not.toContain("GRACE>RELEASED");
    expect(rt.vault!.log.map((l) => l.msg)).not.toContain("Chain clock passed the deadline. Shard C released.");

    // it comes back: catch up, then the release happens, once
    rt.setCut(false);
    await rt.retryNow();
    rt.tick(0);
    rt.tick(0);
    expect(kinds()).toEqual(["r1", "r2", "grace", "release"]);
    expect(seen.filter((s) => s === "GRACE>RELEASED")).toHaveLength(1);
    expect(rt.vault!.log.map((l) => l.msg)).toContain("Chain clock passed the deadline. Shard C released.");
    expect(lifecycleOf(rt.vault!)).toBeDefined();
  });

  it("logs each missed check-in", async () => {
    const { rt } = await setup();
    rt.clock.jumpTo(T0 + 31 * DAY);
    rt.tick(0);
    rt.clock.jumpTo(T0 + 61 * DAY);
    rt.tick(0);
    const msgs = rt.vault!.log.map((l) => l.msg);
    expect(msgs).toContain("Missed check-in 1 of 3. Reminder sent via Email.");
    expect(msgs).toContain("Missed check-in 2 of 3. Reminder sent via Email.");
  });
});
