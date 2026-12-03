// What Vitals shows, as pure functions of the vault and the last chain time we read.
import { DAY, MISSES_TO_GRACE, dueAt, graceAt, releaseAt, stateOf, type LifecycleInput, type LifecycleState } from "./lifecycle";

export function fmtDur(ms: number): string {
  const neg = ms < 0;
  const a = Math.abs(ms);
  const d = Math.floor(a / DAY);
  const h = Math.floor((a % DAY) / 3_600_000);
  const s = d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor((a % 3_600_000) / 60_000)}m`;
  return neg ? `${s} ago` : s;
}

export interface Hud {
  dueLabel: string;
  dueValue: string;
  since: string;
  channel: string;
}

export function hudOf(v: LifecycleInput, now: number, channel: string, missed: number): Hud {
  const state = stateOf(v, now);
  const [dueLabel, dueValue] = {
    ALIVE: ["next check-in", `in ${fmtDur(dueAt(v) - now)}`],
    FLATLINE: ["missed in a row", `${missed} of ${MISSES_TO_GRACE}`],
    GRACE: ["opens in", fmtDur(releaseAt(v) - now)],
    RELEASED: ["status", "released"],
  }[state] as [string, string];
  return { dueLabel, dueValue, since: fmtDur(now - v.lastPulse).replace(" ago", ""), channel };
}

/** Lifecycle track, in percent of the span from the last pulse to the release deadline. */
export interface Track {
  fill: number;
  missedLeft: number;
  missedWidth: number;
  graceLeft: number;
  graceWidth: number;
  cursor: number;
}

export function trackOf(v: LifecycleInput, now: number): Track {
  const span = releaseAt(v) - v.lastPulse;
  const p = Math.min(1, Math.max(0, (now - v.lastPulse) / span));
  const dueP = v.intervalMs / span;
  const graceP = (graceAt(v) - v.lastPulse) / span;
  const pct = (x: number) => Math.round(x * 10_000) / 100;
  return {
    fill: pct(Math.min(p, dueP)),
    missedLeft: pct(dueP),
    missedWidth: pct(Math.max(0, Math.min(p, graceP) - dueP)),
    graceLeft: pct(graceP),
    graceWidth: pct(Math.max(0, p - graceP)),
    cursor: pct(p),
  };
}

export function pulseHint(state: LifecycleState, missed: number): string {
  return {
    ALIVE: "One tap resets the timer. This is what your email or Telegram link does.",
    FLATLINE: `You've missed ${missed} of ${MISSES_TO_GRACE} check-ins. Nothing happens until the third. Tap now and it all resets.`,
    GRACE: "Last chance. One tap cancels the release.",
    RELEASED: "Too late: shard C is public. Your heir can claim now.",
  }[state];
}

export const BADGE_TEXT: Record<LifecycleState, string> = {
  ALIVE: "ALIVE",
  FLATLINE: "FLATLINE",
  GRACE: "GRACE",
  RELEASED: "RESURRECTED",
};
