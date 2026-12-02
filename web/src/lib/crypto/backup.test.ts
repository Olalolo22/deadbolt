import { describe, expect, it } from "vitest";
import {
  breakGlass, checkPassword, KDF_ITERATIONS, openBackup, sealBackup,
} from "./backup";
import { createVault, decodeShard } from "./vault";
import { fromHex, toHex, utf8 } from "./bytes";
import { CryptoError } from "./errors";

const PW = "correct horse battery";
const MSG = "seed words go here";

async function made(msg = MSG) {
  const c = await createVault(msg);
  const sealed = await sealBackup({ shardB: c.shards.b, vault: c.vault }, PW);
  return { ...c, sealed };
}

describe("sealed backup (DBB2)", () => {
  it("has the documented shape", async () => {
    const { sealed } = await made();
    expect(sealed).toMatch(/^DBB2-[0-9a-f]{32}-[0-9a-f]{24}-[0-9a-f]+$/);
  });

  it("round-trips: shard B and the vault copy come back", async () => {
    const { sealed, shards, vault } = await made();
    const o = await openBackup(sealed, PW);
    expect(o.version).toBe(2);
    expect(o.shard.x).toBe(2);
    expect(toHex(o.shard.y)).toBe(toHex(decodeShard(shards.b).y));
    expect(o.vault).toEqual(vault);
  });

  it("uses PBKDF2-HMAC-SHA256 at 600,000 iterations and AES-256-GCM with the stated layout", async () => {
    expect(KDF_ITERATIONS).toBe(600_000);
    const { sealed, shards, vault } = await made();
    const [, salt, iv, ct] = sealed.split("-") as [string, string, string, string];
    expect(salt.length).toBe(32);
    expect(iv.length).toBe(24);
    // derive the key independently, straight from the documented parameters
    const base = await crypto.subtle.importKey("raw", utf8(PW), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt: fromHex(salt), iterations: 600_000 },
      base, { name: "AES-GCM", length: 256 }, false, ["decrypt"],
    );
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromHex(iv) }, key, fromHex(ct));
    expect(JSON.parse(new TextDecoder().decode(plain))).toEqual({ b: shards.b, iv: vault.iv, ct: vault.ct });
  });

  it("uses a fresh salt and iv every time", async () => {
    const c = await createVault(MSG);
    const a = await sealBackup({ shardB: c.shards.b, vault: c.vault }, PW);
    const b = await sealBackup({ shardB: c.shards.b, vault: c.vault }, PW);
    expect(a.split("-")[1]).not.toBe(b.split("-")[1]);
    expect(a.split("-")[2]).not.toBe(b.split("-")[2]);
  });

  it("never contains shard B or the vault in the clear", async () => {
    const { sealed, shards, vault } = await made();
    expect(sealed).not.toContain(shards.b.split("-")[2]!);
    expect(sealed).not.toContain(vault.ct);
  });

  it("refuses short passwords and non-shards", async () => {
    const c = await createVault(MSG);
    await expect(sealBackup({ shardB: c.shards.b, vault: c.vault }, "123456789")).rejects.toMatchObject({ code: "weak-password" });
    await expect(sealBackup({ shardB: "not a shard", vault: c.vault }, PW)).rejects.toMatchObject({ code: "bad-shard" });
    expect(checkPassword("short", "short")).toMatch(/at least 10/);
    expect(checkPassword(PW, PW + "x")).toMatch(/don't match/);
    expect(checkPassword(PW, PW)).toBeNull();
  });

  it("a wrong password reveals nothing", async () => {
    const { sealed } = await made();
    await expect(openBackup(sealed, PW + "!")).rejects.toThrowError(
      "Wrong password, or that backup belongs to another vault.",
    );
    await expect(openBackup(sealed, "")).rejects.toMatchObject({ code: "wrong-password" });
  });

  it("a changed backup fails closed", async () => {
    const { sealed } = await made();
    const last = sealed.at(-1) === "0" ? "1" : "0";
    await expect(openBackup(sealed.slice(0, -1) + last, PW)).rejects.toMatchObject({ code: "wrong-password" });
  });

  it.each(["", "hello", "DBB3-00", "DBB2-zz", "DB1-1-abcd", "DBB2-" + "0".repeat(32) + "-" + "0".repeat(24) + "-ab"])(
    "rejects %j as not a backup", async (text) => {
      await expect(openBackup(text, PW)).rejects.toMatchObject({ code: "bad-backup" });
    });
});

describe("DBB1 (older, shard B only) is still read", () => {
  async function dbb1(shardText: string, pw: string) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const base = await crypto.subtle.importKey("raw", utf8(pw), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 },
      base, { name: "AES-GCM", length: 256 }, false, ["encrypt"],
    );
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, utf8(shardText)));
    return `DBB1-${toHex(salt)}-${toHex(iv)}-${toHex(ct)}`;
  }

  it("opens, with no vault copy", async () => {
    const c = await createVault(MSG);
    const old = await dbb1(c.shards.b, PW);
    const o = await openBackup(old, PW);
    expect(o).toMatchObject({ version: 1, vault: null });
    expect(o.shard.x).toBe(2);
  });

  it("break-glass needs the vault copy from elsewhere", async () => {
    const c = await createVault(MSG);
    const old = await dbb1(c.shards.b, PW);
    await expect(breakGlass(c.shards.a, old, PW)).rejects.toMatchObject({ code: "bad-backup" });
    const out = await breakGlass(c.shards.a, old, PW, c.vault);
    expect(new TextDecoder().decode(out)).toBe(MSG);
  });
});

describe("break-glass: card A + sealed backup + password", () => {
  it("opens the vault with no chain and no DeadBolt", async () => {
    const { shards, sealed } = await made();
    expect(new TextDecoder().decode(await breakGlass(shards.a, sealed, PW))).toBe(MSG);
  });

  it("a wrong password reveals nothing", async () => {
    const { shards, sealed } = await made();
    await expect(breakGlass(shards.a, sealed, "wrong password!")).rejects.toThrowError(
      "Wrong password, or that backup belongs to another vault.",
    );
  });

  it("a backup from another vault reveals nothing", async () => {
    const mine = await made(MSG);
    const other = await made("somebody else's secret");
    const err = await breakGlass(mine.shards.a, other.sealed, PW).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CryptoError);
    expect((err as CryptoError).message).toBe("Wrong password, or that backup belongs to another vault.");
  });

  it("a card from another vault reveals nothing", async () => {
    const mine = await made(MSG);
    const other = await made("somebody else's secret");
    await expect(breakGlass(other.shards.a, mine.sealed, PW)).rejects.toMatchObject({ code: "wrong-password" });
  });

  it("the backup alone, or a bad card, opens nothing", async () => {
    const { shards, sealed } = await made();
    await expect(breakGlass("", sealed, PW)).rejects.toMatchObject({ code: "bad-shard" });
    await expect(breakGlass(shards.b, sealed, PW)).rejects.toMatchObject({ code: "same-shard" });
  });
});
