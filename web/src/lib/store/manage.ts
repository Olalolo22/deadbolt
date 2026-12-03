// Everything the owner does to a live vault: check in, change the interval, seal again (new heir or new
// contents) and destroy. Every change is signed by the owner, so it also counts as a check-in.
//
// Rules this file keeps (security-invariants.md, sections 4 and 5):
//   - every write goes through the chain guard: not "ok" means "wasn't sent, nothing changed";
//   - checking in and changing the interval need only the owner's signature;
//   - changing the heir or contents, and destroying, ALSO need proof of the sealed backup;
//   - a reseal makes a new key, retires the old card, backup and invitation, and the old pieces open nothing.
import { randomBytes, toHex } from "../crypto/bytes";
import { CryptoError } from "../crypto/errors";
import { manageHashOf, proveOwner, sha256Hex } from "../crypto/proof";
import { createVault } from "../crypto/vault";
import { DAY } from "../lifecycle";
import { DeadBoltRuntime } from "./runtime";
import type { IntervalDays } from "./vaultStore";

export type Outcome<T = void> = { ok: true; value: T } | { ok: false; message: string };
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });

export const MANAGE_COPY = {
  noVault: "No vault on this device. Nothing to change.",
  released: (heir: string) => `Too late to change anything: the vault has already opened for ${heir}.`,
  noName: "Name your heir. Even if it's the same person.",
  badEmail: "That email looks cursed. Check the spelling.",
  noSecret:
    "Paste what you sealed before, or write it fresh. DeadBolt never kept a copy, so it can't fill this in for you.",
  sealFailed: "Sealing failed. This browser might be too old for it.",
} as const;

const ownerName = (rt: DeadBoltRuntime) => (rt.vault?.owner ? rt.vault.owner.account : "the owner");
const messageOf = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

function signedChange(rt: DeadBoltRuntime, msg: string, lastPulse: number) {
  const v = rt.vault!;
  v.lastPulse = lastPulse;
  rt.connection.observe(lastPulse);
  rt.log(`${msg} Signed by ${ownerName(rt)}, so it also counts as a check-in.`, "v");
  rt.save();
  rt.touch();
}

/** "I'm alive." Signed by the owner; DeadBolt (or the owner's own wallet) only pays the fee. */
export async function checkIn(rt: DeadBoltRuntime, via: "sponsored" | "wallet" = "sponsored"): Promise<Outcome> {
  const v = rt.vault;
  if (!v) return fail(MANAGE_COPY.noVault);
  if (rt.display()?.state === "RELEASED") return fail("Too late: shard C is public. A check-in can't undo a release.");
  try {
    const res = await rt.write("your check-in", () => rt.clock.recordPulse(v.id));
    if (!res.ok) return res;
    const who = ownerName(rt);
    v.lastPulse = res.value.lastPulse;
    rt.connection.observe(res.value.lastPulse);
    rt.log(
      via === "wallet"
        ? `Check-in signed by ${who} from their own wallet. They paid the fee.`
        : `Check-in signed by ${who}. Fee covered by DeadBolt.`,
      "v",
    );
    rt.save();
    rt.touch();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(messageOf(e, "The check-in wasn't sent. Nothing changed."));
  }
}

/** Needs only the owner's signature (a stolen sign-in can at worst delay a release). */
export async function changeInterval(rt: DeadBoltRuntime, days: IntervalDays): Promise<Outcome> {
  const v = rt.vault;
  if (!v) return fail(MANAGE_COPY.noVault);
  if (rt.display()?.state === "RELEASED") return fail(MANAGE_COPY.released(v.heirName));
  if (days === v.intervalDays) return { ok: true, value: undefined };
  const was = v.intervalDays;
  try {
    const res = await rt.write("the change", () => rt.clock.setCheckInInterval(v.id, days * DAY));
    if (!res.ok) return res;
    v.intervalDays = days;
    signedChange(rt, `Check-in interval changed from every ${was} days to every ${days}.`, res.value.lastPulse);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(messageOf(e, "The change wasn't sent. Nothing changed."));
  }
}

