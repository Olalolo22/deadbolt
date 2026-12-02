"use client";

import { usePathname } from "next/navigation";
import { isChainRoute, useDeadBolt, useRuntime } from "@/lib/store/DeadBoltProvider";
import styles from "./TopBar.module.css";

/** Shared by every chain page: "Reading…" until the chain answers, a red banner when it can't be reached. */
export function ChainBanner() {
  const rt = useRuntime();
  const pathname = usePathname();
  const status = useDeadBolt((r) => r.connection.status);
  const hasVault = useDeadBolt((r) => r.vault !== null);
  const day = useDeadBolt((r) => r.display()?.lastSeenDay ?? "");
  const show = status !== "ok" && hasVault && isChainRoute(pathname);

  // a live region must exist before its text changes, so it is always rendered
  return (
    <div className={styles.banner} data-down={status === "unreachable"} role="status" aria-live="polite" hidden={!show}>
      {show && (
        <>
          <span className={styles.chainDot} aria-hidden="true" />
          <span className={styles.bannerMsg}>
            {status === "reading"
              ? "Reading your vault from the chain…"
              : `Can't reach the chain. Showing what it last told us (${day}). Nothing is released, claimed or checked in on a guess.`}
          </span>
          {status === "unreachable" && (
            <button type="button" className={styles.retry} onClick={() => void rt.retryNow()}>
              Try again
            </button>
          )}
        </>
      )}
    </div>
  );
}
