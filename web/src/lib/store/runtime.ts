// The demo runtime: one vault, a SimulatedClock, and the chain connection, with no React in it
// so it can be tested in plain node. DeadBoltProvider wraps it for the UI.
import { ChainUnreachableError } from "../clock/ChainClock";
import { ChainConnection, type ChainEvent, type WriteGuard } from "../clock/connection";
import { SimulatedClock, type SimulatedClockOptions } from "../clock/SimulatedClock";
import { DAY, GRACE_MS, dayStamp, headline, missedCount, type LifecycleInput, type LifecycleState } from "../lifecycle";
import { clearVault, defaultStorage, loadVault, saveVault, type LogEntry, type StorageLike, type Vault } from "./vaultStore";

const LOG_CAP = 60;

export interface RuntimeOptions {
  storage?: StorageLike | null;
  /** Chain time to start from when there is no saved vault. Default: now. */
  startMs?: number;
  clock?: SimulatedClockOptions;
  autoRetry?: boolean;
}

export interface DisplayState {
  state: LifecycleState;
  missed: number;
  headline: string;
  /** True when we aren't in contact with the chain: show dimmed, labelled "last seen". */
  stale: boolean;
  /** e.g. "day 042": the day of the last answer the chain gave. */
  lastSeenDay: string;
}

export type WriteResult<T> = { ok: true; value: T } | Extract<WriteGuard, { ok: false }>;

export const intervalMsOf = (v: Pick<Vault, "intervalDays">): number => v.intervalDays * DAY;
export const lifecycleOf = (v: Vault): LifecycleInput => ({ lastPulse: v.lastPulse, intervalMs: intervalMsOf(v) });

export class DeadBoltRuntime {
  readonly clock: SimulatedClock;
  readonly connection: ChainConnection;
  vault: Vault | null = null;
  ready = false;
  /** The last sealed backup made in this tab (memory only). Lets the demo claim page offer to paste it. */
  lastSealedBackup: string | null = null;
  private readonly storage: StorageLike | null;
  private readonly startMs: number;
  private readonly listeners = new Set<() => void>();

  constructor(opts: RuntimeOptions = {}) {
    this.storage = opts.storage === undefined ? defaultStorage() : opts.storage;
    this.startMs = opts.startMs ?? Date.now();
    this.clock = new SimulatedClock(this.startMs, opts.clock);
    this.connection = new ChainConnection(this.clock, { seen: this.startMs, autoRetry: opts.autoRetry });
    this.connection.subscribe(() => this.emit());
    this.connection.onEvent((e) => this.onChainEvent(e));
  }

  // ---- subscription (useSyncExternalStore) ----
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private emit() {
    this.listeners.forEach((l) => l());
  }

  // ---- lifecycle of the runtime ----
  /** Load the saved vault. Call once, on the client. */
  hydrate(): void {
    this.vault = loadVault(this.storage);
    if (this.vault) {
      this.clock.reset(this.vault.simNow + this.vault.unseen);
      this.connection.reset(this.vault.simNow);
      this.relock(this.vault);
    } else {
      this.clock.reset(this.startMs);
      this.connection.reset(this.startMs);
    }
    this.ready = true;
    this.emit();
  }

  /** The simulated chain forgets its locks on reload; put this vault's piece C back. */
  private relock(v: Vault) {
    if (!v.demoShards) return;
    this.clock.restoreLock(v.id, {
      shard: v.demoShards.c,
      intervalMs: intervalMsOf(v),
      graceMs: GRACE_MS,
      lastPulse: v.lastPulse,
    });
  }

  /**
   * Create a vault: hand shard C to the chain clock, and only if that works start the vault.
   * Refused while the chain isn't "ok", and a failed hand-off changes nothing.
   */
  async createVault(v: Vault, shardC: string): Promise<WriteResult<void>> {
    const before = this.clock.time;
    return this.write("locking shard C on the chain clock", async () => {
      this.clock.reset(v.simNow + v.unseen);
      try {
        await this.clock.lockShard(v.id, shardC, intervalMsOf(v), GRACE_MS);
      } catch (e) {
        this.clock.reset(before);
        throw e;
      }
      this.vault = v;
      this.lastSealedBackup = null;
      this.connection.reset(v.simNow);
      this.save();
      this.emit();
    });
  }

