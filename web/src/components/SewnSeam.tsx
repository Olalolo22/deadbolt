"use client";

import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/lib/ui/motion";
import styles from "./SewnSeam.module.css";

/**
 * A row of red cross-stitches joining two incompatible things.
 * MOTION 2, sewing: sewn left to right, one stitch at a time, when scrolled into view.
 * Without JavaScript, IntersectionObserver, or under reduced motion, it is already sewn.
 */
export function SewnSeam() {
  const ref = useRef<HTMLDivElement>(null);
  const [armed, setArmed] = useState(false);
  const [sewn, setSewn] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || !("IntersectionObserver" in window)) return;
    setArmed(true);
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSewn(true);
          io.disconnect();
        }
      },
      { threshold: 0.22, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return <div ref={ref} className={styles.seam} data-armed={armed || undefined} data-sewn={sewn || undefined} aria-hidden="true" />;
}
