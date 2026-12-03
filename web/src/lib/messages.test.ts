import { describe, expect, it } from "vitest";
import { DAY } from "./lifecycle";
import { MESSAGE_ORDER, earnedUpTo, messageFor, queueMessages, type OutboxEntry } from "./messages";
import type { Vault } from "./store/vaultStore";

const T0 = 1_767_225_600_000;
const vault = (over: Partial<Vault> = {}): Vault => ({
  id: "v1",
  heirName: "Aisha Bello",
  heirEmail: "aisha@example.com",
  intervalDays: 30,
  channel: "Telegram",
  iv: "00",
  ciphertext: "00",
  born: T0,
  lastPulse: T0,
  simNow: T0,
  unseen: 0,
  owner: { account: "owner@example.com", address: "0x1" },
  heir: { accepted: false, account: null, address: null },
  manageHash: "",
  inviteToken: "INVITE-TOKEN-0123456789abcdef",
  outbox: [],
  retired: { cards: [], backups: [], invites: [] },
  log: [],
  demoShards: { a: "DB1-1-aabbccdd", c: "DB1-3-11223344" },
  ...over,
});
const kinds = (v: Vault) => v.outbox.map((m) => m.kind);

describe("which messages a state earns", () => {
  it("nothing while alive; r1 after one miss; r1+r2 after two; +grace in grace; +release when released", () => {
    expect(earnedUpTo("ALIVE", 0)).toBe(-1);
    expect(earnedUpTo("FLATLINE", 1)).toBe(0);
    expect(earnedUpTo("FLATLINE", 2)).toBe(1);
    expect(earnedUpTo("GRACE", 3)).toBe(2);
    expect(earnedUpTo("RELEASED", 3)).toBe(3);
  });
});

describe("queueMessages: one per event per check-in cycle", () => {
  it("sends each message once, in order, however often it is called", () => {
    const v = vault();
    expect(queueMessages(v, "ALIVE", 0)).toBe(0);
    expect(queueMessages(v, "FLATLINE", 1)).toBe(1);
    expect(queueMessages(v, "FLATLINE", 1)).toBe(0);
    expect(queueMessages(v, "FLATLINE", 2)).toBe(1);
    expect(queueMessages(v, "GRACE", 3)).toBe(1);
    expect(queueMessages(v, "GRACE", 3)).toBe(0);
    expect(queueMessages(v, "RELEASED", 3)).toBe(1);
    expect(kinds(v)).toEqual([...MESSAGE_ORDER]);
  });
  it("catches up on everything earned when time jumps straight to release", () => {
    const v = vault();
    queueMessages(v, "RELEASED", 3);
    expect(kinds(v)).toEqual(["r1", "r2", "grace", "release"]);
  });
  it("stamps each with the day it was due", () => {
    const v = vault();
    queueMessages(v, "RELEASED", 3);
    const t = (k: string) => (v.outbox.find((m) => m.kind === k) as unknown as OutboxEntry).t;
    expect(t("r1")).toBe(T0 + 30 * DAY);
    expect(t("r2")).toBe(T0 + 60 * DAY);
    expect(t("grace")).toBe(T0 + 90 * DAY);
    expect(t("release")).toBe(T0 + 104 * DAY);
  });
  it("a new check-in starts a fresh cycle", () => {
    const v = vault();
    queueMessages(v, "GRACE", 3);
    v.lastPulse = T0 + 95 * DAY;
    expect(queueMessages(v, "ALIVE", 0)).toBe(0);
    expect(queueMessages(v, "FLATLINE", 1)).toBe(1);
    expect(v.outbox.filter((m) => m.kind === "r1")).toHaveLength(2);
  });
});

