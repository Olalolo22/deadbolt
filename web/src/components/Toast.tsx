"use client";

import { useSyncExternalStore } from "react";
import { getServerToast, getToast, subscribeToast } from "@/lib/ui/toast";
import styles from "./Toast.module.css";

/** Live region for short confirmations. Call `toast("…")` from `@/lib/ui/toast`. */
export function Toast() {
  const { message, show } = useSyncExternalStore(subscribeToast, getToast, getServerToast);
  return (
    <div id="toast" className={styles.toast} role="status" aria-live="polite" data-show={show}>
      {message}
    </div>
  );
}
