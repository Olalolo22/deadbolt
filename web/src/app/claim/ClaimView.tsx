"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Etched } from "@/components/Etched";
import { ShardChip } from "@/components/ShardChip";
import ui from "@/components/ui.module.css";
import { claimView } from "@/lib/heirPages";
import { releaseAt } from "@/lib/lifecycle";
import { breakGlassOpen, heirSignIn, reanimate, type Revealed } from "@/lib/store/claim";
import { useDeadBolt, useRuntime } from "@/lib/store/DeadBoltProvider";
import { lifecycleOf } from "@/lib/store/runtime";
import { lightning } from "@/lib/ui/lightning";
import { useGuideHandlers, usePublishFlags } from "@/lib/guide/bridge";
import { toast } from "@/lib/ui/toast";
import { fmtDur } from "@/lib/vitals";
import styles from "./claim.module.css";

export function ClaimView() {
  const rt = useRuntime();
  const id = useId();
  const ready = useDeadBolt((r) => r.ready);
  const hasVault = useDeadBolt((r) => r.vault !== null);
  const heirName = useDeadBolt((r) => r.vault?.heirName ?? "");
  const accepted = useDeadBolt((r) => r.vault?.heir.accepted ?? false);
  const account = useDeadBolt((r) => r.vault?.heir.account ?? "");
  const status = useDeadBolt((r) => r.connection.status);
  const state = useDeadBolt((r) => r.display()?.state ?? "ALIVE");
  const signedIn = useDeadBolt((r) => r.heirSignedIn);
  const shardC = useDeadBolt((r) => r.releasedC ?? "");
  const opensIn = useDeadBolt((r) => (r.vault ? fmtDur(releaseAt(lifecycleOf(r.vault)) - r.connection.seen) : ""));
  const demoBackup = useDeadBolt((r) => r.lastSealedBackup !== null);

  const [card, setCard] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sealed, setSealed] = useState("");
  const [pw, setPw] = useState("");
  const [bgError, setBgError] = useState("");
  const [bgBusy, setBgBusy] = useState(false);
  const [signing, setSigning] = useState(false);
  const [revealed, setRevealed] = useState<Revealed | null>(null);
  const [risen, setRisen] = useState(false);
  const revealRef = useRef<HTMLDivElement>(null);

  // the plaintext lives in this component's state only: leaving the page drops it
  useEffect(() => () => setRevealed(null), []);
  useEffect(() => {
    if (revealed) revealRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [revealed]);

  const view = claimView({
    hasVault,
    heirName,
    accepted,
    account: account || null,
    status,
    state,
    signedIn,
    shardC: shardC || null,
    opensIn,
  });

  function show(r: Revealed) {
    lightning();
    setRisen(true);
    setTimeout(() => setRisen(false), 600);
    setRevealed(r);
  }

  async function onSignIn() {
    setError("");
    setSigning(true);
    const res = await heirSignIn(rt);
    setSigning(false);
    if (!res.ok) return setError(res.message);
    toast(`Signed in as ${res.value} (simulated).`);
  }

  async function onReanimate(cardText = card) {
    setError("");
    setBusy(true);
    const res = await reanimate(rt, cardText);
    setBusy(false);
    if (!res.ok) {
      setRevealed(null);
      return setError(res.message);
    }
    show(res.value);
  }

  async function onBreakGlass() {
    setBgError("");
    setBgBusy(true);
    const res = await breakGlassOpen(rt, card, sealed, pw);
    setBgBusy(false);
    if (!res.ok) {
      setRevealed(null);
      return setBgError(res.message);
    }
    setPw(""); // the password is never kept
    setSealed("");
    show(res.value);
  }

  function pasteDemoCard() {
    const a = rt.vault?.demoShards?.a;
    if (!a) return toast("Nothing to dig up yet. Assemble a vault first.");
    setCard(a);
    setError("");
  }

  usePublishFlags({ revealed: revealed !== null });
  useGuideHandlers({
    "claim.signIn": onSignIn,
    // "Paste and reanimate": the demo heir's card, then the same Reanimate the heir would press
    "claim.pasteAndReanimate": async () => {
      const a = rt.vault?.demoShards?.a;
      if (!a) return void toast("Nothing to dig up yet. Assemble a vault first.");
      setCard(a);
      await onReanimate(a);
    },
  });

  if (!ready) return <div className={styles.loading} aria-busy="true" />;

  return (
    <>
      <Etched image="shadow" className={styles.scene}>
        <div className={styles.head}>
          <p className={ui.kicker}>The reading of the will</p>
          <h1 className={ui.display}>Raise what was left for you.</h1>
          <p>Bring your shard A. Once the clock releases shard C, the two together rebuild the key in this browser.</p>
        </div>

        <div className={styles.claim}>
          <div className={styles.tomb} data-testid="tomb" data-open={view.open || undefined} data-risen={risen || undefined}>
            <div className={styles.tombTop}>HERE RESTS</div>
            <h2 className={`${ui.display} ${styles.tombName}`}>{view.tombName}</h2>
            <div className={styles.tombMeta} data-testid="tomb-meta">{view.tombMeta}</div>
            <svg className={styles.crack} viewBox="0 0 200 300" preserveAspectRatio="none" aria-hidden="true" focusable="false">
              <path pathLength="1" d="M100 0 L92 60 L112 95 L88 150 L108 200 L96 300" />
              <path className={`${styles.branch} ${styles.b1}`} pathLength="1" d="M112 95 L138 112 L150 140" />
              <path className={`${styles.branch} ${styles.b2}`} pathLength="1" d="M88 150 L62 168 L54 196" />
              <path className={`${styles.branch} ${styles.b3}`} pathLength="1" d="M108 200 L130 222" />
            </svg>
          </div>

          <div className={styles.panel}>
            <div className={styles.field}>
              <label htmlFor={`${id}-card`}>
                <ShardChip shard="a" /> Your shard
              </label>
              <textarea
                id={`${id}-card`}
                rows={3}
                placeholder="DB1-1-…"
                value={card}
                onChange={(e) => setCard(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <button type="button" className={ui.link} onClick={pasteDemoCard}>
              Paste the demo heir&apos;s shard
            </button>

            <div className={styles.field}>
              <span className={styles.label}>
                <ShardChip shard="c" /> Released shard
              </span>
              <div
                className={styles.released}
                data-testid="released-box"
                data-hot={view.boxHot || undefined}
                data-blind={view.blind || undefined}
                role="status"
                aria-live="polite"
              >
                {view.box}
              </div>
            </div>

            {view.showSignIn && (
              <div className={styles.signin}>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.light} ${styles.wide}`}
                  onClick={() => void onSignIn()}
                  disabled={signing}
                >
                  Sign in as the heir (Google)
                </button>
                <p className={styles.demoNote}>
                  Demo: sign-in and the key servers are simulated. The chain only hands shard C to the account that accepted the
                  invitation.
                </p>
              </div>
            )}

            <button type="button" className={`${ui.btn} ${ui.volt} ${styles.wide}`} onClick={() => void onReanimate(card)} disabled={busy}>
              {busy ? "Reanimating…" : "Reanimate"}
            </button>
            <p className={styles.error} role="alert">
              {error}
            </p>

            <details className={styles.breakglass}>
              <summary>Chain gone silent? Use the break-glass route</summary>
              <p className={styles.small}>
                For when the chain or DeadBolt has stopped responding. You need the owner&apos;s sealed backup and its password
                (usually left with their lawyer or in their will) plus your card above. It needs nothing from the chain.
              </p>
              <p className={`${styles.small} ${styles.limit}`}>
                The limit: whoever holds the backup and its password, together with the heir&apos;s card, could open the vault early.
                That is on purpose.
              </p>
              <div className={styles.field}>
                <label htmlFor={`${id}-sealed`}>
                  <ShardChip shard="b" /> Sealed backup
                </label>
                <textarea
                  id={`${id}-sealed`}
                  rows={3}
                  placeholder="DBB2-…"
                  value={sealed}
                  onChange={(e) => setSealed(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              {demoBackup && (
                <button
                  type="button"
                  className={ui.link}
                  onClick={() => {
                    if (rt.lastSealedBackup) setSealed(rt.lastSealedBackup);
                  }}
                >
                  Paste the backup sealed in this demo
                </button>
              )}
              <div className={styles.field}>
                <label htmlFor={`${id}-pw`}>Backup password</label>
                <input id={`${id}-pw`} type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} />
              </div>
              <button
                type="button"
                className={`${ui.btn} ${ui.ghost} ${styles.wide}`}
                onClick={() => void onBreakGlass()}
                disabled={bgBusy}
              >
                {bgBusy ? "Checking the password…" : "Break the glass"}
              </button>
              <p className={styles.error} role="alert">
                {bgError}
              </p>
            </details>

            <p className={styles.demoNote}>
              Demo: the chain clock, sign-in and key servers are simulated. The decryption in this browser is real.
              {!hasVault && (
                <>
                  {" "}
                  <Link className={ui.link} href="/table">
                    Go to the operating table
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>
      </Etched>

      {revealed && (
        <div className={styles.reveal} ref={revealRef} role="region" aria-label="What was left for you">
          <h2>It&apos;s alive</h2>
          <div className={styles.letter}>
            <p className={styles.letterMeta}>{revealed.meta}</p>
            <pre className={styles.revealText}>{revealed.text}</pre>
          </div>
          <p className={styles.revealNote}>{revealed.note}</p>
        </div>
      )}
    </>
  );
}
