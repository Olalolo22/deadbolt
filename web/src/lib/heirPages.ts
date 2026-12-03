// What the three heir/owner link pages say, as pure functions of what the last chain answer told us.
// Claim (/claim), Invitation (/invite) and Check-in (/pulse). No React, no clock: easy to test.
import type { ChainStatus } from "./clock/connection";
import { DAY, MISSES_TO_GRACE, type LifecycleState } from "./lifecycle";

// ---------------------------------------------------------------- /claim

export interface ClaimInput {
  hasVault: boolean;
  heirName: string;
  accepted: boolean;
  /** The account the heir accepted with, if they did. */
  account: string | null;
  status: ChainStatus;
  /** From the last chain answer only. */
  state: LifecycleState;
  signedIn: boolean;
  /** The shard C the chain released to the signed-in heir. */
  shardC: string | null;
  /** "12d 4h": how long until release if no check-in arrives. */
  opensIn: string;
}

export interface ClaimView {
  tombName: string;
  tombMeta: string;
  /** The violet crack. Only when the chain itself said RELEASED and we can still read it (or the heir already has C). */
  open: boolean;
  box: string;
  /** The box shows shard C itself. */
  boxHot: boolean;
  showSignIn: boolean;
  /** We can't tell right now (reading or unreachable): say so, don't guess. */
  blind: boolean;
}

export function claimView(i: ClaimInput): ClaimView {
  const blind = i.hasVault && i.status !== "ok" && !(i.state === "RELEASED" && i.signedIn);
  const released = i.hasVault && i.state === "RELEASED" && !blind;
  const hot = released && i.signedIn && i.shardC !== null;

  const tombMeta = !i.hasVault
    ? "no vault on this device"
    : blind
      ? i.status === "reading"
        ? "reading the chain…"
        : "chain unreachable"
      : released
        ? "shard C · released"
        : `shard C · locked · ${i.state.toLowerCase()}`;

  let box: string;
  if (!i.hasVault) box = "Nothing buried here yet. Assemble a vault on the operating table first.";
  else if (blind) {
    box =
      i.status === "reading"
        ? "Reading the chain…"
        : "Can't reach the chain, so we can't tell yet whether shard C has been released. We won't guess. The break-glass route below works without the chain.";
  } else if (!released) box = `Locked by the chain clock. Opens in ${i.opensIn} if no check-in arrives.`;
  else if (hot) box = i.shardC!;
  else if (!i.accepted) {
    box = `${i.heirName} never accepted the invitation, so the normal route is unavailable. Use the break-glass route below.`;
  } else box = `Released to ${i.account ?? `${i.heirName}'s account`} only. Sign in as the heir to receive it.`;

  return {
    tombName: i.hasVault ? `Left for ${i.heirName}` : "A sealed vault",
    tombMeta,
    open: released,
    box,
    boxHot: hot,
    showSignIn: released && i.accepted && !i.signedIn,
    blind,
  };
}

// ---------------------------------------------------------------- /pulse

export interface PulseInput {
  hasVault: boolean;
  state: LifecycleState;
  missed: number;
  /** Whole days left in grace, rounded up. */
  daysLeft: number;
  heirName: string;
  status: ChainStatus;
  /** The owner already checked in on this page. */
  done: boolean;
}

export interface PulseView {
  head: string;
  lede: string;
  urgent: boolean;
  /** The check-in button can be pressed. */
  canPulse: boolean;
}

/** Requirement 6a.6: early, missed (n of 3), last warning (days left), too late. */
export function pulseView(i: PulseInput): PulseView {
  const [head, lede] = !i.hasVault
    ? (["Nothing to check in for.", "You don't have a vault yet. When you do, your reminder email brings you here."] as [string, string])
    : {
        ALIVE: ["Still with us?", "You're not due yet, but checking in early is fine. One tap resets the clock and your vault stays locked."],
        FLATLINE: [
          "You missed a check-in.",
          `That's ${i.missed} of ${MISSES_TO_GRACE}. Nothing has happened to your vault. One tap and it's as if you never left.`,
        ],
        GRACE: [
          "This is your last warning.",
          `You've missed ${MISSES_TO_GRACE} check-ins in a row. In ${i.daysLeft} day${i.daysLeft === 1 ? "" : "s"} your vault opens for ${i.heirName}. One tap stops it.`,
        ],
        RELEASED: ["Too late.", `Your vault has already opened for ${i.heirName}. If you're reading this, that's awkward.`],
      }[i.state] as [string, string];

  const canPulse = i.hasVault && i.state !== "RELEASED" && !i.done && i.status === "ok";
  const down = i.hasVault && !i.done && i.status === "unreachable";
  return {
    head: i.done ? "Got it. You're alive." : head,
    lede: i.done
      ? "Your vault stays locked. You can close this page."
      : down
        ? "We can't reach the chain right now, so we can't record a check-in. Nothing has changed with your vault. Try again in a minute."
        : lede,
    urgent: !i.done && i.state === "GRACE",
    canPulse,
  };
}

export const daysLeftIn = (releaseAtMs: number, seenMs: number): number => Math.max(0, Math.ceil((releaseAtMs - seenMs) / DAY));
