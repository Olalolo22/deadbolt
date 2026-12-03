// The Raven: a guide that always says the one next thing to do (requirement 7b).
// A pure function of the route, the create step, the vault state, the chain status and a few flags,
// ported from guideFor() in docs/prototype/app.js. The copy is the prototype's, word for word.
//
// The action is data, not a closure, so this file has no React and no runtime in it:
//   go        navigate to a route
//   invite    open the heir's invitation link (the code comes from the vault, in the link's #fragment)
//   jump      move the demo chain clock past a deadline (a missed check-in, grace, release)
//   restore   restore a cut chain (demo), or read it again
//   startOver wipe the demo vault and go back to the landing page
//   page      ask the page on screen to do it (fill a sample, sign in, throw the switch, reanimate…)
import type { ChainStatus } from "../clock/connection";
import type { LifecycleState } from "../lifecycle";

export type GuideRoute = "/" | "/table" | "/vitals" | "/invite" | "/pulse" | "/claim";

/** Things only the page on screen can do. Each page registers the ones it owns (see bridge.ts). */
export type PageAction =
  | "table.sampleSecret"
  | "table.sampleHeir"
  | "table.signIn"
  | "table.toStitch"
  | "table.throw"
  | "invite.accept"
  | "pulse.checkIn"
  | "claim.signIn"
  | "claim.pasteAndReanimate";

export type GuideAction =
  | { type: "go"; href: string }
  | { type: "invite" }
  | { type: "jump"; to: "miss" | "grace" | "release" }
  | { type: "restore" }
  | { type: "startOver" }
  | { type: "page"; name: PageAction };

export interface Guide {
  text: string;
  label: string;
  action: GuideAction;
}

export interface GuideInput {
  /** The current path. Anything unknown is treated like the landing page, as the prototype does. */
  route: string;
  /** Operating Table step, 1 to 4. */
  step: number;
  /** The switch has been thrown on this visit to the Operating Table (the keepsakes are showing). */
  forged: boolean;
  /** The owner signed in on the Operating Table (simulated Google). */
  ownerSignedIn: boolean;
  hasVault: boolean;
  /** From the last chain answer only. Ignored when there is no vault. */
  state: LifecycleState;
  chain: ChainStatus;
  heirName: string;
  heirAccepted: boolean;
  heirSignedIn: boolean;
  /** The claim page has revealed the secret. */
  revealed: boolean;
  /** The owner checked in on the /pulse page. */
  pulsedHere: boolean;
}

const CHAIN_ROUTES = ["/vitals", "/claim", "/pulse", "/invite"];

const go = (href: string): GuideAction => ({ type: "go", href });
const page = (name: PageAction): GuideAction => ({ type: "page", name });
const g = (text: string, label: string, action: GuideAction): Guide => ({ text, label, action });
const first = (name: string) => name.split(" ")[0] ?? name;

