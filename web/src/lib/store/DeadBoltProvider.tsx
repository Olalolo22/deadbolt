"use client";

import { createContext, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { lightning } from "../ui/lightning";
import { toast } from "../ui/toast";
import { DeadBoltRuntime } from "./runtime";

/** Pages that read the chain (requirement 6c.1). */
export const CHAIN_ROUTES = ["/vitals", "/claim", "/pulse", "/invite"] as const;
export const isChainRoute = (pathname: string): boolean =>
  CHAIN_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`));

const SAVE_EVERY_MS = 1500;
const MAX_FRAME_MS = 100; // a backgrounded tab must not jump the demo clock

const Ctx = createContext<DeadBoltRuntime | null>(null);

export function DeadBoltProvider({ children }: { children: ReactNode }) {
  const ref = useRef<DeadBoltRuntime | null>(null);
  if (ref.current === null) {
    // The simulated chain pretends to take a moment: 550 ms to answer, 1.2 s to fail (as the prototype does).
    ref.current = new DeadBoltRuntime({ clock: { readLatencyMs: 550, failLatencyMs: 1200 } });
  }
  const rt = ref.current;
  const pathname = usePathname();

  // load the saved vault, run the clock, save every 1.5 s
  useEffect(() => {
    rt.hydrate();
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(MAX_FRAME_MS, now - last);
      last = now;
      rt.tick(dt);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const saver = setInterval(() => rt.save(), SAVE_EVERY_MS);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(saver);
      rt.save();
      rt.dispose();
    };
  }, [rt]);

  // state changes: a toast, and the lightning flash on release (never for a chain we couldn't read)
  useEffect(
    () =>
      rt.onTransition((_from, to) => {
        if (to === "FLATLINE") toast(`Missed a check-in. ${rt.vault?.channel ?? "Your"} reminder sent.`);
        if (to === "RELEASED") {
          lightning();
          toast("Shard C released. The heir can now claim.");
        }
      }),
    [rt],
  );

  // every chain page opens with a read
  useEffect(() => {
    if (isChainRoute(pathname)) void rt.read();
  }, [rt, pathname]);

  return <Ctx.Provider value={rt}>{children}</Ctx.Provider>;
}

export function useRuntime(): DeadBoltRuntime {
  const rt = useContext(Ctx);
  if (!rt) throw new Error("useRuntime must be used inside <DeadBoltProvider>");
  return rt;
}

/** Subscribe to one primitive derived from the runtime, so a component re-renders only when it changes. */
export function useDeadBolt<T extends string | number | boolean | null>(select: (rt: DeadBoltRuntime) => T): T {
  const rt = useRuntime();
  return useSyncExternalStore(
    rt.subscribe,
    () => select(rt),
    () => select(rt),
  );
}
