import { describe, expect, it } from "vitest";
import type { LifecycleState } from "../lifecycle";
import { guideFor, normalizeRoute, type GuideInput } from "./guide";

const base: GuideInput = {
  route: "/",
  step: 1,
  forged: false,
  ownerSignedIn: false,
  hasVault: true,
  state: "ALIVE",
  chain: "ok",
  heirName: "Aisha Bello",
  heirAccepted: true,
  heirSignedIn: false,
  revealed: false,
  pulsedHere: false,
};
const at = (o: Partial<GuideInput>) => guideFor({ ...base, ...o });
const STATES: LifecycleState[] = ["ALIVE", "FLATLINE", "GRACE", "RELEASED"];

describe("the landing page", () => {
  it("no vault: run the experiment", () => {
    expect(at({ hasVault: false })).toEqual({
      text: "Your keys die with you. Unless… Want to watch the whole experiment in 60 seconds? I'll guide you.",
      label: "Run the experiment",
      action: { type: "go", href: "/table" },
    });
  });
  it.each(["ALIVE", "FLATLINE", "GRACE"] as const)("%s: open the vitals", (state) => {
    expect(at({ state })).toEqual({
      text: "Your creature is alive and twitching. Go and check its vitals.",
      label: "Open the vitals",
      action: { type: "go", href: "/vitals" },
    });
  });
  it("RELEASED: go to the will", () => {
    expect(at({ state: "RELEASED" })).toMatchObject({ label: "Go to the will", action: { type: "go", href: "/claim" } });
  });
  it("an unknown route is treated like the landing page", () => {
    expect(at({ route: "/nowhere", hasVault: false }).label).toBe("Run the experiment");
  });
});

describe("the operating table", () => {
  const table = (o: Partial<GuideInput>) => at({ route: "/table", hasVault: false, ...o });
  it("step 1: fill a sample", () => {
    expect(table({ step: 1 })).toEqual({
      text: "What should outlive you? I'd go with a letter. My sample has wallet words, land documents and a debt to collect in it.",
      label: "Fill a sample for me",
      action: { type: "page", name: "table.sampleSecret" },
    });
  });
  it("step 2: a sample heir", () => {
    expect(table({ step: 2 })).toEqual({
      text: "Who gets it when you're gone? Choose carefully. Ravens remember.",
      label: "Use a sample heir",
      action: { type: "page", name: "table.sampleHeir" },
    });
  });
  it("step 3, not signed in: sign me in", () => {
    expect(table({ step: 3 })).toMatchObject({ label: "Sign me in (demo)", action: { type: "page", name: "table.signIn" } });
  });
  it("step 3, signed in: thirty days is fine", () => {
    expect(table({ step: 3, ownerSignedIn: true })).toEqual({
      text: "Signed in. I'll only start worrying after three missed check-ins in a row.",
      label: "Thirty days is fine",
      action: { type: "page", name: "table.toStitch" },
    });
  });
  it("step 4: throw the switch", () => {
    expect(table({ step: 4, ownerSignedIn: true })).toEqual({
      text: "Pull the lever. Your secret gets locked right here in this browser. Only scrambled noise ever leaves.",
      label: "⚡ Throw the switch",
      action: { type: "page", name: "table.throw" },
    });
  });
  it("forged: open the vitals, whatever the step", () => {
    for (const step of [1, 2, 3, 4]) {
      expect(table({ step, forged: true, hasVault: true })).toMatchObject({ label: "Open the vitals", action: { type: "go", href: "/vitals" } });
    }
  });
  it("the table is not a chain page: a quiet chain doesn't change the line", () => {
    expect(table({ step: 1, hasVault: true, chain: "unreachable" }).label).toBe("Fill a sample for me");
  });
});

