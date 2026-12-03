"use client";

import Link from "next/link";
import { ChainToggle } from "@/components/ChainToggle";
import { Ecg } from "@/components/Ecg";
import { EtchedBand } from "@/components/EtchedBand";
import { ShardChip } from "@/components/ShardChip";
import ui from "@/components/ui.module.css";
import type { EcgMode } from "@/lib/ecg";
import { inviteUrl } from "@/lib/keepsakes";
import { dayStamp, type LifecycleState } from "@/lib/lifecycle";
import { asOutbox, messageFor, type Block, type Mail } from "@/lib/messages";
import { useDeadBolt, useRuntime } from "@/lib/store/DeadBoltProvider";
import { checkIn } from "@/lib/store/manage";
import { lifecycleOf, type DeadBoltRuntime } from "@/lib/store/runtime";
import { toast } from "@/lib/ui/toast";
import { BADGE_TEXT, hudOf, pulseHint, trackOf } from "@/lib/vitals";
import styles from "./vitals.module.css";

const stateOf = (r: DeadBoltRuntime): LifecycleState => r.display()?.state ?? "ALIVE";
const missedOf = (r: DeadBoltRuntime): number => r.display()?.missed ?? 0;
const hudFor = (r: DeadBoltRuntime) =>
  r.vault ? hudOf(lifecycleOf(r.vault), r.connection.seen, r.vault.channel, missedOf(r)) : null;

/** Everything on a chain page dims while we only know the last answer, and pulses gently while reading. */
const dim = (status: string) => (status === "ok" ? undefined : status);

export function Head() {
  const heir = useDeadBolt((r) => r.vault?.heirName ?? "");
  const state = useDeadBolt(stateOf);
  const headline = useDeadBolt((r) => r.display()?.headline ?? "");
  const status = useDeadBolt((r) => r.connection.status);
  const day = useDeadBolt((r) => r.display()?.lastSeenDay ?? "");
  const lastSeen = status === "unreachable";

  return (
    <EtchedBand image="corpse">
      <div className={styles.headRow}>
        <div>
          <p className={ui.kicker}>Vitals · for {heir}</p>
          <h1 className={`${ui.display} ${styles.headline}`} data-chain={dim(status)}>
            {status === "reading" ? "Checking the chain…" : headline}
          </h1>
        </div>
        <span
          className={styles.badge}
          data-testid="state-badge"
          data-state={state}
          data-chain={dim(status)}
          aria-label={lastSeen ? `${BADGE_TEXT[state]}, last seen ${day}` : undefined}
        >
          {BADGE_TEXT[state]}
          {lastSeen ? " · last seen" : ""}
        </span>
      </div>
    </EtchedBand>
  );
}

export function Monitor() {
  const state = useDeadBolt(stateOf);
  const status = useDeadBolt((r) => r.connection.status);
  const dueLabel = useDeadBolt((r) => hudFor(r)?.dueLabel ?? "");
  const dueValue = useDeadBolt((r) => hudFor(r)?.dueValue ?? "");
  const since = useDeadBolt((r) => hudFor(r)?.since ?? "");
  const channel = useDeadBolt((r) => hudFor(r)?.channel ?? "");

  return (
    <div className={styles.monitor} data-state={state}>
      <Ecg mode={state as EcgMode} height={180} />
      <div className={styles.hud} data-chain={dim(status)}>
        <div>
          <small>{dueLabel}</small>
          <b>{dueValue}</b>
        </div>
        <div>
          <small>since last pulse</small>
          <b>{since}</b>
        </div>
        <div>
          <small>channel</small>
          <b>{channel}</b>
        </div>
      </div>
    </div>
  );
}

export function PulseCard() {
  const rt = useRuntime();
  const state = useDeadBolt(stateOf);
  const missed = useDeadBolt(missedOf);
  const released = state === "RELEASED";
  const urgent = state === "FLATLINE" || state === "GRACE";

  async function onPulse() {
    const res = await checkIn(rt);
    if (res.ok) {
      toast("Check-in signed. Still alive. The raven looks disappointed.");
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(30);
    } else {
      toast(res.message);
    }
  }

  return (
    <div className={`${styles.card} ${styles.pulseCard}`}>
      <button type="button" className={styles.pulseBtn} data-urgent={urgent || undefined} disabled={released} onClick={() => void onPulse()}>
        <span className={styles.ring} aria-hidden="true" />
        <span>I&apos;m alive</span>
      </button>
      <p className={`${ui.muted} ${styles.small}`} aria-live="polite">
        {pulseHint(state, missed)}
      </p>
      <Link className={ui.link} href="/pulse">
        Open the check-in page your email links to →
      </Link>
    </div>
  );
}

