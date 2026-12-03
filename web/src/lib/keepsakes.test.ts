import { describe, expect, it } from "vitest";
import { backupFileText, claimUrl, inviteTokenFromHash, inviteUrl } from "./keepsakes";

describe("keepsakes", () => {
  it("puts the invitation code in the link on the heir's card", () => {
    expect(inviteUrl("https://deadbolt.example", "abc123")).toBe("https://deadbolt.example/invite#t=abc123");
    expect(claimUrl("https://deadbolt.example")).toBe("https://deadbolt.example/claim");
  });
  it("encodes anything odd in a token", () => {
    expect(inviteUrl("https://x", "a b&c")).toBe("https://x/invite#t=a%20b%26c");
  });
  it("keeps the code in the fragment, which is never sent to a server", () => {
    const u = new URL(inviteUrl("https://deadbolt.example", "abc123"));
    expect(u.search).toBe("");
    expect(u.hash).toBe("#t=abc123");
  });
  it("reads the code back from the hash, and says nothing when it is missing or broken", () => {
    expect(inviteTokenFromHash("#t=abc123")).toBe("abc123");
    expect(inviteTokenFromHash("t=abc123")).toBe("abc123");
    expect(inviteTokenFromHash("#x=1&t=a%20b")).toBe("a b");
    expect(inviteTokenFromHash("")).toBe("");
    expect(inviteTokenFromHash("#x=1")).toBe("");
    expect(inviteTokenFromHash("#t=%E0%A4%A")).toBe("");
  });
  it("the backup file holds the sealed string and says it opens nothing alone", () => {
    const text = backupFileText("DBB2-aa-bb-cc");
    expect(text).toContain("DBB2-aa-bb-cc");
    expect(text).toContain("On its own it opens nothing");
    expect(text).not.toMatch(/DB1-/);
  });
});
