// The sealed backup: shard B plus a copy of the encrypted vault, locked with the
// owner's password. Format (design.md, "Sealed backup format"):
//
//   DBB2-<salt 16 bytes hex>-<iv 12 bytes hex>-<AES-256-GCM ciphertext hex>
//   plaintext = JSON { b: "DB1-2-…", iv, ct }
//
// DBB1 (shard B only, a bare "DB1-…" string inside) is still read. The key comes
// from PBKDF2-HMAC-SHA256 at 600,000 iterations (prototype; production uses Argon2id).
// The password is never stored or sent anywhere.
import { CryptoError, COPY } from "./errors";
import { fromHex, randomBytes, toHex, utf8, type Bytes } from "./bytes";
import {
  decodeShard,
  decryptSecret,
  rebuildKey,
  type EncryptedVault,
} from "./vault";
import type { Share } from "./shamir";

export const KDF_ITERATIONS = 600_000;
export const SALT_BYTES = 16;
export const BACKUP_IV_BYTES = 12;
export const MIN_PASSWORD_LENGTH = 10;

export interface OpenedBackup {
  version: 1 | 2;
  shard: Share;
  /** The vault copy inside a DBB2 backup. Null for DBB1. */
  vault: EncryptedVault | null;
}

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new CryptoError("no-webcrypto", COPY.noWebCrypto);
  return s;
}

async function passwordKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", utf8(password), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as Bytes, iterations: KDF_ITERATIONS },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** "At least 10 characters, typed twice." Returns the message to show, or null if fine. */
export function checkPassword(password: string, again: string): string | null {
  if ([...password].length < MIN_PASSWORD_LENGTH) return COPY.weakPassword;
  if (password !== again) return "The two passwords don't match.";
  return null;
}

export async function sealBackup(
  input: { shardB: string; vault: EncryptedVault },
  password: string,
): Promise<string> {
  if ([...password].length < MIN_PASSWORD_LENGTH) throw new CryptoError("weak-password", COPY.weakPassword);
  decodeShard(input.shardB); // refuse to seal something that isn't a shard

  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(BACKUP_IV_BYTES);
  const payload = JSON.stringify({ b: input.shardB, iv: input.vault.iv, ct: input.vault.ct });
  const ct = new Uint8Array(
    await subtle().encrypt({ name: "AES-GCM", iv }, await passwordKey(password, salt), utf8(payload)),
  );
  return `DBB2-${toHex(salt)}-${toHex(iv)}-${toHex(ct)}`;
}

export async function openBackup(sealed: string, password: string): Promise<OpenedBackup> {
  const m = /^DBB([12])-([0-9a-f]{32})-([0-9a-f]{24})-((?:[0-9a-f]{2}){17,})$/i.exec(sealed.trim());
  if (!m) throw new CryptoError("bad-backup", COPY.badBackup);
  const version = m[1] === "1" ? 1 : 2;

  let text: string;
  try {
    const key = await passwordKey(password, fromHex(m[2]!));
    const plain = await subtle().decrypt({ name: "AES-GCM", iv: fromHex(m[3]!) }, key, fromHex(m[4]!));
    text = new TextDecoder().decode(plain);
  } catch (e) {
    if (e instanceof CryptoError && e.code === "no-webcrypto") throw e;
    throw new CryptoError("wrong-password", COPY.wrongPassword);
  }

  // The tag matched, so the text is what the owner sealed. A bad shape means a damaged file.
  try {
    if (version === 1) return { version, shard: decodeShard(text), vault: null };
    const o = JSON.parse(text) as { b?: unknown; iv?: unknown; ct?: unknown };
    if (typeof o.b !== "string" || typeof o.iv !== "string" || typeof o.ct !== "string") throw new Error();
    if (!/^[0-9a-f]{24}$/i.test(o.iv) || !/^(?:[0-9a-f]{2}){16,}$/i.test(o.ct)) throw new Error();
    return { version, shard: decodeShard(o.b), vault: { iv: o.iv.toLowerCase(), ct: o.ct.toLowerCase() } };
  } catch {
    throw new CryptoError("bad-backup", COPY.badBackup);
  }
}

/**
 * The second half of break-glass, for callers that open the backup themselves (the claim page checks for a
 * retired backup in between). Card A + an opened backup. A DBB1 backup carries no vault copy, so the caller
 * may pass `fallbackVault`. A card or backup from another vault reveals nothing and gives the 5a.5 message.
 */
export async function breakGlassOpened(a: Share, opened: OpenedBackup, fallbackVault?: EncryptedVault): Promise<Bytes> {
  const vault = opened.vault ?? fallbackVault;
  if (!vault) throw new CryptoError("bad-backup", COPY.badBackup);
  const key = rebuildKey(a, opened.shard);
  try {
    return await decryptSecret(vault, key);
  } catch (e) {
    if (e instanceof CryptoError && e.code === "parts-dont-fit") {
      throw new CryptoError("wrong-password", COPY.wrongPassword);
    }
    throw e;
  } finally {
    key.fill(0);
  }
}

/**
 * Break-glass: heir's card (A) + sealed backup (B) + password. No chain, no DeadBolt.
 * A DBB1 backup carries no vault copy, so the caller must pass `fallbackVault`.
 * Returns the plaintext bytes. Wrong password, or a card/backup from different vaults,
 * reveals nothing and gives the 5a.5 message.
 */
export async function breakGlass(
  cardA: string,
  sealed: string,
  password: string,
  fallbackVault?: EncryptedVault,
): Promise<Bytes> {
  const a = decodeShard(cardA);
  const opened = await openBackup(sealed, password);
  return breakGlassOpened(a, opened, fallbackVault);
}
