import { describe, expect, it } from "vitest";
import { backupFileText, claimUrl, inviteUrl } from "./keepsakes";

describe("keepsakes", () => {
  it("puts the invitation code in the link on the heir's card", () => {
    expect(inviteUrl("https://deadbolt.example", "abc123")).toBe("https://deadbolt.example/invite?t=abc123");
    expect(claimUrl("https://deadbolt.example")).toBe("https://deadbolt.example/claim");
  });
  it("encodes anything odd in a token", () => {
    expect(inviteUrl("https://x", "a b&c")).toBe("https://x/invite?t=a%20b%26c");
  });
  it("the backup file holds the sealed string and says it opens nothing alone", () => {
    const text = backupFileText("DBB2-aa-bb-cc");
    expect(text).toContain("DBB2-aa-bb-cc");
    expect(text).toContain("On its own it opens nothing");
    expect(text).not.toMatch(/DB1-/);
  });
});
