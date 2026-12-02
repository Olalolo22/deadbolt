import { describe, expect, it } from "vitest";
import {
  createVault, decodeShard, decryptSecret, encodeShard, encryptSecret,
  generateKey, rebuildKey,
} from "./vault";
import { split } from "./shamir";
import { toHex, utf8 } from "./bytes";
import { CryptoError } from "./errors";

const MSG = "the seed phrase, the password, and the letter I never sent";

describe("keys and AES-256-GCM", () => {
  it("generates distinct random 32-byte keys", () => {
    const a = generateKey();
    expect(a.length).toBe(32);
    expect(toHex(a)).not.toBe(toHex(generateKey()));
  });

  it("round-trips, with a fresh 12-byte iv every time", async () => {
    const key = generateKey();
    const v1 = await encryptSecret(MSG, key);
    const v2 = await encryptSecret(MSG, key);
    expect(v1.iv).toMatch(/^[0-9a-f]{24}$/);
    expect(v1.iv).not.toBe(v2.iv);
    expect(v1.ct.length).toBe((utf8(MSG).length + 16) * 2);
    expect(new TextDecoder().decode(await decryptSecret(v1, key))).toBe(MSG);
  });

  it("fails closed on a wrong key or a changed ciphertext", async () => {
    const key = generateKey();
    const v = await encryptSecret(MSG, key);
    await expect(decryptSecret(v, generateKey())).rejects.toThrow("The parts don't fit. That shard belongs to another vault.");
    const flipped = { ...v, ct: (v.ct[0] === "0" ? "1" : "0") + v.ct.slice(1) };
    await expect(decryptSecret(flipped, key)).rejects.toMatchObject({ code: "parts-dont-fit" });
    await expect(decryptSecret({ ...v, iv: "00".repeat(12) }, key)).rejects.toBeInstanceOf(CryptoError);
  });

  it("rejects a key that is not 32 bytes", async () => {
    await expect(encryptSecret(MSG, new Uint8Array(16))).rejects.toBeInstanceOf(CryptoError);
  });
});

describe("DB1- shard text", () => {
  it("encodes and decodes", () => {
    const [a] = split(generateKey());
    const text = encodeShard(a!);
    expect(text).toMatch(/^DB1-1-[0-9a-f]{64}$/);
    const back = decodeShard(`  ${text.toUpperCase().replace("DB1", "DB1")}\n`);
    expect(back.x).toBe(1);
    expect(toHex(back.y)).toBe(toHex(a!.y));
  });

  it.each([
    "", "hello", "DB1-", "DB1-1-", "DB1--abcd", "DB1-1-xyz", "DB1-1-abc", "DB2-1-abcd",
    "DB1-0-abcd", "DB1-256-abcd", "DB1-1-abcd extra", "DBB2-00-00-00",
  ])("rejects %j with the spec copy", (text) => {
    expect(() => decodeShard(text)).toThrowError("That doesn't look like a DeadBolt shard.");
    try { decodeShard(text); } catch (e) { expect((e as CryptoError).code).toBe("bad-shard"); }
  });
});

describe("rebuilding the key", () => {
  it("A + C opens the vault", async () => {
    const { vault, shards } = await createVault(MSG);
    const key = rebuildKey(decodeShard(shards.a), decodeShard(shards.c));
    expect(new TextDecoder().decode(await decryptSecret(vault, key))).toBe(MSG);
  });

  it("every pair opens it", async () => {
    const { vault, shards } = await createVault(MSG);
    for (const [p, q] of [["a", "b"], ["a", "c"], ["b", "c"]] as const) {
      const key = rebuildKey(decodeShard(shards[p]), decodeShard(shards[q]));
      expect(new TextDecoder().decode(await decryptSecret(vault, key))).toBe(MSG);
    }
  });

  it("two copies of one shard are refused", async () => {
    const { shards } = await createVault(MSG);
    expect(() => rebuildKey(decodeShard(shards.a), decodeShard(shards.a))).toThrowError("You need two different shards.");
  });

  it("a shard from another vault gives a GCM failure and reveals nothing", async () => {
    const one = await createVault(MSG);
    const two = await createVault("another creature");
    const key = rebuildKey(decodeShard(one.shards.a), decodeShard(two.shards.c));
    await expect(decryptSecret(one.vault, key)).rejects.toThrowError(
      "The parts don't fit. That shard belongs to another vault.",
    );
  });

  it("a shard of the wrong length is refused", () => {
    expect(() => rebuildKey({ x: 1, y: new Uint8Array(16) }, { x: 2, y: new Uint8Array(16) })).toThrow(CryptoError);
  });
});

describe("createVault", () => {
  it("makes shards A, B, C at x = 1, 2, 3 and keeps the plaintext out of the vault text", async () => {
    const { vault, shards } = await createVault(MSG);
    expect(Object.values(shards).map((s) => decodeShard(s).x)).toEqual([1, 2, 3]);
    expect(JSON.stringify({ vault, shards })).not.toContain(MSG);
  });
});
