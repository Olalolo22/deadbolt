import { describe, expect, it } from "vitest";
import { claimView, pulseView, type ClaimInput, type PulseInput } from "./heirPages";

const claim = (o: Partial<ClaimInput> = {}): ClaimInput => ({
  hasVault: true, heirName: "Aisha Bello", accepted: true, account: "aisha@example.com", status: "ok",
  state: "ALIVE", signedIn: false, shardC: null, opensIn: "40d 2h", ...o,
});

describe("claimView", () => {
  it("no vault", () => {
    const v = claimView(claim({ hasVault: false }));
    expect(v.tombName).toBe("A sealed vault");
    expect(v.tombMeta).toBe("no vault on this device");
    expect(v.box).toBe("Nothing buried here yet. Assemble a vault on the operating table first.");
  });
  it("locked: says when it opens, and the crack is closed", () => {
    const v = claimView(claim({ state: "FLATLINE" }));
    expect(v.tombName).toBe("Left for Aisha Bello");
    expect(v.tombMeta).toBe("shard C · locked · flatline");
    expect(v.box).toBe("Locked by the chain clock. Opens in 40d 2h if no check-in arrives.");
    expect(v.open).toBe(false);
    expect(v.showSignIn).toBe(false);
  });
  it("released, not signed in: the violet crack, and the heir is asked to sign in", () => {
    const v = claimView(claim({ state: "RELEASED" }));
    expect(v.open).toBe(true);
    expect(v.tombMeta).toBe("shard C · released");
    expect(v.box).toBe("Released to aisha@example.com only. Sign in as the heir to receive it.");
    expect(v.showSignIn).toBe(true);
    expect(v.boxHot).toBe(false);
  });
  it("released and signed in: shard C is shown", () => {
    const v = claimView(claim({ state: "RELEASED", signedIn: true, shardC: "DB1-3-ab" }));
    expect(v.box).toBe("DB1-3-ab");
    expect(v.boxHot).toBe(true);
    expect(v.showSignIn).toBe(false);
  });
  it("released but the heir never accepted: the normal route is unavailable, break-glass is the way", () => {
    const v = claimView(claim({ state: "RELEASED", accepted: false, account: null }));
    expect(v.box).toBe("Aisha Bello never accepted the invitation, so the normal route is unavailable. Use the break-glass route below.");
    expect(v.showSignIn).toBe(false);
  });
  it("chain unreachable: can't tell yet, won't guess, break-glass pointer; never a crack", () => {
    for (const state of ["ALIVE", "GRACE", "RELEASED"] as const) {
      const v = claimView(claim({ status: "unreachable", state }));
      expect(v.blind).toBe(true);
      expect(v.open).toBe(false);
      expect(v.tombMeta).toBe("chain unreachable");
      expect(v.box).toBe(
        "Can't reach the chain, so we can't tell yet whether shard C has been released. We won't guess. The break-glass route below works without the chain.",
      );
      expect(v.showSignIn).toBe(false);
    }
  });
  it("reading: says so, shows no shard and no crack", () => {
    const v = claimView(claim({ status: "reading", state: "RELEASED" }));
    expect(v.tombMeta).toBe("reading the chain…");
    expect(v.box).toBe("Reading the chain…");
    expect(v.open).toBe(false);
  });
  it("a heir who already holds shard C keeps seeing it while the chain is quiet (it is the last answer)", () => {
    const v = claimView(claim({ status: "unreachable", state: "RELEASED", signedIn: true, shardC: "DB1-3-ab" }));
    expect(v.blind).toBe(false);
    expect(v.box).toBe("DB1-3-ab");
  });
});

const pulse = (o: Partial<PulseInput> = {}): PulseInput => ({
  hasVault: true, state: "ALIVE", missed: 0, daysLeft: 0, heirName: "Aisha Bello", status: "ok", done: false, ...o,
});

describe("pulseView (requirement 6a.6)", () => {
  it("early: Still with us?", () => {
    const v = pulseView(pulse());
    expect(v.head).toBe("Still with us?");
    expect(v.canPulse).toBe(true);
    expect(v.urgent).toBe(false);
  });
  it("missed: n of 3", () => {
    expect(pulseView(pulse({ state: "FLATLINE", missed: 2 })).lede).toContain("That's 2 of 3.");
    expect(pulseView(pulse({ state: "FLATLINE", missed: 1 })).head).toBe("You missed a check-in.");
  });
  it("grace: last warning, days left, red", () => {
    const v = pulseView(pulse({ state: "GRACE", daysLeft: 9 }));
    expect(v.head).toBe("This is your last warning.");
    expect(v.lede).toContain("In 9 days your vault opens for Aisha Bello.");
    expect(v.urgent).toBe(true);
    expect(pulseView(pulse({ state: "GRACE", daysLeft: 1 })).lede).toContain("In 1 day your");
  });
  it("released: too late, button disabled", () => {
    const v = pulseView(pulse({ state: "RELEASED" }));
    expect(v.head).toBe("Too late.");
    expect(v.canPulse).toBe(false);
  });
  it("chain unreachable: can't record a check-in, nothing changed, button disabled", () => {
    const v = pulseView(pulse({ status: "unreachable" }));
    expect(v.canPulse).toBe(false);
    expect(v.lede).toBe(
      "We can't reach the chain right now, so we can't record a check-in. Nothing has changed with your vault. Try again in a minute.",
    );
  });
  it("reading: disabled until the chain answers", () => {
    expect(pulseView(pulse({ status: "reading" })).canPulse).toBe(false);
  });
  it("after checking in", () => {
    const v = pulseView(pulse({ done: true }));
    expect(v.head).toBe("Got it. You're alive.");
    expect(v.lede).toBe("Your vault stays locked. You can close this page.");
    expect(v.canPulse).toBe(false);
  });
  it("no vault", () => {
    const v = pulseView(pulse({ hasVault: false }));
    expect(v.head).toBe("Nothing to check in for.");
    expect(v.canPulse).toBe(false);
  });
});
