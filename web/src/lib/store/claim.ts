// The heir's side: sign in, claim with card A + released shard C, or break the glass with card A + the sealed backup.
//
// Rules this file keeps (security-invariants.md, sections 1, 3, 4 and 6):
//   - the normal route needs the chain: it only asks for shard C when the last chain answer says RELEASED, the
//     chain is "ok", and the heir signed in with the account that accepted the invitation;
//   - an unreachable chain is never a release: the claim says "we won't guess" and points to break-glass;
//   - break-glass needs nothing from the chain or DeadBolt (it never touches `rt.connection`, `rt.clock` or `rt.write`);
//   - a retired card or backup says so plainly instead of a generic error;
//   - the key and the plaintext bytes are zeroed as soon as they have been used.
import { breakGlassOpened, openBackup } from "../crypto/backup";
import { COPY, CryptoError } from "../crypto/errors";
import { decodeShard, decryptSecret, encodeShard, rebuildKey } from "../crypto/vault";
import { dayStamp } from "../lifecycle";
import type { Outcome } from "./manage";
import { RETIRED_COPY, isRetiredShard } from "./retired";
import type { DeadBoltRuntime } from "./runtime";

const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });
const messageOf = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export const CLAIM_COPY = {
  noVault: "No vault on this device. Nothing to dig up.",
  noCard: "Paste your card (shard A) above first. The backup alone opens nothing.",
  unreachable:
    "Can't reach the chain right now, so shard C can't be requested. We won't guess. The break-glass route below works without the chain.",
  reading: "Still reading the chain. One moment.",
  locked: "Shard C is still locked. The owner may still be alive.",
  needSignIn: "Sign in as the heir first. The last piece only goes to their account.",
  neverAccepted: (heir: string) =>
    `${heir} never accepted the invitation, so the chain can't release the last piece to their account. Use the break-glass route below.`,
} as const;

/** What the reveal panel shows. `text` is the plaintext: keep it in component state only, never in storage. */
export interface Revealed {
  text: string;
  meta: string;
  note: string;
}

const decode = (bytes: Uint8Array): string => {
  try {
    return new TextDecoder().decode(bytes);
  } finally {
    bytes.fill(0);
  }
};

function chainBlock(rt: DeadBoltRuntime): { ok: false; message: string } | null {
  if (rt.connection.status === "unreachable") return fail(CLAIM_COPY.unreachable);
  if (rt.connection.status === "reading") return fail(CLAIM_COPY.reading);
  return null;
}

/**
 * "Sign in as the heir" (simulated Google). Only the account that accepted the invitation gets shard C, and
 * only once the chain has said the vault is released. A write, so it is refused while the chain isn't "ok".
 */
export async function heirSignIn(rt: DeadBoltRuntime): Promise<Outcome<string>> {
  const v = rt.vault;
  if (!v) return fail(CLAIM_COPY.noVault);
  const guard = rt.connection.guardWrite("the request");
  if (!guard.ok) return guard;
  if (!v.heir.accepted) return fail(CLAIM_COPY.neverAccepted(v.heirName));
  if (rt.display()?.state !== "RELEASED") return fail(CLAIM_COPY.locked);
  try {
    const res = await rt.write("the request", () => rt.clock.releasedShard(v.id));
    if (!res.ok) return res;
    if (res.value === null) return fail(CLAIM_COPY.locked);
    rt.heirSignedIn = true;
    rt.releasedC = res.value;
    const account = v.heir.account ?? `${v.heirName}'s account`;
    rt.log(`${v.heirName} signed in as ${account}. Shard C released to that account.`, "e");
    rt.save();
    rt.touch();
    return { ok: true, value: account };
  } catch (e) {
    return fail(messageOf(e, "The request wasn't sent. Nothing changed."));
  }
}

/** The normal route: card A + the shard C the chain released to the signed-in heir. */
export async function reanimate(rt: DeadBoltRuntime, cardText: string): Promise<Outcome<Revealed>> {
  const v = rt.vault;
  if (!v) return fail(CLAIM_COPY.noVault);
  if (await isRetiredShard(v, "cards", cardText)) return fail(RETIRED_COPY.card);
  const blocked = chainBlock(rt);
  if (blocked) return blocked;
  if (rt.display()?.state !== "RELEASED") return fail(CLAIM_COPY.locked);
  if (!rt.heirSignedIn || rt.releasedC === null) {
    return fail(v.heir.accepted ? CLAIM_COPY.needSignIn : CLAIM_COPY.neverAccepted(v.heirName));
  }
  try {
    const a = decodeShard(cardText);
    const c = decodeShard(rt.releasedC);
    const key = rebuildKey(a, c); // "You need two different shards."
    let plain: Uint8Array;
    try {
      plain = await decryptSecret({ iv: v.iv, ct: v.ciphertext }, key); // "The parts don't fit…"
    } finally {
      key.fill(0);
    }
    const text = decode(plain);
    rt.log(`${v.heirName} rebuilt the key from shards A + C.`, "e");
    rt.save();
    rt.touch();
    return {
      ok: true,
      value: {
        text,
        meta: `Left for ${v.heirName} · opened on ${dayStamp(v.born, rt.connection.seen)}`,
        note: "Rebuilt from shards A + C and decrypted in this browser. DeadBolt never saw this.",
      },
    };
  } catch (e) {
    return fail(messageOf(e, COPY.partsDontFit));
  }
}

/**
 * Break-glass: the heir's card + the owner's sealed backup + its password. Needs nothing from the chain or
 * DeadBolt, so it works while the chain is unreachable, and (by design, disclosed on the page) before release.
 */
export async function breakGlassOpen(
  rt: DeadBoltRuntime,
  cardText: string,
  sealedBackup: string,
  password: string,
): Promise<Outcome<Revealed>> {
  const v = rt.vault;
  if (!cardText.trim()) return fail(CLAIM_COPY.noCard);
  try {
    if (v && (await isRetiredShard(v, "cards", cardText))) return fail(RETIRED_COPY.card);
    const a = decodeShard(cardText); // "That doesn't look like a DeadBolt shard."
    const opened = await openBackup(sealedBackup, password); // not a backup / "Wrong password, or that backup…"
    if (v && (await isRetiredShard(v, "backups", encodeShard(opened.shard)))) return fail(RETIRED_COPY.backup);
    // A DBB2 backup carries its own locked copy of the vault. Only an older DBB1 needs the one on this device.
    if (!opened.vault && !v) return fail(CLAIM_COPY.noVault);
    const text = decode(await breakGlassOpened(a, opened, v ? { iv: v.iv, ct: v.ciphertext } : undefined));
    if (v) {
      rt.log(`${v.heirName} rebuilt the key from the heir's card and the sealed backup, without the chain (break-glass).`, "e");
      rt.save();
      rt.touch();
    }
    return {
      ok: true,
      value: {
        text,
        meta: v
          ? `Left for ${v.heirName} · opened by break-glass on ${dayStamp(v.born, rt.connection.seen)}`
          : "Opened by break-glass",
        note: "Rebuilt from the heir's card and the sealed backup, without the chain, and decrypted in this browser. DeadBolt never saw this.",
      },
    };
  } catch (e) {
    if (e instanceof CryptoError) return fail(e.message);
    return fail(messageOf(e, COPY.partsDontFit));
  }
}
