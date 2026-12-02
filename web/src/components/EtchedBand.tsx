import type { ReactNode } from "react";
import { Etched } from "./Etched";
import styles from "./EtchedBand.module.css";

/**
 * The only imagery allowed on pages you use (Operating Table, Vitals): a faint etched band behind the
 * page title. Never behind forms, the monitor or the controls.
 */
export function EtchedBand({ image, children, className }: { image: Parameters<typeof Etched>[0]["image"]; children: ReactNode; className?: string }) {
  return (
    <Etched image={image} className={`${styles.band} ${className ?? ""}`}>
      {children}
    </Etched>
  );
}
