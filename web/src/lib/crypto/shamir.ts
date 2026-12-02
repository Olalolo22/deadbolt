// Shamir's Secret Sharing over GF(2^8), the AES field (polynomial 0x11b, generator 3).
// Ported from docs/prototype/shamir.js. The Python engine uses the same field, so
// shares are interchangeable (tests/vectors/crypto.json proves it).
import { CryptoError, COPY } from "./errors";
import { randomBytes, type Bytes } from "./bytes";

export interface Share {
  /** x-coordinate, 1..255. 0 is the secret itself and is never a valid share. */
  x: number;
  y: Bytes;
}

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x ^= (x << 1) ^ (x & 0x80 ? 0x11b : 0); // multiply by 3
    x &= 0xff;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
})();

const mul = (a: number, b: number): number =>
  a === 0 || b === 0 ? 0 : EXP[LOG[a]! + LOG[b]!]!;

const div = (a: number, b: number): number => {
  if (b === 0) throw new Error("division by zero");
  return a === 0 ? 0 : EXP[(LOG[a]! + 255 - LOG[b]!) % 255]!;
};

/** Split `secret` into `n` shares with threshold `k`. Shares have x = 1..n. */
export function split(secret: Uint8Array, n = 3, k = 2): Share[] {
  if (!Number.isInteger(n) || !Number.isInteger(k) || k < 2 || k > n || n > 255) {
    throw new Error("bad threshold");
  }
  if (secret.length === 0) throw new Error("empty secret");

  const shares: Share[] = Array.from({ length: n }, (_, i) => ({
    x: i + 1,
    y: new Uint8Array(secret.length),
  }));
  for (let b = 0; b < secret.length; b++) {
    const coeffs = randomBytes(k - 1);
    for (const s of shares) {
      // Horner: f(x) = secret + c1·x + c2·x² + …
      let acc = 0;
      for (let c = coeffs.length - 1; c >= 0; c--) acc = mul(acc, s.x) ^ coeffs[c]!;
      s.y[b] = mul(acc, s.x) ^ secret[b]!;
    }
  }
  return shares;
}

/** Rebuild the secret from at least two shares by Lagrange interpolation at x = 0. */
export function combine(shares: readonly Share[]): Bytes {
  if (shares.length < 2) throw new CryptoError("same-shard", COPY.sameShard);
  const xs = new Set(shares.map((s) => s.x));
  if (xs.size !== shares.length) throw new CryptoError("same-shard", COPY.sameShard);

  const len = shares[0]!.y.length;
  if (shares.some((s) => s.y.length !== len || s.x < 1 || s.x > 255)) {
    throw new CryptoError("parts-dont-fit", COPY.partsDontFit);
  }

  const out = new Uint8Array(len);
  for (let b = 0; b < len; b++) {
    let acc = 0;
    for (let i = 0; i < shares.length; i++) {
      let num = 1;
      let den = 1;
      for (let j = 0; j < shares.length; j++) {
        if (i === j) continue;
        num = mul(num, shares[j]!.x);
        den = mul(den, shares[i]!.x ^ shares[j]!.x);
      }
      acc ^= mul(shares[i]!.y[b]!, div(num, den));
    }
    out[b] = acc;
  }
  return out;
}
