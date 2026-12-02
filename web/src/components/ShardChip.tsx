import styles from "./ShardChip.module.css";

/** A, B or C. The letter carries the meaning; the colour (volt, bone, ether) only echoes it. */
export function ShardChip({ shard }: { shard: "a" | "b" | "c" }) {
  return (
    <span className={`${styles.chip} ${styles[shard]}`} role="img" aria-label={`Shard ${shard.toUpperCase()}`}>
      <span aria-hidden="true">{shard.toUpperCase()}</span>
    </span>
  );
}
