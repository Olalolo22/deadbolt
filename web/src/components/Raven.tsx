"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { usePageFlags, runPageAction } from "@/lib/guide/bridge";
import { guideFor, type GuideAction } from "@/lib/guide/guide";
import { inviteUrl } from "@/lib/keepsakes";
import { useDeadBolt, useRuntime } from "@/lib/store/DeadBoltProvider";
import type { DeadBoltRuntime } from "@/lib/store/runtime";
import { toast } from "@/lib/ui/toast";
import ui from "./ui.module.css";
import styles from "./Raven.module.css";

// ---- hushed: a small bird button instead of the bubble. Remembered on this device. ----
const HUSH_KEY = "deadbolt.guide.hushed";
let hushed = false;
let loaded = false;
const hushListeners = new Set<() => void>();
function readHushed(): boolean {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    try {
      hushed = localStorage.getItem(HUSH_KEY) === "1";
    } catch {
      /* private mode: start open */
    }
  }
  return hushed;
}
export function setGuideHushed(v: boolean): void {
  readHushed();
  hushed = v;
  try {
    localStorage.setItem(HUSH_KEY, v ? "1" : "0");
  } catch {
    /* nothing to do */
  }
  hushListeners.forEach((l) => l());
}
const subscribeHush = (fn: () => void) => {
  hushListeners.add(fn);
  return () => hushListeners.delete(fn);
};

/** Run the Raven's action. Everything here goes through the same paths the page's own buttons use. */
async function run(a: GuideAction, rt: DeadBoltRuntime, push: (href: string) => void) {
  switch (a.type) {
    case "go":
      return push(a.href);
    case "invite":
      return push(rt.vault ? inviteUrl("", rt.vault.inviteToken) : "/invite");
    case "jump":
      if (a.to === "miss") rt.jumpToMiss();
      else if (a.to === "grace") rt.jumpToGrace();
      else rt.jumpToRelease();
      return;
    case "restore":
      if (rt.cut) {
        rt.setCut(false);
        toast("Chain restored (demo). Reading it again…");
      } else void rt.retryNow();
      return;
    case "startOver":
      if (rt.cut) rt.setCut(false);
      rt.clearVault();
      toast("Fresh table. Run it again whenever you like.");
      return push("/");
    case "page":
      await runPageAction(a.name);
      return;
  }
}

/** The Raven guide (requirement 7b): one short line for the route and state, and one action. */
export function Raven() {
  const rt = useRuntime();
  const router = useRouter();
  const pathname = usePathname();
  const id = useId();
  const flags = usePageFlags();
  const isHushed = useSyncExternalStore(subscribeHush, readHushed, () => false);

  const hasVault = useDeadBolt((r) => r.vault !== null);
  const state = useDeadBolt((r) => r.display()?.state ?? "ALIVE");
  const chain = useDeadBolt((r) => r.connection.status);
  const heirName = useDeadBolt((r) => r.vault?.heirName ?? "");
  const heirAccepted = useDeadBolt((r) => r.vault?.heir.accepted ?? false);
  const heirSignedIn = useDeadBolt((r) => r.heirSignedIn);

  const guide = guideFor({ route: pathname, ...flags, hasVault, state, chain, heirName, heirAccepted, heirSignedIn });

  // the bird hops and the bubble rises each time the line changes (both off under reduced motion)
  const bird = useRef<HTMLButtonElement>(null);
  const text = useRef<HTMLDivElement>(null);
  useEffect(() => {
    for (const [el, attr] of [
      [bird.current, "data-hop"],
      [text.current, "data-swap"],
    ] as const) {
      if (!el) continue;
      el.removeAttribute(attr);
      void el.offsetWidth;
      el.setAttribute(attr, "true");
    }
  }, [guide.text]);

  // on phones the bubble sits over the bottom of the page: give the page room so nothing is hidden under it
  useEffect(() => {
    if (isHushed) delete document.body.dataset.guideOpen;
    else document.body.dataset.guideOpen = "true";
    return () => {
      delete document.body.dataset.guideOpen;
    };
  }, [isHushed]);

  const bubbleId = `${id}-bubble`;
  return (
    <aside className={styles.guide} aria-label="Guide">
      <div id={bubbleId} className={styles.bubble} hidden={isHushed}>
        <p className={styles.name}>
          The Raven <span>· your guide</span>
        </p>
        {/* a live region must exist before its text changes, so it stays mounted while the line swaps */}
        <div role="status" aria-live="polite">
          <div ref={text} className={styles.swapBox} data-swap>
            <p className={styles.text}>{guide.text}</p>
          </div>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={`${ui.btn} ${ui.volt} ${ui.sm} ${styles.do}`}
            data-testid="raven-do"
            onClick={() => void run(guide.action, rt, (href) => router.push(href))}
          >
            {guide.label}
          </button>
          <button type="button" className={`${ui.link} ${styles.hush}`} onClick={() => setGuideHushed(true)}>
            Hush
          </button>
        </div>
      </div>
      <button
        ref={bird}
        type="button"
        className={styles.bird}
        aria-label={isHushed ? "Ask the raven what to do next" : "Hush the raven"}
        aria-expanded={!isHushed}
        aria-controls={bubbleId}
        onClick={() => setGuideHushed(!isHushed)}
      >
        <svg viewBox="3 6 61 56" aria-hidden="true" focusable="false">
          <path
            d="M8 59 L17 50 C14 44 15 37 20 32 C25 27 31 23 35 20 C35 16 37 12 41 10.5 C45 9 49 10 51 13 L62 17.5 L51 20 C51.5 25 50 29.5 47.5 32.5 C46.5 39.5 41 45.5 33 48.5 L22 54 Z"
            fill="#0b0f0d"
            stroke="#c9c1ae"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M22 40 C29 43.5 37 42 43.5 35.5" stroke="#c9c1ae" strokeWidth="1.1" fill="none" strokeDasharray="2 2" />
          <path d="M30 49.5 L29 58.5 M35 47.8 L36 58.5" stroke="#c9c1ae" strokeWidth="1.9" strokeLinecap="round" fill="none" />
          <circle cx="45.6" cy="14.6" r="2.3" fill="#9dff3a" />
        </svg>
      </button>
    </aside>
  );
}
