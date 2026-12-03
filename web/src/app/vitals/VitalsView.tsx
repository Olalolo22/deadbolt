"use client";

import Link from "next/link";
import { useState } from "react";
import ui from "@/components/ui.module.css";
import { useDeadBolt } from "@/lib/store/DeadBoltProvider";
import { Manage } from "./Manage";
import { Head, LabNotebook, Monitor, Outbox, PulseCard, ShardMap, TimeWarp, Track } from "./Sections";
import styles from "./vitals.module.css";

export function VitalsView() {
  const ready = useDeadBolt((r) => r.ready);
  const has = useDeadBolt((r) => r.vault !== null);
  const [resealOpen, setResealOpen] = useState(false);

  if (!ready) return <div className={styles.loading} aria-busy="true" />;

  if (!has) {
    return (
      <div className={styles.empty}>
        <h1 className={ui.display}>The table is empty.</h1>
        <p className={ui.muted}>No creature yet. Just a cold slab and a faint smell of ozone.</p>
        <Link className={`${ui.btn} ${ui.volt}`} href="/table">
          Go to the operating table
        </Link>
      </div>
    );
  }

  return (
    <div>
      <Head />
      <Monitor />
      <div className={styles.grid}>
        <PulseCard />
        <Track />
        <ShardMap onChangeHeir={() => setResealOpen(true)} />
        <TimeWarp />
        <Manage resealOpen={resealOpen} setResealOpen={setResealOpen} />
        <LabNotebook />
        <Outbox />
      </div>
      <p className={styles.demoNote}>
        Demo: sign-in, the chain clock, the key servers and the messages are simulated in your browser. The encryption, the 2-of-3
        split and the sealed backup are real.
      </p>
    </div>
  );
}
