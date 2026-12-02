import { describe, expect, it } from "vitest";
import { combine, split } from "./shamir";
import { randomBytes, toHex } from "./bytes";
import { CryptoError } from "./errors";

describe("shamir 2-of-3 over GF(2^8)", () => {
  it("rebuilds 200 random 32-byte keys from every pair, in either order", () => {
    for (let i = 0; i < 200; i++) {
      const key = randomBytes(32);
      const [a, b, c] = split(key, 3, 2);
      for (const pair of [[a, b], [b, a], [a, c], [c, a], [b, c], [c, b]] as const) {
        expect(toHex(combine([pair[0]!, pair[1]!]))).toBe(toHex(key));
      }
      expect(toHex(combine([a!, b!, c!]))).toBe(toHex(key));
    }
  });

  it("a single share is never the key, and has the key's length", () => {
    for (let i = 0; i < 200; i++) {
      const key = randomBytes(32);
      for (const s of split(key, 3, 2)) {
        expect(s.y.length).toBe(32);
        expect(toHex(s.y)).not.toBe(toHex(key));
      }
    }
  });

  it("gives shares x = 1, 2, 3 and never x = 0", () => {
    expect(split(randomBytes(32)).map((s) => s.x)).toEqual([1, 2, 3]);
  });

  it("a single share leaks nothing: the same byte splits to many different share bytes", () => {
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) seen.add(split(new Uint8Array([0x42]))[0]!.y[0]!);
    expect(seen.size).toBeGreaterThan(100);
  });

  it("rejects two copies of the same shard", () => {
    const [a] = split(randomBytes(32));
    expect(() => combine([a!, a!])).toThrowError("You need two different shards.");
    try { combine([a!, { ...a!, y: new Uint8Array(a!.y) }]); } catch (e) {
      expect((e as CryptoError).code).toBe("same-shard");
    }
  });

  it("rejects fewer than two shares and mismatched lengths", () => {
    const [a, b] = split(randomBytes(32));
    expect(() => combine([a!])).toThrow(CryptoError);
    expect(() => combine([a!, { x: b!.x, y: b!.y.slice(0, 16) }])).toThrow(CryptoError);
  });

  it("rejects bad parameters and an empty secret", () => {
    const s = randomBytes(8);
    expect(() => split(s, 3, 1)).toThrow();
    expect(() => split(s, 2, 3)).toThrow();
    expect(() => split(s, 256, 2)).toThrow();
    expect(() => split(new Uint8Array(0))).toThrow();
  });

  it("a wrong pair of shares rebuilds something that is not the key", () => {
    const [a] = split(randomBytes(32));
    const [, b2] = split(randomBytes(32));
    expect(toHex(combine([a!, b2!]))).not.toBe(toHex(randomBytes(32)));
  });
});
