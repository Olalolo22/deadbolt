"use client";

import { useDeadBolt, useRuntime } from "@/lib/store/DeadBoltProvider";
import styles from "./TopBar.module.css";

/** Demo only: cut or restore the simulated chain, so judges can watch what DeadBolt refuses to guess. */
export function ChainToggle() {
  const rt = useRuntime();
  const cut = useDeadBolt((r) => r.cut);
  const demo = useDeadBolt((r) => r.clock.isDemo);
  if (!demo && !cut) return null;
  return (
    <button
      type="button"
      className={styles.cut}
      aria-pressed={cut}
      title="Demo only. Simulates the chain going quiet."
      onClick={() => rt.setCut(!cut)}
    >
      {cut ? "Restore the chain" : "Cut the chain"}
    </button>
  );
}
