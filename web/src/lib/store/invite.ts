// The heir's invitation page (/invite): which letter to show, and "Accept with Google" (simulated).
// The code comes from the link's fragment, so DeadBolt's servers never receive it (requirement 5b.1).
import { randomBytes, toHex } from "../crypto/bytes";
import type { Outcome } from "./manage";
import { RETIRED_COPY, isRetiredInvite } from "./retired";
import type { DeadBoltRuntime } from "./runtime";
import type { Vault } from "./vaultStore";

export type InviteKind = "none" | "withdrawn" | "incomplete" | "valid";

/** none: no vault here. withdrawn: the owner sealed again, so this code is retired. incomplete: no or wrong code. */
export function inviteKind(vault: Vault | null, token: string): InviteKind {
  if (!vault) return "none";
  if (token && token === vault.inviteToken) return "valid";
  if (token && isRetiredInvite(vault, token)) return "withdrawn";
  return "incomplete";
}

/** Accepting is a write: refused while the chain isn't "ok" ("wasn't sent, nothing changed"). */
export async function acceptInvite(rt: DeadBoltRuntime, token: string): Promise<Outcome<string>> {
  const v = rt.vault;
  if (!v) return { ok: false, message: "No vault on this device. There's no invitation to accept." };
  const kind = inviteKind(v, token);
  if (kind === "withdrawn") return { ok: false, message: RETIRED_COPY.invite };
  if (kind !== "valid") return { ok: false, message: "This link is missing its code. Open the exact link printed on your card." };
  const guard = rt.connection.guardWrite("your acceptance");
  if (!guard.ok) return guard;
  if (v.heir.accepted) return { ok: true, value: v.heir.account ?? "" };
  const account = v.heirEmail ?? `${v.heirName}'s account`;
  v.heir = { accepted: true, account, address: "0x" + toHex(randomBytes(32)) };
  rt.log(`${v.heirName} accepted as ${account}. The last piece can only be released to that account.`, "v");
  rt.save();
  rt.touch();
  return { ok: true, value: account };
}
