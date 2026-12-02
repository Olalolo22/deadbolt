"use client";

import { useDeadBolt, useRuntime } from "@/lib/store/DeadBoltProvider";
import styles from "./TopBar.module.css";

/** SIMULATED clock label. Tapping it toggles demo time and real time. */
export function DemoPill() {
  const rt = useRuntime();
  const label = useDeadBolt((r) => r.clock.pillLabel());
  const demo = useDeadBolt((r) => r.clock.isDemo && r.clock.currentSpeed > 0);

  return (
    <button
      type="button"
      className={styles.pill}
      data-demo={demo}
      aria-label={`${label}. Simulated clock. Tap to switch between demo time and real time.`}
      title="Demo mode compresses time so the whole lifecycle plays in under two minutes. The clock is simulated."
      onClick={() => rt.clock.toggleDemo()}
    >
      <span className={styles.dot} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
