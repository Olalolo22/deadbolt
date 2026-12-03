"use client";

// The bridge between the Raven and the page on screen. Pages publish the few flags the guide reads
// (create step, signed in, forged, checked in here, revealed) and register the page actions they own.
// A page clears its flags and handlers when it unmounts, so the guide only ever sees the page in front of it.
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { PageAction } from "./guide";

export interface PageFlags {
  step: number;
  forged: boolean;
  ownerSignedIn: boolean;
  pulsedHere: boolean;
  revealed: boolean;
}

export const DEFAULT_FLAGS: PageFlags = { step: 1, forged: false, ownerSignedIn: false, pulsedHere: false, revealed: false };

let flags: PageFlags = DEFAULT_FLAGS;
const listeners = new Set<() => void>();
const handlers = new Map<PageAction, () => void | Promise<void>>();

const emit = () => listeners.forEach((l) => l());

export function setPageFlags(next: Partial<PageFlags>): void {
  const merged = { ...flags, ...next };
  if ((Object.keys(merged) as (keyof PageFlags)[]).every((k) => merged[k] === flags[k])) return;
  flags = merged;
  emit();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function usePageFlags(): PageFlags {
  return useSyncExternalStore(subscribe, () => flags, () => DEFAULT_FLAGS);
}

/** Publish this page's flags while it is mounted; put the defaults back when it leaves. */
export function usePublishFlags(mine: Partial<PageFlags>): void {
  const key = JSON.stringify(mine);
  useEffect(() => {
    setPageFlags(JSON.parse(key) as Partial<PageFlags>);
  }, [key]);
  const keys = useRef(Object.keys(mine) as (keyof PageFlags)[]);
  useEffect(
    () => () => {
      const reset: Partial<PageFlags> = {};
      for (const k of keys.current) (reset as Record<string, unknown>)[k] = DEFAULT_FLAGS[k];
      setPageFlags(reset);
    },
    [],
  );
}

/**
 * Register what the Raven's button can ask this page to do. The functions may change every render;
 * the latest one is always called.
 */
export function useGuideHandlers(map: Partial<Record<PageAction, () => void | Promise<void>>>): void {
  const latest = useRef(map);
  latest.current = map;
  const names = Object.keys(map).sort().join("|");
  useEffect(() => {
    const own = names.split("|").filter(Boolean) as PageAction[];
    for (const n of own) handlers.set(n, () => latest.current[n]?.());
    return () => own.forEach((n) => handlers.delete(n));
  }, [names]);
}

/** Run a page action. Returns false if the page that owns it isn't on screen. */
export async function runPageAction(name: PageAction): Promise<boolean> {
  const h = handlers.get(name);
  if (!h) return false;
  await h();
  return true;
}
