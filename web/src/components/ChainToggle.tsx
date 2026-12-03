"use client";

import { useDeadBolt, useRuntime } from "@/lib/store/DeadBoltProvider";
import styles from "./ChainToggle.module.css";

/** Demo only, in Time warp: cut or restore the simulated chain, so judges can watch what DeadBolt refuses to guess. */
export function ChainToggle() {
  const rt = useRuntime();
  const cut = useDeadBolt((r) => r.cut);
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