export interface ResealInput {
  heirName: string;
  heirEmail: string;
  secret: string;
  sealedBackup: string;
  password: string;
}

/**
 * Seal again: new key, new pieces, new invitation. DeadBolt kept no copy, so the owner re-enters the contents.
 * On success the new pieces wait in `rt.keepsakes` for the owner to print and save.
 */
export async function reseal(rt: DeadBoltRuntime, input: ResealInput): Promise<Outcome> {
  const v = rt.vault;
  if (!v) return fail(MANAGE_COPY.noVault);
  if (rt.display()?.state === "RELEASED") return fail(MANAGE_COPY.released(v.heirName));
  const guard = rt.connection.guardWrite("the new seal");
  if (!guard.ok) return guard;

  const name = input.heirName.trim();
  const email = input.heirEmail.trim();
  if (!name) return fail(MANAGE_COPY.noName);
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail(MANAGE_COPY.badEmail);
  if (!input.secret.trim()) return fail(MANAGE_COPY.noSecret);

  try {
    // "Prove it's you": the sealed backup and its password, on top of the owner's signature
    const oldShardB = await proveOwner(v, input.sealedBackup, input.password);

    const created = await createVault(input.secret); // new key, new pieces; the key is zeroed inside
    const manageHash = await manageHashOf(created.shards.b);
    const oldCard = v.demoShards ? await sha256Hex(v.demoShards.a) : null;
    const oldBackup = await sha256Hex(oldShardB);
    const oldHeir = v.heirName;
    const oldToken = v.inviteToken;
    const sameHeir = email.toLowerCase() === (v.heirEmail ?? "").toLowerCase();
    const newToken = toHex(randomBytes(16));

    const res = await rt.write("the new seal", () => rt.clock.reseal(v.id, created.shards.c));
    if (!res.ok) return res;

    // the chain now holds only the new piece; retire the old ones and install the new vault
    if (oldCard) v.retired.cards.push(oldCard);
    v.retired.backups.push(oldBackup);
    v.retired.invites.push(oldToken);
    Object.assign(v, {
      heirName: name,
      heirEmail: email,
      iv: created.vault.iv,
      ciphertext: created.vault.ct,
      demoShards: { a: created.shards.a, c: created.shards.c },
      manageHash,
      inviteToken: newToken,
      heir: sameHeir ? v.heir : { accepted: false, account: null, address: null },
    });
    rt.lastSealedBackup = null;
    rt.forgetHeirSession();
    rt.keepsakes = {
      shardA: created.shards.a,
      shardB: created.shards.b,
      vault: created.vault,
      heirName: name,
      inviteToken: newToken,
      caption: `Sealed again for ${name}. Print the new card and save a new backup. The old ones open nothing now.`,
    };
    signedChange(
      rt,
      sameHeir
        ? `Vault sealed again for ${name}: new key, new pieces. The old card, the old backup and the old invitation open nothing now.`
        : `Heir changed from ${oldHeir} to ${name}. Vault sealed again: ${oldHeir}'s card, the old backup and the old invitation open nothing now.`,
      res.value.lastPulse,
    );
    if (!sameHeir) rt.log(`${name} needs to accept their new card before the chain can release anything to them.`, "r");
    rt.touch();
    return { ok: true, value: undefined };
  } catch (e) {
    if (e instanceof CryptoError || e instanceof Error) return fail(messageOf(e, MANAGE_COPY.sealFailed));
    return fail(MANAGE_COPY.sealFailed);
  }
}

/** Delete the vault and its locked piece. Also available after release. Needs the sealed backup. */
export async function destroyVault(rt: DeadBoltRuntime, sealedBackup: string, password: string): Promise<Outcome> {
  const v = rt.vault;
  if (!v) return fail(MANAGE_COPY.noVault);
  const guard = rt.connection.guardWrite("the delete");
  if (!guard.ok) return guard;
  try {
    await proveOwner(v, sealedBackup, password);
    const res = await rt.write("the delete", () => rt.clock.destroy(v.id));
    if (!res.ok) return res;
    rt.clearVault();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(messageOf(e, "The delete wasn't sent. Nothing changed."));
  }
}
