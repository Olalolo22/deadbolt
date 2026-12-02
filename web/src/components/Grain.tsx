import styles from "./Grain.module.css";

/** Film grain and scanlines at about 6% opacity. Decoration only. */
export function Grain() {
  return <div className={styles.grain} aria-hidden="true" />;
}
