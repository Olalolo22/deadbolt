// The vault: a random 256-bit key, AES-256-GCM, and the 2-of-3 split of the key.
// Shard A = heir's card, B = owner's sealed backup, C = the chain clock.
//
// Security invariants for this module (see .kiro/steering/security-invariants.md):
//  - nothing here touches the network, and nothing is ever logged;
//  - the unsplit key is zeroed as soon as it has been split.
import { CryptoError, COPY } from "./errors";
import { fromHex, randomBytes, toHex, utf8, type Bytes } from "./bytes";
import { combine, split, type Share } from "./shamir";

export const KEY_BYTES = 32;
export const IV_BYTES = 12;

/** The ciphertext half of a vault. Both fields are lowercase hex. `ct` ends with the 16-byte GCM tag. */
export interface EncryptedVault {
  iv: string;
  ct: string;
}

export interface CreatedVault {
  vault: EncryptedVault;
  /** "DB1-<x>-<hex>" strings. */
  shards: { a: string; b: string; c: string };
}

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new CryptoError("no-webcrypto", COPY.noWebCrypto);
  return s;
}

export function generateKey(): Bytes {
  return randomBytes(KEY_BYTES);
}

async function aesKey(key: Uint8Array, usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  if (key.length !== KEY_BYTES) throw new CryptoError("parts-dont-fit", COPY.partsDontFit);
  return subtle().importKey("raw", key as Bytes, "AES-GCM", false, [usage]);
}

export async function encryptSecret(plaintext: string | Uint8Array, key: Uint8Array): Promise<EncryptedVault> {
  return encryptSecretWithIv(plaintext, key, randomBytes(IV_BYTES));
}

/**
 * Same as encryptSecret with a caller-chosen IV. Exists so tests can compare bytes
 * with the Python engine. Never call it with an IV you have used before under one key.
 */
export async function encryptSecretWithIv(
  plaintext: string | Uint8Array,
  key: Uint8Array,
  iv: Uint8Array,
): Promise<EncryptedVault> {
  const data = typeof plaintext === "string" ? utf8(plaintext) : (plaintext as Bytes);
  const ct = new Uint8Array(
    await subtle().encrypt({ name: "AES-GCM", iv: iv as Bytes }, await aesKey(key, "encrypt"), data),
  );
  return { iv: toHex(iv), ct: toHex(ct) };
}

/** Throws "The parts don't fit…" when the key is wrong or the ciphertext was changed. */
export async function decryptSecret(vault: EncryptedVault, key: Uint8Array): Promise<Bytes> {
  try {
    const plain = await subtle().decrypt(
      { name: "AES-GCM", iv: fromHex(vault.iv) },
      await aesKey(key, "decrypt"),
      fromHex(vault.ct),
    );
    return new Uint8Array(plain);
  } catch (e) {
    if (e instanceof CryptoError && e.code === "no-webcrypto") throw e;
    throw new CryptoError("parts-dont-fit", COPY.partsDontFit);
  }
}

// ---- shards: "DB1-<x>-<hex>" ----

export function encodeShard(s: Share): string {
  return `DB1-${s.x}-${toHex(s.y)}`;
}

export function decodeShard(text: string): Share {
  const m = /^DB1-(\d{1,3})-((?:[0-9a-f]{2})+)$/i.exec(text.trim());
  const x = m ? Number(m[1]) : 0;
  if (!m || x < 1 || x > 255) throw new CryptoError("bad-shard", COPY.badShard);
  return { x, y: fromHex(m[2]!) };
}

/** Two different shards in, the 32-byte key out. */
export function rebuildKey(a: Share, b: Share): Bytes {
  if (a.x === b.x) throw new CryptoError("same-shard", COPY.sameShard);
  const key = combine([a, b]);
  if (key.length !== KEY_BYTES) throw new CryptoError("parts-dont-fit", COPY.partsDontFit);
  return key;
}

/**
 * Throw the switch: encrypt, split, and forget the key. The plaintext is not retained
 * (the caller clears its own input). Shards are x = 1 (A), 2 (B), 3 (C).
 */
export async function createVault(plaintext: string): Promise<CreatedVault> {
  const key = generateKey();
  try {
    const vault = await encryptSecret(plaintext, key);
    const [a, b, c] = split(key, 3, 2) as [Share, Share, Share];
    return { vault, shards: { a: encodeShard(a), b: encodeShard(b), c: encodeShard(c) } };
  } finally {
    key.fill(0);
  }
}