export function normalizeRoute(pathname: string): string {
  const p = pathname.split(/[?#]/)[0] ?? "/";
  return p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p || "/";
}

export function guideFor(i: GuideInput): Guide {
  const r = normalizeRoute(i.route);
  const st = i.state;
  const v = i.hasVault;

  if (v && i.chain === "unreachable" && CHAIN_ROUTES.includes(r)) {
    return g(
      "The chain has gone quiet. I'm showing the last thing it told us, and I won't pretend anything opened. Check-ins and claims wait until it's back. Break-glass doesn't need it.",
      "Restore the chain (demo)",
      { type: "restore" },
    );
  }

  if (r === "/table") {
    if (i.forged) return g("It's alive! Print your heir's card, and seal your own backup with a password. Mortals always forget.", "Open the vitals", go("/vitals"));
    if (i.step === 1) {
      return g(
        "What should outlive you? I'd go with a letter. My sample has wallet words, land documents and a debt to collect in it.",
        "Fill a sample for me",
        page("table.sampleSecret"),
      );
    }
    if (i.step === 2) return g("Who gets it when you're gone? Choose carefully. Ravens remember.", "Use a sample heir", page("table.sampleHeir"));
    if (i.step === 3 && !i.ownerSignedIn) {
      return g(
        "How often should I check you're still breathing? And sign in, so only you can say you're alive. No wallet needed.",
        "Sign me in (demo)",
        page("table.signIn"),
      );
    }
    if (i.step === 3) return g("Signed in. I'll only start worrying after three missed check-ins in a row.", "Thirty days is fine", page("table.toStitch"));
    return g("Pull the lever. Your secret gets locked right here in this browser. Only scrambled noise ever leaves.", "⚡ Throw the switch", page("table.throw"));
  }

  if (r === "/vitals") {
    if (!v) return g("An empty table. Deeply unsettling. Let's build you a creature.", "To the operating table", go("/table"));
    if (st === "ALIVE" && !i.heirAccepted) {
      return g(
        `Steady heartbeat. ${i.heirName}'s card has an invitation link on it. Let's see what she sees when she opens it.`,
        "Open the invitation",
        { type: "invite" },
      );
    }
    if (st === "ALIVE") {
      return g(
        "Steady heartbeat. Now imagine you stop answering your check-ins. I'll skip ahead and show you what happens.",
        "Skip to a missed check-in",
        { type: "jump", to: "miss" },
      );
    }
    if (st === "FLATLINE") {
      return g(
        "You missed a check-in, so I've sent you a reminder. It's in the outbox below. Nothing happens until you've missed three in a row.",
        "Miss all three",
        { type: "jump", to: "grace" },
      );
    }
    if (st === "GRACE") {
      return g(
        "Three missed in a row. Grace period: 14 days of alarms on every channel. One tap undoes everything. Or…",
        "Let it lapse",
        { type: "jump", to: "release" },
      );
    }
    return g("The chain clock has spoken. Shard C is free. Your heir may now read the will.", "Go to the will", go("/claim"));
  }

  if (r === "/invite") {
    if (!v) return g("No invitation here. Make a vault first.", "To the operating table", go("/table"));
    if (!i.heirAccepted) {
      return g(
        `This is what ${i.heirName} sees on day one. Calm on purpose. I save the drama for later.`,
        `Accept as ${first(i.heirName)} (demo)`,
        page("invite.accept"),
      );
    }
    return g("Accepted. The last piece can now only ever go to that account.", "Back to the owner's vitals", go("/vitals"));
  }

  if (r === "/pulse") {
    if (!v) return g("This is the page your reminder email opens. Make a vault first.", "To the operating table", go("/table"));
    if (st === "RELEASED") return g("Too late for check-ins. The will has been read.", "Go to the will", go("/claim"));
    if (i.pulsedHere) return g("Recorded, and signed by you. Even I can't fake that. See you next month.", "Back to the vitals", go("/vitals"));
    return g("This is what your monthly email opens. One tap, signed by you. Even your gran could do it.", 'Tap "I\'m alive"', page("pulse.checkIn"));
  }

  if (r === "/claim") {
    if (!v) return g("Nothing buried here yet. Make a vault first, then come back to dig.", "To the operating table", go("/table"));
    if (i.revealed) {
      return g(
        st === "RELEASED"
          ? "It lives again. No lawyer, no company, no early release. That's DeadBolt."
          : "Opened by break-glass: the card, the sealed backup and the password, no chain needed. That's the fallback working.",
        "Start over",
        { type: "startOver" },
      );
    }
    if (st !== "RELEASED") {
      return g("Too soon. The owner may still be breathing. Shard C stays locked until the grace period runs out.", "Check the vitals", go("/vitals"));
    }
    if (!i.heirSignedIn && i.heirAccepted) {
      return g(
        `First, prove you're ${i.heirName}. The last piece only goes to the account that accepted.`,
        `Sign in as ${first(i.heirName)} (demo)`,
        page("claim.signIn"),
      );
    }
    if (!i.heirSignedIn) {
      return g(
        `${i.heirName} never accepted the invitation, so the normal route is shut. The break-glass route below still works with the sealed backup.`,
        "Check the vitals",
        go("/vitals"),
      );
    }
    return g(
      "Paste your shard A, then reanimate. I kept a copy of the demo heir's. Ravens hoard things.",
      "Paste and reanimate",
      page("claim.pasteAndReanimate"),
    );
  }

  // the landing page (and anything else)
  if (!v) return g("Your keys die with you. Unless… Want to watch the whole experiment in 60 seconds? I'll guide you.", "Run the experiment", go("/table"));
  if (st === "RELEASED") return g("Your creature has risen. Go and see what it left behind.", "Go to the will", go("/claim"));
  return g("Your creature is alive and twitching. Go and check its vitals.", "Open the vitals", go("/vitals"));
}
