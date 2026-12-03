// Pure helpers for the keepsakes: the heir's card links and the sealed backup file.
export const BACKUP_FILENAME = "deadbolt-sealed-backup.txt";

/**
 * The invitation link printed on the heir's card. The code lives in the fragment (#t=…), which browsers never
 * send to a server, so DeadBolt never sees it (requirement 5b.1). A query string (?t=…) would be sent.
 */
export const inviteUrl = (origin: string, token: string): string => `${origin}/invite#t=${encodeURIComponent(token)}`;

/** Read the code back out of `location.hash`. "" when there is none. */
export function inviteTokenFromHash(hash: string): string {
  const m = /^#?(?:.*&)?t=([^&]*)/.exec(hash);
  if (!m) return "";
  try {
    return decodeURIComponent(m[1]!);
  } catch {
    return "";
  }
}
export const claimUrl = (origin: string): string => `${origin}/claim`;

/** The text of the downloaded backup file. `sealed` is the DBB2 string; nothing else secret goes in. */
export function backupFileText(sealed: string): string {
  return [
    "DeadBolt sealed backup (shard B)",
    "",
    "This piece is locked with a password only the owner knows. On its own it opens nothing.",
    "It also carries a locked copy of the vault. So with the heir's card AND the password, it opens the vault even if the chain and DeadBolt are both gone.",
    "Keep this file and the password in different places. Leave them only with someone you'd trust with the vault itself.",
    "",
    sealed,
    "",
  ].join("\n");
}
