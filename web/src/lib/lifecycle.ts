// The lifecycle state machine. Pure: every answer comes from lastPulse, the interval,
// the fixed 14-day grace period and the chain time you pass in. No Date.now() in here.
// Mirrors src/vault.py; tests/vectors/lifecycle.json is the shared proof.
//
// Rules (security-invariants.md, section 2):
//   - Grace starts only after 3 missed check-ins in a row. One miss never releases anything.
//   - Every deadline is inclusive: a miss, grace and release each happen when now >= the deadline.
//   - RELEASED is terminal. No check-in undoes it.

export const DAY = 86_400_000;
export const GRACE_DAYS = 14;
export const GRACE_MS = GRACE_DAYS * DAY;
export const MISSES_TO_GRACE = 3;

export type LifecycleState = "ALIVE" | "FLATLINE" | "GRACE" | "RELEASED";

/** The only facts the state depends on. Times are milliseconds on the chain clock. */
export interface LifecycleInput {
  lastPulse: number;
  intervalMs: number;
}

/** First deadline: when the first check-in is missed. */
export const dueAt = (v: LifecycleInput): number => v.lastPulse + v.intervalMs;

/** When the 3rd miss lands and the 14-day grace period opens. */
export const graceAt = (v: LifecycleInput): number => v.lastPulse + MISSES_TO_GRACE * v.intervalMs;

/** When grace runs out and shard C is released. */
export const releaseAt = (v: LifecycleInput): number => graceAt(v) + GRACE_MS;

export function stateOf(v: LifecycleInput, now: number): LifecycleState {
  if (now < dueAt(v)) return "ALIVE";
  if (now < graceAt(v)) return "FLATLINE";
  if (now < releaseAt(v)) return "GRACE";
  return "RELEASED";
}

/** Consecutive missed check-ins, 0 to 3. Stays at 3 through grace and after release. */
export function missedCount(v: LifecycleInput, now: number): number {
  const elapsed = Math.floor((now - v.lastPulse) / v.intervalMs);
  return Math.min(MISSES_TO_GRACE, Math.max(0, elapsed));
}

/** A check-in is refused once the vault is released, and only then. */
export const canCheckIn = (state: LifecycleState): boolean => state !== "RELEASED";

export function headline(state: LifecycleState, missed: number): string {
  switch (state) {
    case "ALIVE":
      return "Subject is alive.";
    case "FLATLINE":
      return `Check-in missed (${Math.min(MISSES_TO_GRACE, Math.max(1, missed))} of ${MISSES_TO_GRACE}).`;
    case "GRACE":
      return "Grace period. Tap to live.";
    case "RELEASED":
      return "It has risen.";
  }
}

/** The full number of silent days before a release can happen, for a given interval in days. */
export const worstCaseDays = (intervalDays: number): number => MISSES_TO_GRACE * intervalDays + GRACE_DAYS;

/** "day 007": whole days since the vault was born, for the lab notebook and "last seen" labels. */
export function dayStamp(born: number, t: number): string {
  return `day ${String(Math.max(0, Math.floor((t - born) / DAY))).padStart(3, "0")}`;
}
