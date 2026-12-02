import type { ReactNode } from "react";
import { Etched } from "./Etched";
import styles from "./Scene.module.css";

interface Props {
  image: Parameters<typeof Etched>[0]["image"];
  label?: string;
  className?: string;
  children: ReactNode;
}

/** A page you feel: the engraving is the page, centred text sits on a scrim. */
export function Scene({ image, label, className, children }: Props) {
  return (
    <Etched as="section" image={image} label={label} className={`${styles.scene} ${className ?? ""}`}>
      {children}
    </Etched>
  );
}
