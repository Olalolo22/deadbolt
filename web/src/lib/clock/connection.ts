// The UI's view of the chain connection: reading / ok / unreachable.
//
// Rule (security-invariants.md, section 4): a failure to read the chain is never a release.
//   - The UI only learns chain time while status is "ok" (`seen`). Every state shown comes from `seen`.
//   - Time that passes while the chain is unreachable is not lost: the chain's clock kept running,
//     and the next successful read catches `seen` up before any new state is shown.
//   - Writes are refused while the status is not "ok". Nothing is queued.
import type { ChainClock } from "./ChainClock";
import { stateOf, type LifecycleInput, type LifecycleState } from "../lifecycle";

export type ChainStatus = "reading" | "ok" | "unreachable";

export type ChainEvent =
  | { type: "lost"; seen: number }
  | { type: "restored"; seen: number; caughtUpMs: number };

/** 1 s, 2 s, 5 s, 10 s, then every 30 s. `failures` is how many reads have failed in a row (1 = first). */
export function retryDelayMs(failures: number): number {
  const steps = [1000, 2000, 5000, 10_000];
  return steps[failures - 1] ?? 30_000;
}

export type WriteGuard = { ok: true } | { ok: false; message: string };

export interface ChainConnectionOptions {
  /** Chain time we last learned (for a vault restored from storage). */
  seen?: number;
  autoRetry?: boolean; // default true
}

export class ChainConnection {
  status: ChainStatus = "ok";
  /** The last chain time we actually read. */
  seen: number;
  failures = 0;
  private lostLogged = false;
  private token = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly listeners = new Set<() => void>();
  private readonly eventListeners = new Set<(e: ChainEvent) => void>();

  constructor(
    private readonly clock: ChainClock,
    private readonly options: ChainConnectionOptions = {},
  ) {
    this.seen = options.seen ?? 0;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  onEvent(fn: (e: ChainEvent) => void): () => void {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((l) => l());
  }

  /** Feed in the chain's time as it moves. Only counts while status is "ok"; otherwise it stays banked in the chain. */
  observe(chainTime: number): void {
    if (this.status === "ok" && chainTime > this.seen) this.seen = chainTime;
  }

  /** Forget everything (a different vault). */
  reset(seen: number): void {
    this.dispose();
    this.token++;
    this.status = "ok";
    this.seen = seen;
    this.failures = 0;
    this.lostLogged = false;
    this.emit();
  }

  /**
   * Read the chain. `quiet` retries (background back-off) keep showing "unreachable" instead of flipping
   * back to "reading" each time.
   */
  async read(quiet = false): Promise<void> {
    this.clearTimer();
    const mine = ++this.token;
    if (!(quiet && this.status === "unreachable")) {
      this.status = "reading";
      this.emit();
    }
    let t: number;
    try {
      t = await this.clock.now();
    } catch {
      if (mine !== this.token) return; // a newer read owns the status
      this.status = "unreachable";
      this.failures++;
      if (!this.lostLogged) {
        this.lostLogged = true;
        this.eventListeners.forEach((l) => l({ type: "lost", seen: this.seen }));
      }
      this.emit();
      if (this.options.autoRetry !== false) {
        this.timer = setTimeout(() => void this.read(true), retryDelayMs(this.failures));
      }
      return;
    }
    if (mine !== this.token) return;
    // Catch up first, then say "ok": no state is shown from the new time until it is the chain's time.
    const caughtUpMs = Math.max(0, t - this.seen);
    this.seen = Math.max(this.seen, t);
    this.status = "ok";
    this.failures = 0;
    if (this.lostLogged) {
      this.lostLogged = false;
      this.eventListeners.forEach((l) => l({ type: "restored", seen: this.seen, caughtUpMs }));
    }
    this.emit();
  }

  /** "Try again": retry right now. */
  retryNow(): Promise<void> {
    return this.read(false);
  }

  /** Stop background retries. */
  dispose(): void {
    this.clearTimer();
  }
  private clearTimer() {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Every write goes through here. While not "ok": refuse, with the copy the spec asks for. */
  guardWrite(what: string): WriteGuard {
    if (this.status === "ok") return { ok: true };
    return {
      ok: false,
      message:
        this.status === "reading"
          ? "Still reading the chain. One moment."
          : `Can't reach the chain, so ${what} wasn't sent. Nothing changed. Try again when it's back.`,
    };
  }

  /**
   * The state to show. Derived only from `seen`, never from the device clock or the chain's unseen time.
   * `stale` is true whenever we're not in contact: show it dimmed and labelled "last seen".
   */
  display(v: LifecycleInput): { state: LifecycleState; stale: boolean; seenAt: number } {
    return { state: stateOf(v, this.seen), stale: this.status !== "ok", seenAt: this.seen };
  }
}
