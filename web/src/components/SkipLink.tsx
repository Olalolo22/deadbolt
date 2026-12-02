import styles from "./SkipLink.module.css";

export function SkipLink() {
  return (
    <a className={styles.skip} href="#app">
      Skip to content
    </a>
  );
}
