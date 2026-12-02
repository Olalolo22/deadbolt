import styles from "./Toast.module.css";

/** Live region for short confirmations. A later task fills it. */
export function Toast() {
  return <div id="toast" className={styles.toast} role="status" aria-live="polite" />;
}
