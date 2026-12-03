// After a reseal the old card (A), the old backup (B) and the old invitation open nothing. The vault keeps
// SHA-256 fingerprints of the retired pieces (never the pieces) so Claim, break-glass and /invite can say so plainly.
import { sha256Hex } from "../crypto/proof";
import { decodeShard, encodeShard } from "../crypto/vault";
import type { Vault } from "./vaultStore";

export const RETIRED_COPY = {
  card: "That card was retired when the owner sealed the vault again. It doesn't open anything any more.",
  backup: "That backup was retired when the owner sealed the vault again. It belongs to the old version and opens nothing now.",
  invite: "This invitation is no longer active.",
} as const;

/** True if `raw` is a shard that this vault has retired. Anything that isn't a shard is simply "not retired". */
export async function isRetiredShard(vault: Vault, kind: "cards" | "backups", raw: string): Promise<boolean> {
  if (!raw.trim()) return false;
  let normal: string;
  try {
    normal = encodeShard(decodeShard(raw));
  } catch {
    return false;
  }
  return vault.retired[kind].includes(await sha256Hex(normal));
}

export const isRetiredInvite = (vault: Vault, token: string): boolean => vault.retired.invites.includes(token);
