import styles from "./Flash.module.css";

/**
 * Full-screen lightning layer. Reserved for throwing the switch, shard C release and the reveal.
 * Triggered by `lightning()` from `@/lib/ui/lightning`, which sets data-go on this element.
 */
export function Flash() {
  return <div id="flash" className={styles.flash} aria-hidden="true" />;
}