describe("vitals", () => {
  const vitals = (o: Partial<GuideInput>) => at({ route: "/vitals", ...o });
  it("no vault: to the operating table", () => {
    expect(vitals({ hasVault: false })).toMatchObject({ label: "To the operating table", action: { type: "go", href: "/table" } });
  });
  it("ALIVE, heir not accepted: open the invitation", () => {
    expect(vitals({ heirAccepted: false })).toEqual({
      text: "Steady heartbeat. Aisha Bello's card has an invitation link on it. Let's see what she sees when she opens it.",
      label: "Open the invitation",
      action: { type: "invite" },
    });
  });
  it("ALIVE, accepted: skip to a missed check-in", () => {
    expect(vitals({})).toMatchObject({ label: "Skip to a missed check-in", action: { type: "jump", to: "miss" } });
  });
  it("FLATLINE: miss all three", () => {
    expect(vitals({ state: "FLATLINE" })).toEqual({
      text: "You missed a check-in, so I've sent you a reminder. It's in the outbox below. Nothing happens until you've missed three in a row.",
      label: "Miss all three",
      action: { type: "jump", to: "grace" },
    });
  });
  it("GRACE: let it lapse", () => {
    expect(vitals({ state: "GRACE" })).toMatchObject({ label: "Let it lapse", action: { type: "jump", to: "release" } });
  });
  it("RELEASED: go to the will", () => {
    expect(vitals({ state: "RELEASED" })).toMatchObject({ label: "Go to the will", action: { type: "go", href: "/claim" } });
  });
  it("FLATLINE and GRACE ignore whether the heir accepted", () => {
    expect(vitals({ state: "FLATLINE", heirAccepted: false }).label).toBe("Miss all three");
    expect(vitals({ state: "GRACE", heirAccepted: false }).label).toBe("Let it lapse");
  });
});

describe("the invitation", () => {
  const invite = (o: Partial<GuideInput>) => at({ route: "/invite", ...o });
  it("no vault", () => {
    expect(invite({ hasVault: false })).toMatchObject({ label: "To the operating table", action: { type: "go", href: "/table" } });
  });
  it("not accepted: accept as the heir's first name", () => {
    expect(invite({ heirAccepted: false })).toEqual({
      text: "This is what Aisha Bello sees on day one. Calm on purpose. I save the drama for later.",
      label: "Accept as Aisha (demo)",
      action: { type: "page", name: "invite.accept" },
    });
  });
  it("accepted: back to the owner's vitals", () => {
    expect(invite({})).toMatchObject({ label: "Back to the owner's vitals", action: { type: "go", href: "/vitals" } });
  });
});

describe("the check-in page", () => {
  const pulse = (o: Partial<GuideInput>) => at({ route: "/pulse", ...o });
  it("no vault", () => {
    expect(pulse({ hasVault: false }).label).toBe("To the operating table");
  });
  it.each(["ALIVE", "FLATLINE", "GRACE"] as const)("%s: tap I'm alive", (state) => {
    expect(pulse({ state })).toEqual({
      text: "This is what your monthly email opens. One tap, signed by you. Even your gran could do it.",
      label: 'Tap "I\'m alive"',
      action: { type: "page", name: "pulse.checkIn" },
    });
  });
  it("checked in here: back to the vitals", () => {
    expect(pulse({ pulsedHere: true })).toMatchObject({ label: "Back to the vitals", action: { type: "go", href: "/vitals" } });
  });
  it("RELEASED: too late, go to the will (even after a check-in here)", () => {
    expect(pulse({ state: "RELEASED", pulsedHere: true })).toEqual({
      text: "Too late for check-ins. The will has been read.",
      label: "Go to the will",
      action: { type: "go", href: "/claim" },
    });
  });
});

