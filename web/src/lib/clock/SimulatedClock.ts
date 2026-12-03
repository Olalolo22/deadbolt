// Demo-mode chain clock. SIMULATED: the time, the shard lock and the outages are all made up
// on this device. Nothing here talks to a chain.
import { ChainUnreachableError, type ChainClock } from "./ChainClock";
import { DAY, canCheckIn, releaseAt, graceAt, stateOf, type LifecycleInput } from "../lifecycle";

export type Speed = 0 | 1 | 5; // days per real second
export const JUMP_PAD_MS = 1000; // jump this far past a deadline so the new state is unambiguous

export interface SimulatedClockOptions {
  /** Pretend network delay for a successful read (the prototype uses 550). Default 0. */
  readLatencyMs?: number;
  /** Pretend delay before a read fails (the prototype uses 1200). Default 0. */
  failLatencyMs?: number;
}

interface Locked {
  shard: string;
  intervalMs: number;
  graceMs: number;
  lastPulse: number;
}

const sleep = (ms: number) => (ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());

export class SimulatedClock implements ChainClock {
  private t: number;
  private demo = true;
  private speed: Speed = 1;
  private up = true;
  private readonly locked = new Map<string, Locked>();

  constructor(
    startMs: number,
    private readonly opts: SimulatedClockOptions = {},
  ) {
    this.t = startMs;
  }

  /** The chain's true time. The chain never stops, even while we can't read it. */
  get time(): number {
    return this.t;
  }
  get isDemo(): boolean {
    return this.demo;
  }
  get currentSpeed(): Speed {
    return this.speed;
  }
  get reachable(): boolean {
    return this.up;
  }

  /** Move time forward by a slice of real time. */
  tick(realDtMs: number): void {
    if (realDtMs <= 0) return;
    if (!this.demo) this.t += realDtMs; // real time: one day takes one day
    else this.t += (realDtMs * this.speed * DAY) / 1000;
  }

  setSpeed(s: Speed): void {
    this.speed = s;
    if (s > 0) this.demo = true;
  }
  setDemo(on: boolean): void {
    this.demo = on;
  }
  toggleDemo(): boolean {
    this.demo = !this.demo;
    return this.demo;
  }
  /** Cut or restore the chain (the demo's "Cut the chain" switch). Time keeps moving either way. */
  setReachable(up: boolean): void {
    this.up = up;
  }
  /** Time only ever moves forward. */
  jumpTo(ms: number): void {
    this.t = Math.max(this.t, ms);
  }
  jumpToGrace(v: LifecycleInput): void {
    this.jumpTo(graceAt(v) + JUMP_PAD_MS);
  }
  jumpToRelease(v: LifecycleInput): void {
    this.jumpTo(releaseAt(v) + JUMP_PAD_MS);
  }
  /** Start over at a new time (a new vault, or a restored one). Keeps the pill settings. */
  reset(startMs: number): void {
    this.t = startMs;
    this.locked.clear();
  }

  /** Label for the top-bar pill. */
  pillLabel(): string {
    if (!this.demo) return "Real time";
    if (this.speed === 0) return "Paused";
    return `Demo · ${this.speed} day${this.speed > 1 ? "s" : ""} = 1 s`;
  }

  // ---- ChainClock ----
  async now(): Promise<number> {
    await this.respond();
    return this.t;
  }

  async lockShard(vaultId: string, shard: string, intervalMs: number, graceMs: number): Promise<void> {
    // The lock starts when it is submitted. The vault's lastPulse is that same moment; reading the time after
    // the pretend latency would start the chain's clock later than the vault's (the demo clock keeps ticking).
    const at = this.t;
    await this.respond();
    this.locked.set(vaultId, { shard, intervalMs, graceMs, lastPulse: at });
  }

  /** Put a lock back after a page reload (the simulated chain lives in memory). Not part of ChainClock. */
  restoreLock(vaultId: string, lock: { shard: string; intervalMs: number; graceMs: number; lastPulse: number }): void {
    this.locked.set(vaultId, { ...lock });
  }

  async recordPulse(vaultId: string): Promise<{ lastPulse: number }> {
    await this.respond();
    const l = this.need(vaultId);
    if (!canCheckIn(this.stateOf(l))) throw new Error("Already released. A check-in can't undo it.");
    l.lastPulse = this.t;
    return { lastPulse: l.lastPulse };
  }

  async setCheckInInterval(vaultId: string, intervalMs: number): Promise<{ lastPulse: number }> {
    await this.respond();
    const l = this.need(vaultId);
    if (!canCheckIn(this.stateOf(l))) throw new Error("Already released. Nothing can be changed now.");
    l.intervalMs = intervalMs;
    l.lastPulse = this.t; // a signed change is also a check-in
    return { lastPulse: l.lastPulse };
  }

  async reseal(vaultId: string, newShard: string): Promise<{ lastPulse: number }> {
    await this.respond();
    const l = this.need(vaultId);
    if (!canCheckIn(this.stateOf(l))) throw new Error("Already released. Nothing can be changed now.");
    l.shard = newShard; // the old piece is gone: only the current version can ever be released
    l.lastPulse = this.t;
    return { lastPulse: l.lastPulse };
  }

  async destroy(vaultId: string): Promise<void> {
    await this.respond();
    this.need(vaultId);
    this.locked.delete(vaultId);
  }

  async status(vaultId: string): Promise<{ lastPulse: number; released: boolean }> {
    await this.respond();
    const l = this.need(vaultId);
    return { lastPulse: l.lastPulse, released: this.stateOf(l) === "RELEASED" };
  }

  async releasedShard(vaultId: string): Promise<string | null> {
    await this.respond();
    const l = this.need(vaultId);
    return this.stateOf(l) === "RELEASED" ? l.shard : null;
  }

  private stateOf(l: Locked) {
    return stateOf({ lastPulse: l.lastPulse, intervalMs: l.intervalMs }, this.t);
  }

  private need(vaultId: string): Locked {
    const l = this.locked.get(vaultId);
    if (!l) throw new Error("No such vault on the chain.");
    return l;
  }

  /** Every call goes through here: a cut chain rejects, a working one answers after its latency. */
  private async respond(): Promise<void> {
    if (!this.up) {
      await sleep(this.opts.failLatencyMs ?? 0);
      throw new ChainUnreachableError();
    }
    await sleep(this.opts.readLatencyMs ?? 0);
    // cut while we waited
    if (!this.up) throw new ChainUnreachableError();
  }
}
