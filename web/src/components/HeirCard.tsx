"use client";

import { createPortal } from "react-dom";
import styles from "./HeirCard.module.css";

interface Props {
  heirName: string;
  inviteUrl: string;
  claimUrl: string;
  /** Shard A, "DB1-1-…". On its own it opens nothing. */
  shardA: string;
}

/**
 * The printable heir's card. It lives on <body> and is hidden on screen; globals.css hides everything
 * else when printing. React escapes every value, so a heir name can't inject markup.
 */
export function HeirCard({ heirName, inviteUrl, claimUrl, shardA }: Props) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <section className={styles.card} data-print-only aria-hidden="true">
      <div className={styles.hc}>
        <p className={styles.top}>HERE RESTS A KEY</p>
        <h1>For {heirName}</h1>
        <p>
          Someone who cares about you used DeadBolt to leave you something private. This card is your half of the key. On
          its own it opens nothing, so it&apos;s safe to keep in a drawer.
        </p>
        <h2>Do this now</h2>
        <ol>
          <li>
            Open <b>{inviteUrl}</b>
          </li>
          <li>
            Press <b>Accept with Google</b>. That account is the only one the last piece will ever be released to.
          </li>
        </ol>
        <h2>When the time comes</h2>
        <ol>
          <li>DeadBolt will let you know when the vault opens.</li>
          <li>
            Go to <b>{claimUrl}</b>
          </li>
          <li>
            Sign in with the same Google account, type or paste the code below, then press <b>Reanimate</b>.
          </li>
        </ol>
        <p className={styles.code}>{shardA}</p>
        <p className={styles.foot}>Keep this card private. Don&apos;t photograph it or post it online.</p>
      </div>
    </section>,
    document.body,
  );
}
