"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PLATES, type PlateName } from "@/lib/plates";
import { prefersReducedMotion } from "@/lib/ui/motion";
import styles from "./Etched.module.css";

interface Props {
  image: PlateName;
  as?: "div" | "section";
  className?: string;
  /** "Developing": the plate goes from faint and soft to sharp when scrolled into view. Default on. */
  develop?: boolean;
  /** Keep only the ink of the plate, recoloured bone (needs <InkFilter /> on the page). For the organ specimens. */
  ink?: boolean;
  label?: string;
  children?: ReactNode;
}

/**
 * A full-bleed inverted engraving behind its content (::before), with a scrim (::after) for legibility.
 * The image is a CSS background, so if it fails to load the section is simply plain black.
 * Without JavaScript or IntersectionObserver, or under reduced motion, the plate is always fully developed.
 */
export function Etched({ image, as: Tag = "div", className, develop = true, ink = false, label, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [dev, setDev] = useState(false);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!develop || !el || prefersReducedMotion() || !("IntersectionObserver" in window)) return;
    setDev(true);
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.22, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [develop]);

  return (
    <Tag
      ref={ref as never}
      className={`${styles.etched} ${ink ? styles.ink : ""} ${className ?? ""}`}
      data-dev={dev && !seen ? "true" : undefined}
      aria-label={label}
      style={{ "--etch": `url("${PLATES[image]}")` } as CSSProperties}
    >
      {children}
    </Tag>
  );
}

/** Defines the #ink filter used by `ink` plates: dark ink becomes opaque, pale paper becomes transparent, recoloured bone-white. */
export function InkFilter() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <filter id="ink" colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values="0 0 0 0 0.93  0 0 0 0 0.90  0 0 0 0 0.84  -0.468 -1.573 -0.159 1.7 0" />
      </filter>
    </svg>
  );
}
