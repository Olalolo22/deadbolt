// Cross-checks the TypeScript crypto against the Python engine's output
// (tests/vectors/crypto.json, written by scripts/export_vectors.py).
// If this fails, change the TypeScript or the test. Never edit the engine to suit it.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { combine } from "./shamir";
import { decodeShard, decryptSecret, encodeShard, encryptSecretWithIv } from "./vault";
import { fromHex, toHex } from "./bytes";

interface Vector {
  id: number;
  key_hex: string;
  shares: { x: number; y_hex: string }[];
  message_utf8: string;
  iv_hex: string;
  ciphertext_hex: string;
}

const file = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../../tests/vectors/crypto.json", import.meta.url)), "utf8"),
) as { vectors: Vector[] };

const shares = (v: Vector) => v.shares.map((s) => ({ x: s.x, y: fromHex(s.y_hex) }));

describe("Python crypto vectors", () => {
  it("has the 20 vectors the exporter promises", () => {
    expect(file.vectors).toHaveLength(20);
  });

  it.each(file.vectors.map((v) => [v.id, v] as const))("vector %i: every pair of Python shares combines to the key", (_id, v) => {
    const [a, b, c] = shares(v) as [ReturnType<typeof shares>[0], ReturnType<typeof shares>[0], ReturnType<typeof shares>[0]];
    expect(v.shares.map((s) => s.x)).toEqual([1, 2, 3]);
    for (const pair of [[a, b], [b, a], [a, c], [c, a], [b, c], [c, b]]) {
      expect(toHex(combine(pair as [typeof a, typeof b]))).toBe(v.key_hex);
    }
  });

  it.each(file.vectors.map((v) => [v.id, v] as const))("vector %i: the Python ciphertext decrypts with the key and with A + C", async (_id, v) => {
    const vault = { iv: v.iv_hex, ct: v.ciphertext_hex };
    expect(new TextDecoder().decode(await decryptSecret(vault, fromHex(v.key_hex)))).toBe(v.message_utf8);
    const [a, , c] = shares(v);
    const key = combine([a!, c!]);
    expect(new TextDecoder().decode(await decryptSecret(vault, key))).toBe(v.message_utf8);
  });

  it.each(file.vectors.map((v) => [v.id, v] as const))("vector %i: TypeScript AES-GCM gives the same bytes as Python", async (_id, v) => {
    const mine = await encryptSecretWithIv(v.message_utf8, fromHex(v.key_hex), fromHex(v.iv_hex));
    expect(mine.ct).toBe(v.ciphertext_hex); // ciphertext || 16-byte tag, no associated data
  });

  it.each(file.vectors.map((v) => [v.id, v] as const))("vector %i: Python shares survive DB1- encoding", (_id, v) => {
    for (const s of shares(v)) {
      const back = decodeShard(encodeShard(s));
      expect(back.x).toBe(s.x);
      expect(toHex(back.y)).toBe(toHex(s.y));
    }
  });
});
