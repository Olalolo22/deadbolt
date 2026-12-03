"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { HeirCard } from "@/components/HeirCard";
import { ShardChip } from "@/components/ShardChip";
import { Stepper } from "@/components/Stepper";
import ui from "@/components/ui.module.css";
import { checkPassword, sealBackup } from "@/lib/crypto/backup";
import { manageHashOf } from "@/lib/crypto/proof";
import { COPY as CRYPTO_COPY, CryptoError } from "@/lib/crypto/errors";
import { createVault } from "@/lib/crypto/vault";
import { claimUrl, inviteUrl, backupFileText, BACKUP_FILENAME } from "@/lib/keepsakes";
import { GRACE_DAYS, MISSES_TO_GRACE, worstCaseDays } from "@/lib/lifecycle";
import { useDeadBolt, useRuntime } from "@/lib/store/DeadBoltProvider";
import type { Keepsakes } from "@/lib/store/runtime";
import { newVault } from "@/lib/store/newVault";
import type { Channel, IntervalDays } from "@/lib/store/vaultStore";
import { useGuideHandlers, usePublishFlags } from "@/lib/guide/bridge";
import { downloadText } from "@/lib/ui/download";
import { lightning } from "@/lib/ui/lightning";
import { prefersReducedMotion } from "@/lib/ui/motion";
import { toast } from "@/lib/ui/toast";
import { KINDS, KIND_ORDER, type Kind } from "./kinds";
import { fakeOwner, shortAddr, validateStep, type FieldId } from "./validate";
import styles from "./CreateFlow.module.css";

const STEPS = ["Secret", "Heir", "Pulse", "Stitch"] as const;
const INTERVALS: readonly IntervalDays[] = [7, 30, 90];
const CHANNELS: readonly Channel[] = ["Email", "Telegram", "SMS"];
interface FlowError {
  field: FieldId | "switch";
  message: string;
}
const wait = (ms: number) => (prefersReducedMotion() ? Promise.resolve() : new Promise<void>((r) => setTimeout(r, ms)));

type Phase = "idle" | "working" | "charged" | "live" | "done";

interface Forged {
  heirName: string;
  shardA: string;
  inviteUrl: string;
  claimUrl: string;
}

function forgedFrom(k: Keepsakes): Forged {
  return {
    heirName: k.heirName,
    shardA: k.shardA,
    inviteUrl: inviteUrl(window.location.origin, k.inviteToken),
    claimUrl: claimUrl(window.location.origin),
  };
}

