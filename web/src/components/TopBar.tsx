"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./TopBar.module.css";

const NAV = [
  { href: "/", label: "Anatomy" },
  { href: "/table", label: "Operate" },
  { href: "/vitals", label: "Vitals" },
  { href: "/claim", label: "Claim" },
] as const;

function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function TopBar() {
  const pathname = usePathname();

  return (
    <header className={styles.topbar}>
      <Link href="/" className={styles.brand} aria-label="DeadBolt home">
        <svg viewBox="0 0 32 32" className={styles.mark} aria-hidden="true">
          <path d="M3 17h6l2.5-7 5 14 3.5-10 2 3H29" />
        </svg>
        <span>DeadBolt</span>
      </Link>

      <nav className={styles.nav} aria-label="Main">
        {NAV.map(({ href, label }) => {
          const on = isActive(pathname, href);
          return (
            <Link key={href} href={href} aria-current={on ? "page" : undefined} data-on={on}>
              {label}
            </Link>
          );
        })}
      </nav>

      {/* Static for now. The demo-mode controls are task 4. */}
      <span className={styles.pill} title="Demo mode compresses time so the whole lifecycle plays in under two minutes">
        <span className={styles.dot} aria-hidden="true" />
        <span>Demo · 1 day = 1 s</span>
      </span>
    </header>
  );
}