  /** Install a new or resealed vault. Its clock position is the vault's own. */
  startVault(v: Vault): void {
    this.vault = v;
    this.clock.reset(v.simNow + v.unseen);
    this.connection.reset(v.simNow);
    this.save();
    this.emit();
  }

  /** An explicit delete (destroy, start over). */
  clearVault(): void {
    this.vault = null;
    this.lastSealedBackup = null;
    this.clock.reset(this.clock.time);
    this.connection.reset(this.clock.time);
    clearVault(this.storage);
    this.emit();
  }

  save(): boolean {
    return this.vault ? saveVault(this.vault, this.storage) : false;
  }

  dispose(): void {
    this.connection.dispose();
  }

  /** Advance by a slice of real time. */
  tick(realDtMs: number): void {
    this.clock.tick(realDtMs);
    this.connection.observe(this.clock.time);
    this.syncVault();
    this.emit();
  }

  private syncVault() {
    if (!this.vault) return;
    this.vault.simNow = this.connection.seen;
    this.vault.unseen = Math.max(0, this.clock.time - this.connection.seen);
  }

  // ---- demo controls ----
  setCut(cut: boolean): void {
    this.clock.setReachable(!cut);
    void this.connection.read();
    this.emit();
  }
  get cut(): boolean {
    return !this.clock.reachable;
  }
  jumpToGrace(): void {
    if (this.vault) this.clock.jumpToGrace(lifecycleOf(this.vault));
    this.afterJump();
  }
  jumpToRelease(): void {
    if (this.vault) this.clock.jumpToRelease(lifecycleOf(this.vault));
    this.afterJump();
  }
  private afterJump() {
    // The chain's clock moved. We only learn that if we can read it.
    this.connection.observe(this.clock.time);
    this.syncVault();
    this.emit();
  }

  // ---- chain connection ----
  /** Open a chain page: "Reading your vault from the chain…" until it answers. */
  read(): Promise<void> {
    return this.vault ? this.connection.read() : Promise.resolve();
  }
  retryNow(): Promise<void> {
    return this.connection.retryNow();
  }

  /** Run a write only if the chain is "ok". Refused writes change nothing and are never queued. */
  async write<T>(what: string, fn: () => Promise<T> | T): Promise<WriteResult<T>> {
    const guard = this.connection.guardWrite(what);
    if (!guard.ok) return guard;
    try {
      return { ok: true, value: await fn() };
    } catch (e) {
      if (e instanceof ChainUnreachableError) {
        void this.connection.read();
        return { ok: false, message: `Can't reach the chain, so ${what} wasn't sent. Nothing changed. Try again when it's back.` };
      }
      throw e;
    }
  }

  // ---- what the UI shows ----
  /** Derived only from the last chain answer. Null when there is no vault. */
  display(): DisplayState | null {
    const v = this.vault;
    if (!v) return null;
    const input = lifecycleOf(v);
    const { state, stale, seenAt } = this.connection.display(input);
    const missed = missedCount(input, seenAt);
    return { state, missed, headline: headline(state, missed), stale, lastSeenDay: dayStamp(v.born, seenAt) };
  }

  log(msg: string, kind: LogEntry["kind"] = ""): void {
    const v = this.vault;
    if (!v) return;
    v.log.push({ t: this.connection.seen, msg, kind });
    if (v.log.length > LOG_CAP) v.log.shift();
  }

  private onChainEvent(e: ChainEvent) {
    const v = this.vault;
    if (!v) return;
    if (e.type === "lost") {
      this.log("Lost contact with the chain. Showing the last state it reported. Nothing is released or claimed on a guess.", "r");
    } else {
      const days = Math.round(e.caughtUpMs / DAY);
      this.log(`Back in contact with the chain. Caught up ${days} day${days === 1 ? "" : "s"} we couldn't see.`, "v");
      this.syncVault();
      this.save();
    }
  }
}