export function Track() {
  const state = useDeadBolt(stateOf);
  const key = useDeadBolt((r) => {
    if (!r.vault) return "";
    const t = trackOf(lifecycleOf(r.vault), r.connection.seen);
    return [t.fill, t.missedLeft, t.missedWidth, t.graceLeft, t.graceWidth, t.cursor].join("|");
  });
  const [fill, missedLeft, missedWidth, graceLeft, graceWidth, cursor] = key.split("|").map(Number) as [number, number, number, number, number, number];
  const steps: [LifecycleState, string][] = [
    ["ALIVE", "Alive"],
    ["FLATLINE", "Flatline"],
    ["GRACE", "Grace"],
    ["RELEASED", "Resurrected"],
  ];

  return (
    <div className={styles.card}>
      <h2 className={styles.cardTitle}>Lifecycle</h2>
      <div className={styles.track} role="img" aria-label={`Lifecycle: ${BADGE_TEXT[state].toLowerCase()}`}>
        <div className={styles.trackFill} style={{ width: `${fill}%` }} />
        <div className={styles.trackMissed} style={{ left: `${missedLeft}%`, width: `${missedWidth}%` }} />
        <div className={styles.trackGrace} style={{ left: `${graceLeft}%`, width: `${graceWidth}%` }} />
        <div className={styles.trackCursor} style={{ left: `calc(${cursor}% - 1px)` }} />
      </div>
      <div className={styles.legend}>
        <span>last pulse</span>
        <span>grace</span>
        <span>release</span>
      </div>
      <div className={styles.stepsMini}>
        {steps.map(([s, label]) => (
          <span key={s} data-st={s} data-on={state === s || undefined} aria-current={state === s ? "step" : undefined}>
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ShardMap({ onChangeHeir }: { onChangeHeir: () => void }) {
  const heir = useDeadBolt((r) => r.vault?.heirName ?? "");
  const accepted = useDeadBolt((r) => r.vault?.heir.accepted ?? false);
  const account = useDeadBolt((r) => r.vault?.heir.account ?? "");
  const state = useDeadBolt(stateOf);
  const sealed = useDeadBolt((r) => r.lastSealedBackup !== null);
  const pending = useDeadBolt((r) => r.keepsakes !== null);
  const inviteHref = useDeadBolt((r) => (r.vault ? inviteUrl("", r.vault.inviteToken) : "/invite"));
  const released = state === "RELEASED";

  return (
    <div className={styles.card}>
      <h2 className={styles.cardTitle}>Shard map</h2>
      <ul className={styles.shardMap}>
        <li>
          <ShardChip shard="a" /> <span>{heir}</span>
          <em data-ok={accepted || undefined}>{accepted ? "accepted" : "invited"}</em>
        </li>
        <li>
          <ShardChip shard="b" /> You
          <em>{sealed ? "sealed" : pending ? "not sealed yet" : "safe"}</em>
        </li>
        <li>
          <ShardChip shard="c" /> Chain clock
          <em data-hot={released || undefined}>{released ? "released" : "locked"}</em>
        </li>
      </ul>
      <p className={styles.heirStatus} data-warn={!accepted || undefined}>
        {accepted ? (
          <>
            {heir} accepted as {account}. Not them?{" "}
            <button type="button" className={styles.inlineLink} onClick={onChangeHeir}>
              Change your heir
            </button>
            .
          </>
        ) : (
          <>{heir} hasn&apos;t accepted yet. Until they do, the chain can&apos;t release anything to them.</>
        )}
      </p>
      <Link className={ui.link} href={inviteHref}>
        See the heir&apos;s invitation →
      </Link>
    </div>
  );
}

const SPEEDS: [0 | 1 | 5, string][] = [
  [0, "Pause"],
  [1, "1 day/s"],
  [5, "5 days/s"],
];

export function TimeWarp() {
  const rt = useRuntime();
  const speed = useDeadBolt((r) => (r.clock.isDemo ? r.clock.currentSpeed : -1));
  return (
    <div className={styles.card}>
      <h2 className={styles.cardTitle}>
        Time warp <span className={ui.muted}>(demo)</span>
      </h2>
      <div className={styles.warp}>
        {SPEEDS.map(([s, label]) => (
          <button key={s} type="button" className={styles.chip} data-on={speed === s || undefined} aria-pressed={speed === s} onClick={() => { rt.clock.setSpeed(s); rt.touch(); }}>
            {label}
          </button>
        ))}
        <button type="button" className={styles.chip} onClick={() => rt.jumpToGrace()}>
          Skip to grace
        </button>
        <button type="button" className={styles.chip} onClick={() => rt.jumpToRelease()}>
          Skip to release
        </button>
        <ChainToggle />
      </div>
      <p className={`${ui.muted} ${styles.small} ${styles.simNote}`}>The clock is simulated. Skipping moves the chain&apos;s clock, even while we can&apos;t read it.</p>
    </div>
  );
}

export function LabNotebook() {
  const rt = useRuntime();
  useDeadBolt((r) => `${r.vault?.log.length ?? 0}|${r.vault?.log.at(-1)?.msg ?? ""}`);
  const v = rt.vault;
  if (!v) return null;
  return (
    <div className={`${styles.card} ${styles.wide}`}>
      <h2 className={styles.cardTitle}>Lab notebook</h2>
      <ol className={styles.log} aria-label="Lab notebook, newest first">
        {[...v.log].reverse().map((e, i) => (
          <li key={`${v.log.length - i}`} data-kind={e.kind || undefined}>
            <time>{dayStamp(v.born, e.t)}</time>
            <span>{e.msg}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function MailBlock({ b }: { b: Block }) {
  switch (b.t) {
    case "p":
      return <p>{b.text}</p>;
    case "button":
      return (
        <a className={`${styles.mailBtn} ${b.alarm ? styles.mailAlarm : ""}`} href={b.href}>
          {b.label}
        </a>
      );
    case "ol":
      return (
        <ol>
          {b.items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ol>
      );
    case "sign":
      return <p className={styles.mailSign}>{b.text}</p>;
  }
}

function MailView({ mail }: { mail: Mail }) {
  return (
    <div className={styles.mail}>
      <div className={styles.mailHead}>
        <b>From</b>
        {mail.from}
        <br />
        <b>To</b>
        {mail.to}
        <br />
        <b>Subject</b>
        {mail.subject}
      </div>
      <div className={styles.mailBody}>
        {mail.body.map((b, i) => (
          <MailBlock key={i} b={b} />
        ))}
      </div>
      {mail.short && (
        <div className={styles.mailShort}>
          <p>
            <b>Telegram / SMS version:</b>
          </p>
          <p>{mail.short}</p>
        </div>
      )}
    </div>
  );
}

export function Outbox() {
  const rt = useRuntime();
  useDeadBolt((r) => `${r.vault?.outbox.length ?? 0}|${r.vault?.heir.accepted}|${r.vault?.inviteToken}`);
  const v = rt.vault;
  if (!v) return null;
  const box = asOutbox(v).sort((a, b) => b.t - a.t);
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <div className={`${styles.card} ${styles.wide}`}>
      <h2 className={styles.cardTitle}>
        Outbox <span className={ui.muted}>(what DeadBolt has sent so far)</span>
      </h2>
      {box.length === 0 && (
        <p className={`${ui.muted} ${styles.small}`}>Nothing yet. DeadBolt stays quiet while you keep checking in.</p>
      )}
      <ol className={styles.outbox}>
        {box.map((m) => {
          const mail = messageFor(v, m, origin);
          return (
            <li key={`${m.cycle}-${m.kind}`}>
              <details>
                <summary>
                  <span className={styles.obMeta}>
                    {dayStamp(v.born, m.t)} · {mail.via} → {mail.to}
                  </span>
                  <span className={styles.obSubject} data-tone={mail.tone || undefined}>
                    {mail.subject}
                  </span>
                </summary>
                <MailView mail={mail} />
              </details>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
