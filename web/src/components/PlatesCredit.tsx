import styles from "./PlatesCredit.module.css";

export function PlatesCredit() {
  return (
    <footer className={styles.footer}>
      <p className={styles.credit}>
        Plates, all public domain: Theodor von Holst, frontispiece to <i>Frankenstein</i> (1831) ·
        Giovanni Aldini, <i>Essai sur le galvanisme</i> (1804), Wellcome Collection, CC BY 4.0 ·{" "}
        <i>A Galvanised Corpse</i> (1836) · Andreas Vesalius, <i>De humani corporis fabrica</i>{" "}
        (1543) · Henry Gray, <i>Anatomy of the Human Body</i> (1918) · Gustave Doré,{" "}
        <i>The Raven</i> (1884). Via{" "}
        <a href="https://commons.wikimedia.org" rel="noopener">
          Wikimedia Commons
        </a>
        .
      </p>
      <div className={styles.foot}>
        <span>DeadBolt · zero-custody digital succession</span>
        <span>
          Simulated for now: sign-in, the chain clock, the key servers and the messages. Don&apos;t
          store real secrets here yet.
        </span>
      </div>
    </footer>
  );
}
