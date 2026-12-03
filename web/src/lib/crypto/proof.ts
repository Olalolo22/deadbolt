// "Prove it's you": changing the heir or the contents, and destroying a vault, need proof of the sealed
// backup (backup + password) on top of the owner's signature, so a stolen sign-in can only delay a release.
// (security-invariants.md, section 5; design.md "Managing a vault".)
//
//   proof       = SHA-256(shard B)            only someone who can open the sealed backup can compute it
//   manage_hash = SHA-256(proof)              stored with the vault, set at create and at every reseal
//
// In this demo the check runs in the browser against the saved manage_hash. In the real build the chain does.
import { openBackup } from "./backup";
import { CryptoError } from "./errors";
import { fromHex, toHex, utf8 } from "./bytes";
import { encodeShard } from "./vault";

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new CryptoError("no-webcrypto", "This browser is too old for WebCrypto.");
  return new Uint8Array(await s.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
}

export async function sha256Hex(text: string): Promise<string> {
  return toHex(await sha256(utf8(text)));
}

/** The value stored with the vault. Reveals nothing about shard B. */
export async function manageHashOf(shardB: string): Promise<string> {
  return toHex(await sha256(await sha256(utf8(shardB))));
}

export const PROOF_COPY = {
  noBackup: "Paste your sealed backup first. Your Google sign-in alone can't do this, on purpose.",
  noPassword: "Type your backup password too.",
  otherVault: "That backup belongs to another vault, or to an older version of this one.",
} as const;

/**
 * Opens the sealed backup and checks it is the one for this vault. Resolves to shard B ("DB1-2-…")
 * so the caller can retire it after a reseal; the caller must not store it.
 * Throws an Error whose message is the exact copy to show.
 */
export async function proveOwner(vault: { manageHash: string }, sealed: string, password: string): Promise<string> {
  if (!sealed.trim()) throw new Error(PROOF_COPY.noBackup);
  if (!password) throw new Error(PROOF_COPY.noPassword);
  const opened = await openBackup(sealed, password); // CryptoError with the 5a.5 copy on a wrong password
  const shardB = encodeShard(opened.shard);
  if (!vault.manageHash || (await manageHashOf(shardB)) !== vault.manageHash) throw new Error(PROOF_COPY.otherVault);
  return shardB;
}

export { fromHex };
