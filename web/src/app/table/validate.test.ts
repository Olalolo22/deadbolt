import { describe, expect, it } from "vitest";
import { KINDS, KIND_ORDER } from "./kinds";
import { COPY, fakeOwner, shortAddr, validateStep } from "./validate";

const ok = { secret: "x", heirName: "Aisha", heirEmail: "a@b.co", signedIn: true };

describe("validateStep", () => {
  it("blocks an empty secret with the spec copy", () => {
    expect(validateStep(1, { ...ok, secret: "  \n " })).toEqual({ field: "secret", message: "Give the creature something to guard." });
    expect(validateStep(1, ok)).toBeNull();
  });
  it("blocks a missing heir name with the spec copy", () => {
    expect(validateStep(2, { ...ok, heirName: " " })).toEqual({ field: "heirName", message: "Name your heir." });
  });
  it("requires a well-formed heir email", () => {
    expect(validateStep(2, { ...ok, heirEmail: "" })?.message).toBe(COPY.noEmail);
    for (const bad of ["aisha", "aisha@", "a @b.co", "@b.co", "a@b"]) {
      expect(validateStep(2, { ...ok, heirEmail: bad })?.message, bad).toBe(COPY.badEmail);
    }
    expect(validateStep(2, ok)).toBeNull();
  });
  it("needs the (simulated) sign-in before step 3 can pass", () => {
    expect(validateStep(3, { ...ok, signedIn: false })).toEqual({ field: "signin", message: COPY.notSignedIn });
    expect(validateStep(3, ok)).toBeNull();
  });
  it("step 4 has nothing to validate", () => {
    expect(validateStep(4, { secret: "", heirName: "", heirEmail: "", signedIn: false })).toBeNull();
  });
});

describe("simulated sign-in", () => {
  it("makes a random 32-byte address and never a real account", () => {
    const a = fakeOwner();
    const b = fakeOwner();
    expect(a.address).toMatch(/^0x[0-9a-f]{64}$/);
    expect(a.address).not.toBe(b.address);
    expect(a.account).toBe("owner@example.com");
    expect(shortAddr(a.address)).toMatch(/^0x[0-9a-f]{4}…[0-9a-f]{4}$/);
  });
});

describe("kind samples", () => {
  it("has the four kinds, each with a sample the form can validate", () => {
    expect(KIND_ORDER).toEqual(["letter", "keys", "access", "instructions"]);
    for (const k of KIND_ORDER) {
      expect(KINDS[k].sample.length).toBeGreaterThan(40);
      expect(validateStep(1, { ...ok, secret: KINDS[k].sample })).toBeNull();
    }
    expect(KINDS.letter.sample).toContain("Dear Aisha,");
    expect(KINDS.keys.sample).toContain("Hardware wallet PIN: 4471");
  });
});
