"use client";

import Link from "next/link";
import { useState } from "react";
import ui from "@/components/ui.module.css";
import { daysLeftIn, pulseView } from "@/lib/heirPages";
import { dayStamp, releaseAt } from "@/lib/lifecycle";
import { checkIn } from "@/lib/store/manage";
import { useDeadBolt, useRuntime } from "@/lib/store/DeadBoltProvider";
import { lifecycleOf } from "@/lib/store/runtime";
import { useGuideHandlers, usePublishFlags } from "@/lib/guide/bridge";
import { toast } from "@/lib/ui/toast";
import { shortAddr } from "../table/validate";
import styles from "./pulse.module.css";

/** What the reminder email opens: one giant "I'm alive", signed by the owner. */
export function PulseView() {
  const rt = useRuntime();
  const ready = useDeadBolt((r) => r.ready);
  const hasVault = useDeadBolt((r) => r.vault !== null);
  const heirName = useDeadBolt((r) => r.vault?.heirName ?? "");
  const state = useDeadBolt((r) => r.display()?.state ?? "ALIVE");
  const missed = useDeadBolt((r) => r.display()?.missed ?? 0);
  const status = useDeadBolt((r) => r.connection.status);
  const daysLeft = useDeadBolt((r) => (r.vault ? daysLeftIn(releaseAt(lifecycleOf(r.vault)), r.connection.seen) : 0));
  const signer = useDeadBolt((r) => (r.vault?.owner ? `${r.vault.owner.account} (${shortAddr(r.vault.owner.address)})` : ""));
  const [done, setDone] = useState<{ day: string; interval: number; wallet: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const view = pulseView({ hasVault, state, missed, daysLeft, heirName, status, done: done !== null });

  async function pulse(via: "sponsored" | "wallet") {
    setError("");
    setBusy(true);
    const res = await checkIn(rt, via);
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return toast(res.message);
    }
    const v = rt.vault;
    if (v) setDone({ day: dayStamp(v.born, rt.connection.seen), interval: v.intervalDays, wallet: via === "wallet" });
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(30);
  }

  usePublishFlags({ pulsedHere: done !== null });
  useGuideHandlers({ "pulse.checkIn": () => pulse("sponsored") });

  if (!ready) return <div className={styles.loading} aria-busy="true" />;

  return (
    <div className={styles.pp} data-urgent={view.urgent || undefined}>
      <p className={ui.kicker}>DeadBolt check-in</p>
      <h1 className={`${ui.display} ${styles.head}`}>{view.head}</h1>
      <p className={styles.lede} aria-live="polite">
        {view.lede}
      </p>

      {hasVault && !done && (
        <button
          type="button"
          className={styles.btn}
          data-urgent={state === "FLATLINE" || state === "GRACE" || undefined}
          disabled={!view.canPulse || busy}
          onClick={() => void pulse("sponsored")}
        >
          <span className={styles.ring} aria-hidden="true" />
          <span>I&apos;m alive</span>
        </button>
      )}

      {view.canPulse && signer && !done && (
        <p className={styles.sign}>
          Signed by {signer}. DeadBolt pays the fee but can&apos;t sign for you. If someone stole your Google account, the worst
          they could do is keep your vault shut longer.
        </p>
      )}
      <p className={styles.error} role="alert">
        {error}
      </p>

      {done && (
        <div className={styles.done} role="status">
          <b>Recorded on the chain</b> on {done.day}. Your next check-in is due in {done.interval} days.
          {done.wallet ? " You paid the fee from your own wallet this time." : ""}
        </div>
      )}

      {view.canPulse && (
        <p className={styles.fallback}>
          Fee not covered for some reason?{" "}
          <button type="button" className={ui.link} onClick={() => void pulse("wallet")} disabled={busy}>
            Check in from your own wallet instead
          </button>
        </p>
      )}

      {!hasVault && (
        <Link className={`${ui.btn} ${ui.volt}`} href="/table">
          Make a vault
        </Link>
      )}
      {state === "RELEASED" && hasVault && (
        <Link className={`${ui.btn} ${ui.ghost}`} href="/claim">
          Go to the will
        </Link>
      )}

      <p className={styles.demoNote}>
        Demo: this is the page your reminder email opens. The check-in, the sign-in and the chain are simulated.
      </p>
    </div>
  );
}
