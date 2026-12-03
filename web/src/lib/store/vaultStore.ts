// Demo-mode persistence. The vault lives in localStorage, every access behind try/catch
// (private mode, quota, disabled storage and corrupt JSON must never break the page).
// Demo only: demoShards sit here on this device and are never sent anywhere.
import { randomBytes, toHex } from "../crypto/bytes";

export const STORE_KEY = "deadbolt.vault.v1";

export type Channel = "Email" | "Telegram" | "SMS";
export type IntervalDays = 7 | 30 | 90;

export interface LogEntry {
  t: number;
  msg: string;
  kind: "v" | "r" | "e" | "";
}

export interface Vault {
  id: string;
  heirName: string;
  heirEmail?: string;
  intervalDays: IntervalDays;
  channel: Channel;
  iv: string; // hex
  ciphertext: string; // hex
  born: number; // ms
  lastPulse: number; // ms
  /** The chain time we last read. All state is derived from this. */
  simNow: number;
  /** Chain time that passed while we couldn't read the chain. Caught up on the next good read. */
  unseen: number;
  owner: { account: string; address: string } | null;
  heir: { accepted: boolean; account: string | null; address: string | null };
  inviteToken: string;
  /**
   * SHA-256(SHA-256(shard B)). Lets the owner prove they hold the sealed backup (reseal, destroy) without
   * the vault ever keeping shard B. Empty on a save made before this existed: such a vault can't prove it.
   */
  manageHash: string;
  outbox: Record<string, unknown>[];
  retired: { cards: string[]; backups: string[]; invites: string[] };
  log: LogEntry[];
  /**
   * Demo only, never sent anywhere: the heir's card (A) and the simulated chain's locked piece (C),
   * so a reload can re-lock C and the demo claim can run. Shard B is NEVER stored here: it only
   * leaves memory inside the password-sealed backup (security-invariants.md, section 1).
   */
  demoShards?: { a: string; c: string };
}

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** localStorage, or null when the browser won't give it to us. */
export function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const str = (x: unknown): x is string => typeof x === "string";
const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter(str) : []);

/**
 * Validate what came out of storage and fill in what older saves lack (the same migrations as
 * docs/prototype/app.js: heir, inviteToken, outbox, retired, unseen). Returns null if it isn't a usable vault.
 */
export function migrateVault(raw: unknown): Vault | null {
  if (!isObj(raw)) return null;

  // the prototype's field names
  const intervalDays = raw.intervalDays ?? raw.interval;
  const ciphertext = raw.ciphertext ?? raw.ct;
  const demoShards = raw.demoShards ?? raw.shards;

  if (!str(raw.heirName) || !str(raw.iv) || !str(ciphertext)) return null;
  if (intervalDays !== 7 && intervalDays !== 30 && intervalDays !== 90) return null;
  if (raw.channel !== "Email" && raw.channel !== "Telegram" && raw.channel !== "SMS") return null;
  if (!num(raw.born) || !num(raw.lastPulse) || !num(raw.simNow)) return null;

  const heir = isObj(raw.heir) ? raw.heir : {};
  const retired = isObj(raw.retired) ? raw.retired : {};
  const owner = isObj(raw.owner) && str(raw.owner.account) && str(raw.owner.address) ? raw.owner : null;
  const shards =
    // an older save may carry b as well; it is dropped on purpose
    isObj(demoShards) && str(demoShards.a) && str(demoShards.c)
      ? { a: demoShards.a, c: demoShards.c }
      : undefined;

  return {
    id: str(raw.id) && raw.id ? raw.id : toHex(randomBytes(8)),
    heirName: raw.heirName,
    ...(str(raw.heirEmail) ? { heirEmail: raw.heirEmail } : {}),
    intervalDays,
    channel: raw.channel,
    iv: raw.iv,
    ciphertext,
    born: raw.born,
    lastPulse: raw.lastPulse,
    simNow: raw.simNow,
    unseen: num(raw.unseen) && raw.unseen > 0 ? raw.unseen : 0,
    owner: owner ? { account: owner.account as string, address: owner.address as string } : null,
    heir: {
      accepted: heir.accepted === true,
      account: str(heir.account) ? heir.account : null,
      address: str(heir.address) ? heir.address : null,
    },
    manageHash: str(raw.manageHash) ? raw.manageHash : "",
    inviteToken: str(raw.inviteToken) && raw.inviteToken ? raw.inviteToken : toHex(randomBytes(16)),
    outbox: Array.isArray(raw.outbox) ? raw.outbox.filter(isObj) : [],
    retired: { cards: strs(retired.cards), backups: strs(retired.backups), invites: strs(retired.invites) },
    log: Array.isArray(raw.log)
      ? raw.log.filter(
          (e): e is LogEntry => isObj(e) && num(e.t) && str(e.msg) && (e.kind === "v" || e.kind === "r" || e.kind === "e" || e.kind === ""),
        )
      : [],
    ...(shards ? { demoShards: shards } : {}),
  };
}

export function loadVault(storage: StorageLike | null = defaultStorage()): Vault | null {
  try {
    const text = storage?.getItem(STORE_KEY);
    return text ? migrateVault(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

/** Returns false if the write failed (the caller may tell the owner nothing was saved). */
export function saveVault(vault: Vault, storage: StorageLike | null = defaultStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(STORE_KEY, JSON.stringify(vault));
    return true;
  } catch {
    return false;
  }
}

/** Only for an explicit delete (destroy, start over). Never called because a load failed. */
export function clearVault(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem(STORE_KEY);
  } catch {
    /* nothing to do */
  }
}
