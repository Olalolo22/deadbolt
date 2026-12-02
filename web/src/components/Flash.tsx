import styles from "./Flash.module.css";

/**
 * Full-screen lightning layer. Reserved for throwing the switch, shard C
 * release and the reveal. Hidden and inert until a later task adds lightning().
 */
export function Flash() {
  return <div id="flash" className={styles.flash} aria-hidden="true" />;
}