describe("the copy, from docs/prototype/app.js", () => {
  const entry = (kind: OutboxEntry["kind"], v = vault()): OutboxEntry => ({ kind, cycle: v.lastPulse, t: 0 });
  const origin = "https://deadbolt.example";

  it("r1 and r2: the Raven, light, with a one-tap link", () => {
    const m1 = messageFor(vault(), entry("r1"), origin);
    expect(m1.from).toBe("The Raven <raven@deadbolt.example>");
    expect(m1.to).toBe("owner@example.com");
    expect(m1.via).toBe("Telegram");
    expect(m1.subject).toBe("Still with us? (1 of 3)");
    expect(m1.body[1]).toEqual({
      t: "p",
      text: "Your DeadBolt check-in was due on day 030. Nothing has happened, and nothing will until you miss three in a row.",
    });
    expect(m1.body[2]).toEqual({ t: "button", label: "I'm alive", href: `${origin}/pulse` });
    expect(m1.short).toBe(`DeadBolt: check-in 1 of 3 missed. Nothing has happened yet. One tap to reset: ${origin}/pulse`);
    const m2 = messageFor(vault(), entry("r2"), origin);
    expect(m2.subject).toBe("Still with us? (2 of 3)");
    expect((m2.body[1] as { text: string }).text).toContain("due on day 060.");
    expect((m2.body[1] as { text: string }).text).toContain("That's two now. One more and the grace period starts.");
  });

  it("grace: firm, every channel, daily", () => {
    const m = messageFor(vault(), entry("grace"), origin);
    expect(m.subject).toBe("Last warning: your vault opens for Aisha Bello in 14 days");
    expect(m.via).toBe("every channel on file, daily");
    expect(m.tone).toBe("alarm");
    expect(m.body[0]).toEqual({ t: "p", text: "This is the Raven, and I'm not joking this time." });
    expect((m.body[1] as { text: string }).text).toBe(
      "You've missed 3 check-ins in a row. On day 104, your vault opens for Aisha Bello.",
    );
    expect(m.body.at(-2)).toEqual({ t: "p", text: "I'll send this every day until then, on every channel you gave us." });
    expect(m.short).toBe(
      `DeadBolt LAST WARNING: your vault opens for Aisha Bello in 14 days. If you're alive, tap now: ${origin}/pulse`,
    );
  });

  it("release: gentle and plain, to the heir, no Raven and no jokes", () => {
    const m = messageFor(vault(), entry("release"), origin);
    expect(m.from).toBe("DeadBolt <notices@deadbolt.example>");
    expect(m.to).toBe("aisha@example.com");
    expect(m.via).toBe("Email");
    expect(m.subject).toBe("Something was left for you");
    expect(m.tone).toBe("heir");
    expect(m.short).toBe("");
    expect(m.body[0]).toEqual({ t: "p", text: "Dear Aisha," });
    expect(m.body[2]).toEqual({
      t: "p",
      text: "We're sorry if this comes at a hard time. There's no rush. It will wait for you.",
    });
    expect(m.body[4]).toEqual({
      t: "ol",
      items: [
        "Find the card they gave you.",
        `Open ${origin}/claim`,
        "Sign in with the Google account you accepted with, and follow the steps.",
      ],
    });
    expect(m.body.at(-1)).toEqual({ t: "sign", text: "DeadBolt" });
    expect(JSON.stringify(m).toLowerCase()).not.toMatch(/raven|awkward|joke/);
  });

  it("release: points to break-glass only if the heir never accepted, and writes to the accepted account", () => {
    const never = JSON.stringify(messageFor(vault(), entry("release"), origin).body);
    expect(never).toContain("break-glass route");
    const acc = vault({ heir: { accepted: true, account: "aisha.b@gmail.com", address: "0x2" } });
    const m = messageFor(acc, entry("release", acc), origin);
    expect(m.to).toBe("aisha.b@gmail.com");
    expect(JSON.stringify(m.body)).not.toContain("break-glass");
  });
});

describe("messages never contain a secret, a shard or the invitation code", () => {
  it.each(MESSAGE_ORDER)("%s", (kind) => {
    const v = vault();
    const m = messageFor(v, { kind, cycle: v.lastPulse, t: 0 }, "https://deadbolt.example");
    const text = JSON.stringify(m);
    expect(text).not.toContain(v.inviteToken);
    expect(text).not.toContain(v.demoShards!.a);
    expect(text).not.toContain(v.demoShards!.c);
    expect(text).not.toMatch(/DB1-|DBB[12]-|invite\?t=/);
  });
});
