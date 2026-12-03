"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { ShardChip } from "@/components/ShardChip";
import ui from "@/components/ui.module.css";
import { useDeadBolt, useRuntime } from "@/lib/store/DeadBoltProvider";
import { changeInterval, destroyVault, reseal } from "@/lib/store/manage";
import type { IntervalDays } from "@/lib/store/vaultStore";
import { toast } from "@/lib/ui/toast";
import { KINDS } from "../table/kinds";
import styles from "./vitals.module.css";

const INTERVALS: readonly IntervalDays[] = [7, 30, 90];

interface ProofProps {
  sealed: string;
  password: string;
  onSealed: (v: string) => void;
  onPassword: (v: string) => void;
}

/** "Prove it's you": the sealed backup and its password, on top of the owner's signature. */
function Proof({ sealed, password, onSealed, onPassword }: ProofProps) {
  const rt = useRuntime();
  const router = useRouter();
  const id = useId();
  const demoBackup = useDeadBolt((r) => r.lastSealedBackup !== null);
  const canSeal = useDeadBolt((r) => r.keepsakes !== null);

  function sealFirst() {
    const k = rt.keepsakes;
    if (!k) return;
    rt.keepsakes = { ...k, caption: "Seal your backup here, then go back to Vitals. Keep the file and the password in different places." };
    router.push("/table");
  }

  return (
    <div className={styles.proof}>
      <p className={styles.proofTitle}>Prove it&apos;s you</p>
      <p className={`${ui.muted} ${styles.small}`}>
        Paste your sealed backup and type its password. Your Google sign-in alone can&apos;t change your heir or delete the vault, so a
        stolen account could only ever keep it shut longer.
      </p>
      <div className={styles.field}>
        <label htmlFor={`${id}-sealed`}>
          <ShardChip shard="b" /> Sealed backup
        </label>
        <textarea
          id={`${id}-sealed`}
          rows={2}
          className={styles.mono}
          placeholder="DBB2-…"
          value={sealed}
          onChange={(e) => onSealed(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      {demoBackup ? (
        <button type="button" className={ui.link} onClick={() => rt.lastSealedBackup && onSealed(rt.lastSealedBackup)}>
          Paste my demo backup
        </button>
      ) : canSeal ? (
        <button type="button" className={ui.link} onClick={sealFirst}>
          Demo: you haven&apos;t sealed a backup yet. Seal one first →
        </button>
      ) : (
        <p className={`${ui.muted} ${styles.small}`}>
          Demo: your backup isn&apos;t in this tab any more. Use the file you saved when you sealed it.
        </p>
      )}
      <div className={styles.field}>
        <label htmlFor={`${id}-pw`}>Backup password</label>
        <input
          id={`${id}-pw`}
          type="password"
          autoComplete="off"
          value={password}
          onChange={(e) => onPassword(e.target.value)}
        />
      </div>
      <p className={`${ui.muted} ${styles.small}`}>
        Lost your backup? You can still check in and change how often. Changing your heir or deleting needs it.
      </p>
    </div>
  );
}

export function Manage({ resealOpen, setResealOpen }: { resealOpen: boolean; setResealOpen: (open: boolean) => void }) {
  const rt = useRuntime();
  const router = useRouter();
  const intervalDays = useDeadBolt((r) => r.vault?.intervalDays ?? 30);
  const released = useDeadBolt((r) => r.display()?.state === "RELEASED");
  const heir = useDeadBolt((r) => r.vault?.heirName ?? "");
  const owner = useDeadBolt((r) => r.vault?.owner?.account ?? "the owner");

  // reseal form
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
  const [sealed, setSealed] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  // destroy
  const [asking, setAsking] = useState(false);
  const [dsSealed, setDsSealed] = useState("");
  const [dsPw, setDsPw] = useState("");
  const [dsErr, setDsErr] = useState("");
  const [dsBusy, setDsBusy] = useState(false);

  // opening the reseal form fills in who the heir is now; the contents are never kept, so they start empty
  useEffect(() => {
    if (!resealOpen || !rt.vault) return;
    setName(rt.vault.heirName);
    setEmail(rt.vault.heirEmail ?? "");
    setSecret("");
    setErr("");
    document.getElementById("mg-reseal")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [resealOpen, rt]);

  async function onInterval(days: IntervalDays) {
    if (released || days === intervalDays) return;
    const res = await changeInterval(rt, days);
    toast(res.ok ? `Now every ${days} days. That counted as a check-in too.` : res.message);
  }

  async function onReseal() {
    setErr("");
    setBusy(true);
    const res = await reseal(rt, { heirName: name, heirEmail: email, secret, sealedBackup: sealed, password: pw });
    setBusy(false);
    if (!res.ok) return setErr(res.message);
    // nothing sensitive stays in the form
    setSecret("");
    setSealed("");
    setPw("");
    setResealOpen(false);
    toast("Sealed again. Now print the new card and save a new backup.");
    router.push("/table"); // the keepsakes step
  }

  function askDestroy() {
    const g = rt.connection.guardWrite("the delete");
    if (!g.ok) return toast(g.message);
    setAsking(true);
  }

  async function onDestroy() {
    setDsErr("");
    setDsBusy(true);
    const res = await destroyVault(rt, dsSealed, dsPw);
    setDsBusy(false);
    if (!res.ok) return setDsErr(res.message);
    toast("Vault destroyed. Every card and backup for it is now useless. Not even a toe was kept.");
  }

  return (
    <div className={`${styles.card} ${styles.wide}`}>
      <h2 className={styles.cardTitle}>Manage vault</h2>
      <p className={`${ui.muted} ${styles.small}`}>
        {released
          ? `Too late to change anything: the vault has already opened for ${heir}.`
          : `Every change here is signed by ${owner}, so it also counts as a check-in.`}
      </p>

      {!released && (
        <div className={styles.mgBlock}>
          <p className={styles.mgLabel}>Check in every</p>
          <div className={styles.choiceRow} role="radiogroup" aria-label="Check-in interval">
            {INTERVALS.map((d) => (
              <label key={d} className={styles.choice}>
                <input type="radio" name="mgInterval" value={d} checked={intervalDays === d} onChange={() => void onInterval(d)} />
                <span>
                  <b>{d}</b> days
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      {!released && (
        <details
          id="mg-reseal"
          className={`${styles.mgBlock} ${styles.reseal}`}
          open={resealOpen}
          onToggle={(e) => setResealOpen(e.currentTarget.open)}
        >
          <summary>Change your heir or what&apos;s inside</summary>
          <p className={styles.small}>
            DeadBolt never kept a copy of your vault, so it can&apos;t edit it for you. Instead you seal it again: a new key and three new
            pieces. <b>Your old heir&apos;s card, your old backup and the old invitation stop working the moment you do.</b> You&apos;ll
            need your sealed backup to do it.
          </p>
          <div className={styles.field}>
            <label htmlFor="mg-name">Heir&apos;s name</label>
            <input id="mg-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </div>
          <div className={styles.field}>
            <label htmlFor="mg-email">Heir&apos;s email</label>
            <input id="mg-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
            <small className={ui.muted}>Same email: they stay accepted. New email: the new heir has to accept their new card.</small>
          </div>
          <div className={styles.field}>
            <label htmlFor="mg-secret">What&apos;s inside</label>
            <textarea
              id="mg-secret"
              rows={6}
              value={secret}
              placeholder="Paste what you sealed before, or write it fresh."
              onChange={(e) => setSecret(e.target.value)}
            />
          </div>
          <button type="button" className={ui.link} onClick={() => setSecret(KINDS.letter.sample)}>
            Use the sample letter (demo)
          </button>
          <Proof sealed={sealed} password={pw} onSealed={setSealed} onPassword={setPw} />
          <button type="button" className={`${ui.btn} ${ui.volt} ${styles.wideBtn}`} disabled={busy} onClick={() => void onReseal()}>
            {busy ? "Sealing…" : "Seal it again"}
          </button>
          <p className={styles.error} role="alert">
            {err}
          </p>
        </details>
      )}

      <div className={`${styles.mgBlock} ${styles.destroy}`}>
        {!asking ? (
          <button type="button" className={`${ui.link} ${styles.danger}`} onClick={askDestroy}>
            Destroy this vault
          </button>
        ) : (
          <div className={styles.destroyConfirm}>
            <p>
              <b>This can&apos;t be undone.</b> The locked copy and the chain&apos;s piece are deleted, so every card and backup for this
              vault will never open anything again.
            </p>
            <Proof sealed={dsSealed} password={dsPw} onSealed={setDsSealed} onPassword={setDsPw} />
            <p className={styles.error} role="alert">
              {dsErr}
            </p>
            <div className={styles.rowBtns}>
              <button type="button" className={`${ui.btn} ${styles.btnDanger}`} disabled={dsBusy} onClick={() => void onDestroy()}>
                {dsBusy ? "Checking…" : "Yes, destroy it"}
              </button>
              <button
                type="button"
                className={`${ui.btn} ${ui.ghost}`}
                onClick={() => {
                  setAsking(false);
                  setDsErr("");
                  setDsSealed("");
                  setDsPw("");
                }}
              >
                Keep it
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
