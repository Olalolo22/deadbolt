// Builds the vault record the Operating Table saves. Pure, so it can be tested.
// Shard B is deliberately not an input: it never goes into the saved vault.
import { randomBytes, toHex } from "../crypto/bytes";
import type { EncryptedVault } from "../crypto/vault";
import type { Channel, IntervalDays, Vault } from "./vaultStore";

export interface NewVaultInput {
  heirName: string;
  heirEmail: string;
  intervalDays: IntervalDays;
  channel: Channel;
  vault: EncryptedVault;
  owner: { account: string; address: string };
  /** Demo only: A for the heir's card, C for the simulated chain's lock. */
  shards: { a: string; c: string };
  /** From manageHashOf(shard B). */
  manageHash: string;
  born: number;
}

export function newVault(i: NewVaultInput): Vault {
  const heirName = i.heirName.trim();
  const log: Vault["log"] = [
    { t: i.born, kind: "v", msg: `Creature assembled. Heir: ${heirName}. Pulse every ${i.intervalDays} days via ${i.channel}.` },
    { t: i.born, kind: "", msg: "Key split 2-of-3: A → heir, B → owner, C → chain clock." },
    { t: i.born, kind: "", msg: `Only ${i.owner.account} can check in. DeadBolt covers the fees.` },
    { t: i.born, kind: "", msg: `Invitation link printed on ${heirName}'s card. DeadBolt never sees it.` },
  ];
  return {
    id: toHex(randomBytes(8)),
    heirName,
    heirEmail: i.heirEmail.trim(),
    intervalDays: i.intervalDays,
    channel: i.channel,
    iv: i.vault.iv,
    ciphertext: i.vault.ct,
    born: i.born,
    lastPulse: i.born,
    simNow: i.born,
    unseen: 0,
    owner: i.owner,
    heir: { accepted: false, account: null, address: null },
    manageHash: i.manageHash,
    inviteToken: toHex(randomBytes(16)),
    outbox: [],
    retired: { cards: [], backups: [], invites: [] },
    log,
    demoShards: { a: i.shards.a, c: i.shards.c },
  };
}