export function CreateFlow() {
  const rt = useRuntime();
  const hasVault = useDeadBolt((r) => r.vault !== null);

  // After a reseal (or "seal one first" on Vitals) the owner is sent here with the new pieces waiting in memory.
  const waiting = rt.keepsakes?.caption ? rt.keepsakes : null;
  const [step, setStep] = useState(waiting ? 4 : 1);
  const [kind, setKind] = useState<Kind>("letter");
  const [secret, setSecret] = useState("");
  const [heirName, setHeirName] = useState("");
  const [heirEmail, setHeirEmail] = useState("");
  const [interval, setIntervalDays] = useState<IntervalDays>(30);
  const [channel, setChannel] = useState<Channel>("Email");
  const [owner, setOwner] = useState<{ account: string; address: string } | null>(null);
  const [error, setError] = useState<FlowError | null>(null);

  const [phase, setPhase] = useState<Phase>(waiting ? "done" : "idle");
  const [forged, setForged] = useState<Forged | null>(() => (waiting ? forgedFrom(waiting) : null));
  const [ctBytes, setCtBytes] = useState(waiting ? waiting.vault.ct.length / 2 : 0);

  // Shard B stays in this tab's memory (rt.keepsakes), never in storage, until it leaves inside the password-sealed backup.
  const [sealOpen, setSealOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [sealErr, setSealErr] = useState("");
  const [sealing, setSealing] = useState(false);
  const [sealedOnce, setSealedOnce] = useState(false);

  const legend = useRef<HTMLLegendElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    legend.current?.focus();
  }, [step]);
  const busy = phase === "working" || phase === "charged" || phase === "live";
  const values = { secret, heirName, heirEmail, signedIn: owner !== null };
  const kindInfo = KINDS[kind];
  const err = (f: FieldId) => (error?.field === f ? error.message : undefined);

  async function next() {
    if (busy) return;
    const problem = validateStep(step, values);
    if (problem) {
      setError(problem);
      document.getElementById(`f-${problem.field}`)?.focus();
      return;
    }
    setError(null);
    if (step < 4) return setStep(step + 1);
    if (!forged) await throwSwitch();
  }

  async function throwSwitch() {
    if (!owner) return;
    setPhase("working");
    try {
      // 1. encrypt with a fresh 256-bit key and split it 2-of-3, all in this browser; the key is zeroed inside
      const created = await createVault(secret);
      const v = newVault({
        heirName,
        heirEmail,
        intervalDays: interval,
        channel,
        vault: created.vault,
        owner,
        shards: { a: created.shards.a, c: created.shards.c },
        manageHash: await manageHashOf(created.shards.b),
        born: Date.now(),
      });
      // 2. hand shard C to the chain clock. If the chain can't be reached nothing is created.
      const res = await rt.createVault(v, created.shards.c);
      if (!res.ok) {
        setError({ field: "switch", message: res.message });
        toast(res.message);
        setPhase("idle");
        return;
      }
      // 3. the plaintext is gone from the page; only the sealed pieces remain
      rt.keepsakes = {
        shardA: created.shards.a,
        shardB: created.shards.b,
        vault: created.vault,
        heirName: v.heirName,
        inviteToken: v.inviteToken,
      };
      setSecret("");
      setCtBytes(created.vault.ct.length / 2);
      setForged({
        heirName: v.heirName,
        shardA: created.shards.a,
        inviteUrl: inviteUrl(window.location.origin, v.inviteToken),
        claimUrl: claimUrl(window.location.origin),
      });
      // 4. the split animation
      setPhase("charged");
      lightning();
      await wait(250);
      setPhase("live");
      await wait(700);
      setPhase("done");
    } catch (e) {
      console.error(e);
      const message =
        e instanceof CryptoError && e.code === "no-webcrypto"
          ? CRYPTO_COPY.noWebCrypto
          : "The switch failed. This browser is too old for our kind of magic. Try a newer one.";
      setError({ field: "switch", message });
      toast(message);
      setPhase("idle");
    }
  }

  function signIn() {
    if (owner) return;
    setOwner(fakeOwner());
    setError(null);
    toast("Signed in (simulated). Your check-ins will be signed by this account.");
  }

  function printCard() {
    if (forged) window.print();
  }

  async function doSeal() {
    setSealErr("");
    const problem = checkPassword(pw, pw2);
    if (problem) return setSealErr(problem);
    const k = rt.keepsakes;
    if (!k) return setSealErr("Shard B is no longer in this tab, so there is nothing to seal. Use the backup file you saved.");
    setSealing(true);
    try {
      const sealed = await sealBackup({ shardB: k.shardB, vault: k.vault }, pw);
      rt.lastSealedBackup = sealed;
      downloadText(BACKUP_FILENAME, backupFileText(sealed));
      rt.log("Owner backup sealed with a password. DeadBolt never saw the password.", "v");
      rt.save();
      setPw("");
      setPw2("");
      setSealOpen(false);
      setSealedOnce(true);
      toast("Backup sealed and saved. Keep the file and the password in different places.");
    } catch (e) {
      console.error(e);
      setSealErr(e instanceof CryptoError ? e.message : "Sealing failed. This browser might be too old for it.");
    } finally {
      setSealing(false);
    }
  }

  // the Raven reads where we are and can press the same buttons the owner would
  usePublishFlags({ step, forged: forged !== null, ownerSignedIn: owner !== null });
  useGuideHandlers({
    "table.sampleSecret": () => {
      if (!secret.trim()) setSecret(kindInfo.sample);
      setError(null);
      setStep(2);
    },
    "table.sampleHeir": () => {
      if (!heirName.trim()) setHeirName("Aisha Bello");
      if (!heirEmail.trim()) setHeirEmail("aisha@example.com");
      setError(null);
      setStep(3);
    },
    "table.signIn": signIn,
    "table.toStitch": () => {
      setError(null);
      setStep(4);
    },
    "table.throw": next,
  });

  const legendText = [
    "What should outlive you?",
    "Who receives it?",
    "How often must you prove you're alive?",
    "Throw the switch.",
  ][step - 1];

  const days = worstCaseDays(interval);
  const stageLive = phase === "live" || phase === "done";

  const keyText =
    phase === "idle" || phase === "working"
      ? "generated when you throw the switch"
      : phase === "charged"
        ? "256-bit key · in memory only"
        : phase === "live"
          ? "256-bit key · being split"
          : "destroyed · only shards remain";

  const caption =
    waiting?.caption && phase === "done"
      ? waiting.caption
      : phase === "working"
      ? "Encrypting, splitting and handing shard C to the chain clock…"
      : phase === "done"
        ? `Plaintext encrypted (${ctBytes} bytes). Key split and wiped. It's alive.`
        : phase === "idle"
          ? "The key will be split into 3 shards. Any 2 rebuild it."
          : "Splitting the key…";

  return (
    <>
      {hasVault && !forged && (
        <p className={styles.note} role="note">
          There is already a vault on this device. Throwing the switch again replaces it.
        </p>
      )}
      <Stepper steps={STEPS} current={step} />

      <form
        className={styles.panel}
        autoComplete="off"
        noValidate
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void next();
        }}
      >
        <fieldset className={styles.fieldset}>
          <legend ref={legend} tabIndex={-1} className={`${ui.display} ${styles.legend}`}>
            {legendText}
          </legend>

          {step === 1 && (
            <>
              <div className={styles.kindRow} role="radiogroup" aria-label="What are you leaving?">
                {KIND_ORDER.map((k) => (
                  <label key={k} className={styles.kind}>
                    <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
                    <span>{KINDS[k].chip}</span>
                  </label>
                ))}
              </div>
              <div className={styles.field}>
                <label htmlFor="f-secret">The secret</label>
                <textarea
                  id="f-secret"
                  rows={7}
                  value={secret}
                  placeholder={kindInfo.placeholder}
                  onChange={(e) => setSecret(e.target.value)}
                  aria-invalid={err("secret") ? true : undefined}
                  aria-describedby={err("secret") ? "e-secret" : "h-secret"}
                  disabled={busy}
                />
                <small id="h-secret" className={ui.muted}>
                  Locked with strong encryption in this browser before anything else happens.
                </small>
                {err("secret") && (
                  <p id="e-secret" className={styles.error} role="alert">
                    {err("secret")}
                  </p>
                )}
              </div>
              <button
                type="button"
                className={ui.link}
                onClick={() => {
                  setSecret(kindInfo.sample);
                  setError(null);
                  document.getElementById("f-secret")?.focus();
                }}
              >
                {kindInfo.label}
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <div className={styles.field}>
                <label htmlFor="f-heirName">Heir&apos;s name</label>
                <input
                  id="f-heirName"
                  value={heirName}
                  placeholder="Aisha Bello"
                  onChange={(e) => setHeirName(e.target.value)}
                  autoComplete="off"
                  aria-invalid={err("heirName") ? true : undefined}
                  aria-describedby={err("heirName") ? "e-heirName" : undefined}
                />
                {err("heirName") && (
                  <p id="e-heirName" className={styles.error} role="alert">
                    {err("heirName")}
                  </p>
                )}
              </div>
              <div className={styles.field}>
                <label htmlFor="f-heirEmail">Heir&apos;s email</label>
                <input
                  id="f-heirEmail"
                  type="email"
                  value={heirEmail}
                  placeholder="aisha@example.com"
                  onChange={(e) => setHeirEmail(e.target.value)}
                  autoComplete="off"
                  aria-invalid={err("heirEmail") ? true : undefined}
                  aria-describedby={err("heirEmail") ? "e-heirEmail" : "h-heirEmail"}
                />
                <small id="h-heirEmail" className={ui.muted}>
                  They accept with the Google account for this email. The last piece is only ever released to that account.
                </small>
                {err("heirEmail") && (
                  <p id="e-heirEmail" className={styles.error} role="alert">
                    {err("heirEmail")}
                  </p>
                )}
              </div>
              <p className={styles.note}>
                <ShardChip shard="a" /> Your heir gets shard A as a printable card. On its own, it reveals nothing.
              </p>
            </>
          )}

          {step === 3 && (
            <>
              <div className={styles.choiceRow} role="radiogroup" aria-label="Check-in interval">
                {INTERVALS.map((d) => (
                  <label key={d} className={styles.choice}>
                    <input type="radio" name="interval" value={d} checked={interval === d} onChange={() => setIntervalDays(d)} />
                    <span>
                      <b>{d}</b> days
                    </span>
                  </label>
                ))}
              </div>
              <div className={styles.choiceRow} role="radiogroup" aria-label="Pulse channel">
                {CHANNELS.map((c) => (
                  <label key={c} className={styles.choice}>
                    <input type="radio" name="channel" value={c} checked={channel === c} onChange={() => setChannel(c)} />
                    <span>{c}</span>
                  </label>
                ))}
              </div>
              <p className={styles.note}>
                <span>
                  Miss <b className={ui.mono}>{MISSES_TO_GRACE}</b> check-ins in a row and a{" "}
                  <b className={ui.mono}>{GRACE_DAYS}-day</b> grace period starts. One tap during grace undoes everything.
                </span>
              </p>
              <p className={`${styles.note} ${styles.worst}`} aria-live="polite">
                With a {interval}-day check-in, nothing can be released until {days} days of complete silence:{" "}
                {MISSES_TO_GRACE} missed check-ins, then {GRACE_DAYS} days of alarms.
              </p>

              <div className={styles.signin}>
                <p className={styles.signinTitle}>
                  Who&apos;s checking in? <span className={styles.demoTag}>Demo</span>
                </p>
                <p className={`${ui.muted} ${styles.small}`}>
                  Every check-in is signed by your own Google account. Our servers can&apos;t sign for you; we just pay the
                  tiny fee, so you never need a crypto wallet. If someone stole your Google account, the worst they could do is
                  keep your vault shut longer.
                </p>
                <button
                  type="button"
                  id="f-signin"
                  className={`${ui.btn} ${ui.light} ${owner ? styles.signedIn : ""}`}
                  onClick={signIn}
                  aria-disabled={owner ? true : undefined}
                  aria-describedby={err("signin") ? "e-signin" : undefined}
                >
                  {owner ? "Signed in ✓" : "Continue with Google"}
                </button>
                {owner && (
                  <p className={styles.signedAs} role="status">
                    Signed in as {owner.account} · your check-in address {shortAddr(owner.address)}
                  </p>
                )}
                {err("signin") && (
                  <p id="e-signin" className={styles.error} role="alert">
                    {err("signin")}
                  </p>
                )}
                <p className={styles.demoNote}>Demo: sign-in is simulated here. No real account is used.</p>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <div className={styles.stage} data-live={stageLive || undefined}>
                <div className={styles.core} data-charged={phase === "charged" || phase === "live" || undefined}>
                  <span className={ui.muted}>vault key</span>
                  <code>{keyText}</code>
                </div>
                <svg className={styles.bolts} viewBox="0 0 300 120" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M150 0 L50 120" />
                  <path d="M150 0 L150 120" />
                  <path d="M150 0 L250 120" />
                </svg>
                <div className={styles.shards}>
                  <div className={styles.shard}>
                    <ShardChip shard="a" />
                    <b>Heir</b>
                    <code>{stageLive && forged ? forged.shardA : "—"}</code>
                  </div>
                  <div className={styles.shard}>
                    <ShardChip shard="b" />
                    <b>You</b>
                    <code>{stageLive ? "kept in this tab. Seal it below." : "—"}</code>
                  </div>
                  <div className={styles.shard}>
                    <ShardChip shard="c" />
                    <b>Chain clock</b>
                    <code>{stageLive ? "locked by the simulated chain clock" : "—"}</code>
                  </div>
                </div>
              </div>
              <p className={`${ui.muted} ${styles.small}`} aria-live="polite">
                {caption}
              </p>
              {error?.field === "switch" && (
                <p className={styles.error} role="alert">
                  {error.message}
                </p>
              )}
              <p className={styles.demoNote}>Demo: the chain clock and key servers are simulated. The encryption and the split are real.</p>

              {forged && phase === "done" && (
                <>
                  <div className={styles.keepsakes}>
                    <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.sm}`} onClick={printCard}>
                      Print the heir&apos;s card
                    </button>
                    <button
                      type="button"
                      className={`${ui.btn} ${ui.ghost} ${ui.sm}`}
                      aria-expanded={sealOpen}
                      onClick={() => setSealOpen((o) => !o)}
                    >
                      Seal my backup (shard B)
                    </button>
                  </div>
                  {!sealedOnce && (
                    <p className={`${ui.muted} ${styles.small} ${styles.after}`}>
                      Shard B exists only in this tab until you seal it. Leave without sealing and it&apos;s gone. You can still
                      check in, but you won&apos;t be able to change your heir or delete the vault.
                    </p>
                  )}
                  {sealOpen && (
                    <div className={styles.seal}>
                      <p className={styles.sealTitle}>Seal your backup</p>
                      <p className={`${ui.muted} ${styles.small}`}>
                        Pick a password only you know. Without it this file is useless, even to your heir. There&apos;s no
                        reset, so write the password down somewhere away from the file.
                      </p>
                      <div className={styles.field}>
                        <label htmlFor="f-pw">Password (10 or more characters)</label>
                        <input
                          id="f-pw"
                          type="password"
                          autoComplete="new-password"
                          value={pw}
                          onChange={(e) => setPw(e.target.value)}
                        />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="f-pw2">Type it again</label>
                        <input
                          id="f-pw2"
                          type="password"
                          autoComplete="new-password"
                          value={pw2}
                          onChange={(e) => setPw2(e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className={`${ui.btn} ${ui.volt} ${ui.sm}`}
                        onClick={() => void doSeal()}
                        disabled={sealing}
                      >
                        {sealing ? "Sealing…" : "Seal and download"}
                      </button>
                      <p className={styles.error} role="alert">
                        {sealErr}
                      </p>
                      <details className={styles.why}>
                        <summary>What is this backup for?</summary>
                        <p>
                          Two things. While you&apos;re alive, it&apos;s your spare piece. And it&apos;s a{" "}
                          <b>break-glass route</b>: keep the file in your safe and the password in your will, or with your
                          lawyer. If the chain or DeadBolt ever goes silent, your heir&apos;s card plus this backup plus the
                          password still opens the vault.
                        </p>
                        <p>
                          Only leave it with someone you&apos;d trust with the vault itself. Together with your heir, they could
                          open it early.
                        </p>
                      </details>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </fieldset>

        <div className={styles.formNav}>
          <button
            type="button"
            className={`${ui.btn} ${ui.ghost}`}
            onClick={() => {
              setError(null);
              setStep(Math.max(1, step - 1));
            }}
            disabled={step === 1 || busy || forged !== null}
          >
            Back
          </button>
          {step === 4 && forged ? (
            <Link className={`${ui.btn} ${ui.volt}`} href="/vitals">
              Open vitals →
            </Link>
          ) : (
            <button type="submit" className={`${ui.btn} ${ui.volt}`} disabled={busy}>
              {step < 4 ? "Next" : busy ? "Throwing…" : "⚡ Throw the switch"}
            </button>
          )}
        </div>
      </form>

      {forged && (
        <HeirCard heirName={forged.heirName} inviteUrl={forged.inviteUrl} claimUrl={forged.claimUrl} shardA={forged.shardA} />
      )}
    </>
  );
}
