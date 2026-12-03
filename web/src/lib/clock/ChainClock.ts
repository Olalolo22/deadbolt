// The only way the UI talks to the chain clock (requirement 6.1).
// SimulatedClock implements it for demo mode; an on-chain clock will implement it for live mode.

export interface ChainClock {
  /** Chain time in ms. Rejects when the chain can't be read. */
  now(): Promise<number>;
  lockShard(vaultId: string, shard: string, intervalMs: number, graceMs: number): Promise<void>;
  recordPulse(vaultId: string): Promise<{ lastPulse: number }>;
  status(vaultId: string): Promise<{ lastPulse: number; released: boolean }>;
  /** null until released */
  releasedShard(vaultId: string): Promise<string | null>;
  /** Owner-signed change of the check-in interval. Counts as a check-in. Refused once released. */
  setCheckInInterval(vaultId: string, intervalMs: number): Promise<{ lastPulse: number }>;
  /** Replace shard C after the owner sealed the vault again (new key). Counts as a check-in. Refused once released. */
  reseal(vaultId: string, newShard: string): Promise<{ lastPulse: number }>;
  /** Delete the vault and its locked piece, so nothing can ever be released. Allowed after release too. */
  destroy(vaultId: string): Promise<void>;
}

/** Thrown by a clock that can't reach the chain. Any rejection is treated the same way: unreachable. */
export class ChainUnreachableError extends Error {
  constructor(message = "Can't reach the chain.") {
    super(message);
    this.name = "ChainUnreachableError";
  }
}
