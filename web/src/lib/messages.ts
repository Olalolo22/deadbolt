// The messages DeadBolt sends, and the Outbox that shows them (requirement 6b, design-system.md "Messages").
// The copy is docs/prototype/app.js messageFor(), word for word.
//
//   r1, r2   owner, on their chosen channel, the Raven, light      (1st and 2nd missed check-in)
//   grace    owner, every channel, the Raven, firm; daily           (3rd miss, grace opens)
//   release  heir, by email. NO Raven, NO jokes: gentle and plain  (the chain reports the release)
//
// Rules: one message per event per check-in cycle (a cycle is keyed by the last check-in, so a new check-in
// starts a fresh one). Messages never carry a secret, a shard or the invitation code. Nothing is queued
// unless the chain itself reported the state (the runtime only calls queueMessages while the chain is "ok").
import { DAY, GRACE_DAYS, MISSES_TO_GRACE, dayStamp, dueAt, graceAt, releaseAt, type LifecycleState } from "./lifecycle";
import type { Vault } from "./store/vaultStore";

export type MessageKind = "r1" | "r2" | "grace" | "release";
export const MESSAGE_ORDER: readonly MessageKind[] = ["r1", "r2", "grace", "release"];

export interface OutboxEntry {
  kind: MessageKind;
  /** The vault's lastPulse when this was sent: one cycle per check-in. */
  cycle: number;
  /** When it went out, on the chain clock. */
  t: number;
}

type Timed = { lastPulse: number; intervalMs: number };
const timed = (v: Vault): Timed => ({ lastPulse: v.lastPulse, intervalMs: v.intervalDays * DAY });

/** How many of the four messages the current state has earned, as an index into MESSAGE_ORDER (-1 = none). */
export function earnedUpTo(state: LifecycleState, missed: number): number {
  return { ALIVE: -1, FLATLINE: missed >= 2 ? 1 : 0, GRACE: 2, RELEASED: 3 }[state];
}

function sentAt(kind: MessageKind, v: Vault): number {
  const t = timed(v);
  return { r1: dueAt(t), r2: dueAt(t) + t.intervalMs, grace: graceAt(t), release: releaseAt(t) }[kind];
}

/** Queue what the state has earned and hasn't been sent this cycle. Returns how many were added. */
export function queueMessages(v: Vault, state: LifecycleState, missed: number): number {
  const upto = earnedUpTo(state, missed);
  let added = 0;
  for (let i = 0; i <= upto; i++) {
    const kind = MESSAGE_ORDER[i]!;
    if (v.outbox.some((m) => m.cycle === v.lastPulse && m.kind === kind)) continue;
    v.outbox.push({ kind, cycle: v.lastPulse, t: sentAt(kind, v) } satisfies OutboxEntry);
    added++;
  }
  return added;
}

export const asOutbox = (v: Vault): OutboxEntry[] =>
  v.outbox.filter(
    (m): m is OutboxEntry & Record<string, unknown> =>
      typeof m.cycle === "number" && typeof m.t === "number" && MESSAGE_ORDER.includes(m.kind as MessageKind),
  );

export type Block =
  | { t: "p"; text: string }
  | { t: "button"; label: string; href: string; alarm?: boolean }
  | { t: "ol"; items: string[] }
  | { t: "sign"; text: string };

export interface Mail {
  from: string;
  to: string;
  via: string;
  subject: string;
  tone: "" | "alarm" | "heir";
  body: Block[];
  /** The Telegram / SMS version. Empty for the heir's email. */
  short: string;
}

/** `origin` is the site the links point at, e.g. "https://deadbolt.example". */
export function messageFor(v: Vault, m: OutboxEntry, origin: string): Mail {
  const ownerAcct = v.owner ? v.owner.account : "the owner";
  const heirFirst = v.heirName.split(" ")[0] ?? v.heirName;
  const pulseUrl = `${origin}/pulse`;
  const claimUrl = `${origin}/claim`;

  if (m.kind === "r1" || m.kind === "r2") {
    const n = m.kind === "r1" ? 1 : 2;
    return {
      from: "The Raven <raven@deadbolt.example>",
      to: ownerAcct,
      via: v.channel,
      subject: `Still with us? (${n} of 3)`,
      tone: "",
      body: [
        { t: "p", text: "Hello from the Raven." },
        {
          t: "p",
          text: `Your DeadBolt check-in was due on ${dayStamp(v.born, m.cycle + n * v.intervalDays * DAY)}. Nothing has happened, and nothing will until you miss three in a row.${n === 2 ? " That's two now. One more and the grace period starts." : ""}`,
        },
        { t: "button", label: "I'm alive", href: pulseUrl },
        { t: "p", text: "One tap, signed by you. I can't do it for you, however much I'd like to." },
        { t: "sign", text: "The Raven, DeadBolt's guide" },
      ],
      short: `DeadBolt: check-in ${n} of 3 missed. Nothing has happened yet. One tap to reset: ${pulseUrl}`,
    };
  }

  if (m.kind === "grace") {
    return {
      from: "The Raven <raven@deadbolt.example>",
      to: ownerAcct,
      via: "every channel on file, daily",
      subject: `Last warning: your vault opens for ${v.heirName} in ${GRACE_DAYS} days`,
      tone: "alarm",
      body: [
        { t: "p", text: "This is the Raven, and I'm not joking this time." },
        {
          t: "p",
          text: `You've missed ${MISSES_TO_GRACE} check-ins in a row. On ${dayStamp(v.born, releaseAt({ lastPulse: m.cycle, intervalMs: v.intervalDays * DAY }))}, your vault opens for ${v.heirName}.`,
        },
        { t: "p", text: "If you're alive, one tap stops everything:" },
        { t: "button", label: "I'm alive", href: pulseUrl, alarm: true },
        { t: "p", text: "If you're reading this on their behalf because something has happened to them, you don't need to do anything." },
        { t: "p", text: "I'll send this every day until then, on every channel you gave us." },
        { t: "sign", text: "The Raven" },
      ],
      short: `DeadBolt LAST WARNING: your vault opens for ${v.heirName} in ${GRACE_DAYS} days. If you're alive, tap now: ${pulseUrl}`,
    };
  }

  const accepted = v.heir.accepted;
  const body: Block[] = [
    { t: "p", text: `Dear ${heirFirst},` },
    {
      t: "p",
      text: `We're writing because ${ownerAcct} used DeadBolt to leave you something private, and they haven't checked in for a long time. After three missed check-ins and ${GRACE_DAYS} days of warnings, it has now been released to you.`,
    },
    { t: "p", text: "We're sorry if this comes at a hard time. There's no rush. It will wait for you." },
    { t: "p", text: "When you're ready:" },
    {
      t: "ol",
      items: [
        "Find the card they gave you.",
        `Open ${claimUrl}`,
        "Sign in with the Google account you accepted with, and follow the steps.",
      ],
    },
  ];
  if (!accepted) {
    body.push({
      t: "p",
      text: "You never accepted the invitation on your card, so the usual route isn't open to you. Ask whoever holds their sealed backup (often their lawyer) about the break-glass route.",
    });
  }
  body.push({ t: "button", label: "Open what they left", href: claimUrl }, { t: "sign", text: "DeadBolt" });
  return {
    from: "DeadBolt <notices@deadbolt.example>",
    to: accepted && v.heir.account ? v.heir.account : (v.heirEmail ?? ""),
    via: "Email",
    subject: "Something was left for you",
    tone: "heir",
    body,
    short: "",
  };
}
