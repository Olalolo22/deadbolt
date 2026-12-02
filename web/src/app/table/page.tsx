import type { Metadata } from "next";
import { EtchedBand } from "@/components/EtchedBand";
import ui from "@/components/ui.module.css";
import { CreateFlow } from "./CreateFlow";
import styles from "./table.module.css";

export const metadata: Metadata = { title: "The operating table · DeadBolt" };

export default function Table() {
  return (
    <>
      <EtchedBand image="aldini">
        <p className={ui.kicker}>The operating table</p>
        <h1 className={`${ui.display} ${styles.title}`}>Assemble your creature.</h1>
        <p>Everything is encrypted in this browser. Your plaintext never leaves the page.</p>
      </EtchedBand>
      <CreateFlow />
    </>
  );
}