describe("the claim page", () => {
  const claim = (o: Partial<GuideInput>) => at({ route: "/claim", ...o });
  it("no vault", () => {
    expect(claim({ hasVault: false })).toMatchObject({ label: "To the operating table", action: { type: "go", href: "/table" } });
  });
  it.each(["ALIVE", "FLATLINE", "GRACE"] as const)("%s: too soon, check the vitals", (state) => {
    expect(claim({ state })).toEqual({
      text: "Too soon. The owner may still be breathing. Shard C stays locked until the grace period runs out.",
      label: "Check the vitals",
      action: { type: "go", href: "/vitals" },
    });
  });
  it("RELEASED, accepted, not signed in: sign in as the heir", () => {
    expect(claim({ state: "RELEASED" })).toEqual({
      text: "First, prove you're Aisha Bello. The last piece only goes to the account that accepted.",
      label: "Sign in as Aisha (demo)",
      action: { type: "page", name: "claim.signIn" },
    });
  });
  it("RELEASED, never accepted: the normal route is shut, break-glass still works", () => {
    expect(claim({ state: "RELEASED", heirAccepted: false })).toMatchObject({
      text: "Aisha Bello never accepted the invitation, so the normal route is shut. The break-glass route below still works with the sealed backup.",
      label: "Check the vitals",
    });
  });
  it("RELEASED, signed in: paste and reanimate", () => {
    expect(claim({ state: "RELEASED", heirSignedIn: true })).toMatchObject({
      label: "Paste and reanimate",
      action: { type: "page", name: "claim.pasteAndReanimate" },
    });
  });
  it("revealed after release: start over", () => {
    expect(claim({ state: "RELEASED", heirSignedIn: true, revealed: true })).toEqual({
      text: "It lives again. No lawyer, no company, no early release. That's DeadBolt.",
      label: "Start over",
      action: { type: "startOver" },
    });
  });
  it.each(["ALIVE", "FLATLINE", "GRACE"] as const)("revealed by break-glass while %s: the fallback worked", (state) => {
    expect(claim({ state, revealed: true })).toEqual({
      text: "Opened by break-glass: the card, the sealed backup and the password, no chain needed. That's the fallback working.",
      label: "Start over",
      action: { type: "startOver" },
    });
  });
});

describe("when the chain is unreachable", () => {
  const QUIET = {
    text: "The chain has gone quiet. I'm showing the last thing it told us, and I won't pretend anything opened. Check-ins and claims wait until it's back. Break-glass doesn't need it.",
    label: "Restore the chain (demo)",
    action: { type: "restore" },
  };
  it.each(["/vitals", "/claim", "/pulse", "/invite"])("%s, in every state: says so plainly and offers to restore it", (route) => {
    for (const state of STATES) expect(at({ route, state, chain: "unreachable" })).toEqual(QUIET);
  });
  it("never on the landing page or the table, and never without a vault", () => {
    expect(at({ route: "/", chain: "unreachable" }).label).toBe("Open the vitals");
    expect(at({ route: "/vitals", chain: "unreachable", hasVault: false }).label).toBe("To the operating table");
  });
  it("still reading is not a failure: the usual line", () => {
    expect(at({ route: "/vitals", chain: "reading" }).label).toBe("Skip to a missed check-in");
  });
  it("a quiet chain never leads to the will: no line points at /claim from a guess", () => {
    for (const route of ["/vitals", "/pulse", "/invite"]) {
      for (const state of STATES) expect(at({ route, state, chain: "unreachable" }).action).toEqual({ type: "restore" });
    }
  });
});

describe("normalizeRoute", () => {
  it("drops the query, the fragment and a trailing slash", () => {
    expect(normalizeRoute("/invite#t=abc")).toBe("/invite");
    expect(normalizeRoute("/claim?x=1")).toBe("/claim");
    expect(normalizeRoute("/vitals/")).toBe("/vitals");
    expect(normalizeRoute("/")).toBe("/");
    expect(normalizeRoute("")).toBe("/");
  });
});

describe("voice", () => {
  it("every line is short: one or two sentences fit the bubble", () => {
    for (const route of ["/", "/table", "/vitals", "/invite", "/pulse", "/claim"]) {
      for (const state of STATES) {
        for (const step of [1, 2, 3, 4]) {
          const gd = at({ route, state, step });
          expect(gd.text.length).toBeLessThanOrEqual(200);
          expect(gd.label.length).toBeLessThanOrEqual(32);
        }
      }
    }
  });
});
