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
}

/** Thrown by a clock that can't reach the chain. Any rejection is treated the same way: unreachable. */
export class ChainUnreachableError extends Error {
  constructor(message = "Can't reach the chain.") {
    super(message);
    this.name = "ChainUnreachableError";
  }
}
