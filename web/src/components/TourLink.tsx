"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { setGuideHushed } from "./Raven";

/** "Run the 60-second experiment": also wakes the Raven if it was hushed, so the tour has its guide. */
export function TourLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={className} onClick={() => setGuideHushed(false)}>
      {children}
    </Link>
  );
}
