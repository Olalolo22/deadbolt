"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import ui from "@/components/ui.module.css";
import { inviteTokenFromHash } from "@/lib/keepsakes";
import { acceptInvite, inviteKind } from "@/lib/store/invite";
import { useDeadBolt, useRuntime } from "@/lib/store/DeadBoltProvider";
import { useGuideHandlers } from "@/lib/guide/bridge";
import { toast } from "@/lib/ui/toast";
import styles from "./invite.module.css";

/** The code is in the link's fragment (#t=…), which the browser never sends to a server. */
function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}
const readHash = () => inviteTokenFromHash(window.location.hash);

export function InviteView() {
  const rt = useRuntime();
  const token = useSyncExternalStore(subscribeHash, readHash, () => "");
  const ready = useDeadBolt((r) => r.ready);
  const kind = useDeadBolt((r) => inviteKind(r.vault, token));
  const heirName = useDeadBolt((r) => r.vault?.heirName ?? "");
  const owner = useDeadBolt((r) => r.vault?.owner?.account ?? "Someone who cares about you");
  const intervalDays = useDeadBolt((r) => r.vault?.intervalDays ?? 30);
  const accepted = useDeadBolt((r) => r.vault?.heir.accepted ?? false);
  const account = useDeadBolt((r) => r.vault?.heir.account ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onAccept() {
    setError("");
    setBusy(true);
    const res = await acceptInvite(rt, token);
    setBusy(false);
    if (!res.ok) return setError(res.message);
    toast("Invitation accepted (simulated sign-in).");
  }

  useGuideHandlers({ "invite.accept": onAccept });

  if (!ready) return <div className={styles.loading} aria-busy="true" />;

  const valid = kind === "valid";
  return (
    <div className={styles.invite}>
      <p className={ui.kicker}>
        {kind === "none"
          ? "No invitation"
          : kind === "withdrawn"
            ? "Invitation withdrawn"
            : kind === "incomplete"
              ? "Invitation link incomplete"
              : `A message for ${heirName}`}
      </p>
      <div className={styles.letter}>
        <h1 className={`${ui.display} ${styles.head}`}>
          {kind === "none"
            ? "Nothing here yet."
            : kind === "withdrawn"
              ? "This invitation is no longer active."
              : kind === "incomplete"
                ? "Use the link on your card."
                : "You've been named."}
        </h1>
        <div className={styles.body}>
          {kind === "none" && <p>There&apos;s no vault on this device, so there&apos;s no invitation to accept.</p>}
          {kind === "withdrawn" && (
            <p>
              The person who sent it changed their plans, so there&apos;s nothing for you to do here. If they&apos;ve named you
              again, they&apos;ll give you a new card with a new link.
            </p>
          )}
          {kind === "incomplete" && (
            <p>This link is missing its code. Open the exact link printed on the card you were given.</p>
          )}
          {valid && (
            <>
              <p>
                {owner} has used DeadBolt to leave you something private. Nothing happens now, and there&apos;s nothing for you to
                do except one tap below.
              </p>
              <p>What this means:</p>
              <ul>
                <li>They check in every {intervalDays} days. As long as they do, nothing is ever released.</li>
                <li>
                  If they go silent for a long time (3 missed check-ins, then 14 days of alarms), you&apos;ll be told, and
                  you&apos;ll be able to open what they left.
                </li>
                <li>
                  You&apos;ll need two things then: the card they gave you, and the Google account you accept with now.
                </li>
              </ul>
              <p>Keep the card somewhere safe. On its own it opens nothing.</p>
            </>
          )}
        </div>
      </div>

      {valid && !accepted && (
        <button type="button" className={`${ui.btn} ${ui.light}`} onClick={() => void onAccept()} disabled={busy}>
          Accept with Google
        </button>
      )}
      <p className={styles.error} role="alert">
        {error}
      </p>
      <p className={styles.done} role="status" hidden={!(valid && accepted)}>
        {valid && accepted ? `Accepted as ${account}. You can close this page. We hope you never need it.` : ""}
      </p>
      {kind === "none" && (
        <Link className={`${ui.btn} ${ui.volt}`} href="/table">
          Go to the operating table
        </Link>
      )}
      <p className={styles.demoNote}>
        Demo: this is the page the link on the heir&apos;s card opens. Sign-in is simulated; the invitation code never leaves this
        browser.
      </p>
    </div>
  );
}
