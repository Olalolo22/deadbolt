import styles from "./Stepper.module.css";

/** Four steps with a visible stepper. `current` is 1-based. State is also in words for screen readers. */
export function Stepper({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <ol className={styles.stepper} aria-label="Progress">
      {steps.map((label, i) => {
        const n = i + 1;
        const status = n === current ? "on" : n < current ? "done" : "todo";
        return (
          <li key={label} data-status={status} aria-current={n === current ? "step" : undefined}>
            {label}
            {status !== "todo" && <span className={styles.sr}>{status === "done" ? " (done)" : " (current step)"}</span>}
          </li>
        );
      })}
    </ol>
  );
}
