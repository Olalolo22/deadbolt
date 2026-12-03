// The heir's side, against the real crypto and the simulated chain: claim, break-glass, invitation.
import { describe, expect, it } from "vitest";
import { sealBackup } from "../crypto/backup";
import { COPY } from "../crypto/errors";
import { manageHashOf } from "../crypto/proof";
import { createVault } from "../crypto/vault";
import { claimView } from "../heirPages";
import { releaseAt } from "../lifecycle";
import { CLAIM_COPY, breakGlassOpen, heirSignIn, reanimate } from "./claim";
import { acceptInvite, inviteKind } from "./invite";
import { reseal, type Outcome } from "./manage";
import { newVault } from "./newVault";
import { RETIRED_COPY } from "./retired";
import { DeadBoltRuntime, lifecycleOf } from "./runtime";
import type { StorageLike } from "./vaultStore";

const msg = (r: Outcome<unknown>): string => (r.ok ? "" : r.message);
const T0 = 1_767_225_600_000;
const PW = "a password only I know";
const SECRET = "Dear Aisha, the wallet words are: ghost lantern velvet.";
const owner = { account: "owner@example.com", address: "0x" + "ab".repeat(32) };

function memoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

/** A vault with its heir card (A) and, when asked, a sealed backup. Sealing is slow on purpose, so only when needed. */
async function world(opts: { backup?: boolean; accepted?: boolean } = {}) {
  const rt = new DeadBoltRuntime({ storage: memoryStorage(), startMs: T0, autoRetry: false });
  const created = await createVault(SECRET);
  const v = newVault({
    heirName: "Aisha Bello",
    heirEmail: "aisha@example.com",
    intervalDays: 30,
    channel: "Email",
    vault: created.vault,
    owner,
    shards: { a: created.shards.a, c: created.shards.c },
    manageHash: await manageHashOf(created.shards.b),
    born: T0,
  });
  expect((await rt.createVault(v, created.shards.c)).ok).toBe(true);
  if (opts.accepted !== false) expect((await acceptInvite(rt, v.inviteToken)).ok).toBe(true);
  const backup = opts.backup ? await sealBackup({ shardB: created.shards.b, vault: created.vault }, PW) : "";
  const release = () => {
    rt.jumpToRelease();
    rt.tick(0);
  };
  const cut = async () => {
    rt.setCut(true);
    await rt.connection.read();
  };
  return { rt, created, backup, release, cut, a: created.shards.a };
}

describe("the invitation", () => {
  it("is valid only with the code on the card", async () => {
    const { rt } = await world({ accepted: false });
    const v = rt.vault!;
    expect(inviteKind(v, v.inviteToken)).toBe("valid");
    expect(inviteKind(v, "")).toBe("incomplete");
    expect(inviteKind(v, "nope")).toBe("incomplete");
    expect(inviteKind(null, v.inviteToken)).toBe("none");
  });
  it("accepting records the heir's account and writes it in the notebook", async () => {
    const { rt } = await world({ accepted: false });
    const v = rt.vault!;
    const r = await acceptInvite(rt, v.inviteToken);
    expect(r).toEqual({ ok: true, value: "aisha@example.com" });
    expect(v.heir.accepted).toBe(true);
    expect(v.heir.account).toBe("aisha@example.com");
    expect(v.log.at(-1)?.msg).toBe("Aisha Bello accepted as aisha@example.com. The last piece can only be released to that account.");
  });
  it("is refused while the chain is cut: wasn't sent, nothing changed", async () => {
    const { rt, cut } = await world({ accepted: false });
    await cut();
    const r = await acceptInvite(rt, rt.vault!.inviteToken);
    expect(msg(r)).toBe("Can't reach the chain, so your acceptance wasn't sent. Nothing changed. Try again when it's back.");
    expect(rt.vault!.heir.accepted).toBe(false);
  });
  it("a missing or wrong code accepts nothing", async () => {
    const { rt } = await world({ accepted: false });
    expect(msg(await acceptInvite(rt, ""))).toContain("missing its code");
    expect(rt.vault!.heir.accepted).toBe(false);
  });
});

describe("signing in as the heir", () => {
  it("is refused while shard C is locked", async () => {
    const { rt } = await world();
    expect(msg(await heirSignIn(rt))).toBe(CLAIM_COPY.locked);
    expect(rt.heirSignedIn).toBe(false);
    expect(rt.releasedC).toBeNull();
  });
  it("hands shard C to the account that accepted, once the chain says released", async () => {
    const { rt, release, created } = await world();
    release();
    const r = await heirSignIn(rt);
    expect(r).toEqual({ ok: true, value: "aisha@example.com" });
    expect(rt.heirSignedIn).toBe(true);
    expect(rt.releasedC).toBe(created.shards.c);
  });
  it("never-accepted: says so and points to break-glass", async () => {
    const { rt, release } = await world({ accepted: false });
    release();
    const r = await heirSignIn(rt);
    expect(msg(r)).toBe(
      "Aisha Bello never accepted the invitation, so the chain can't release the last piece to their account. Use the break-glass route below.",
    );
    expect(rt.heirSignedIn).toBe(false);
  });
  it("is refused while the chain is cut, even if the last answer was RELEASED", async () => {
    const { rt, release, cut } = await world();
    release();
    await cut();
    const r = await heirSignIn(rt);
    expect(msg(r)).toBe("Can't reach the chain, so the request wasn't sent. Nothing changed. Try again when it's back.");
    expect(rt.releasedC).toBeNull();
  });
});

describe("reanimating with card A + released shard C", () => {
  it("reveals the secret", async () => {
    const { rt, release, a } = await world();
    release();
    await heirSignIn(rt);
    const r = await reanimate(rt, a);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.text).toBe(SECRET);
      expect(r.value.meta).toMatch(/^Left for Aisha Bello · opened on day \d{3}$/);
      expect(r.value.note).toContain("DeadBolt never saw this");
    }
    expect(rt.vault!.log.at(-1)?.msg).toBe("Aisha Bello rebuilt the key from shards A + C.");
  });
  it("while locked: the owner may still be alive (and no joke)", async () => {
    const { rt, a } = await world();
    const m = msg(await reanimate(rt, a));
    expect(m).toBe("Shard C is still locked. The owner may still be alive.");
    expect(m).not.toMatch(/awkward/);
  });
  it("without the heir's sign-in: asks for it", async () => {
    const { rt, release, a } = await world();
    release();
    expect(msg(await reanimate(rt, a))).toBe(CLAIM_COPY.needSignIn);
  });
  it("never-accepted: the normal route is closed, pointing to break-glass", async () => {
    const { rt, release, a } = await world({ accepted: false });
    release();
    expect(msg(await reanimate(rt, a))).toContain("never accepted the invitation");
    expect(msg(await reanimate(rt, a))).toContain("break-glass route");
  });
  it("invalid text: That doesn't look like a DeadBolt shard.", async () => {
    const { rt, release } = await world();
    release();
    await heirSignIn(rt);
    expect(msg(await reanimate(rt, "hello"))).toBe(COPY.badShard);
    expect(msg(await reanimate(rt, ""))).toBe(COPY.badShard);
  });
  it("duplicate: pasting shard C as the card says You need two different shards.", async () => {
    const { rt, release, created } = await world();
    release();
    await heirSignIn(rt);
    expect(msg(await reanimate(rt, created.shards.c))).toBe(COPY.sameShard);
  });
  it("wrong vault: a card from another vault opens nothing", async () => {
    const { rt, release } = await world();
    const other = await createVault("somebody else's secret");
    release();
    await heirSignIn(rt);
    const r = await reanimate(rt, other.shards.a);
    expect(msg(r)).toBe("The parts don't fit. That shard belongs to another vault.");
  });
  it("a read failure never looks like a release: cut during grace, the chain passes the release time, nothing opens", async () => {
    const { rt, cut, a } = await world();
    rt.jumpToGrace();
    rt.tick(0);
    expect(rt.display()?.state).toBe("GRACE");
    await cut();
    rt.jumpToRelease(); // the chain's clock runs on while we can't read it
    rt.tick(1000);
    expect(rt.clock.time).toBeGreaterThan(releaseAt(lifecycleOf(rt.vault!)));
    expect(rt.display()?.state).toBe("GRACE");
    expect(rt.display()?.stale).toBe(true);
    expect(msg(await reanimate(rt, a))).toBe(CLAIM_COPY.unreachable);
    expect(msg(await heirSignIn(rt))).toContain("wasn't sent");
    expect(rt.releasedC).toBeNull();
    expect(rt.vault!.outbox.some((m) => m.kind === "release")).toBe(false);
    const view = claimView({
      hasVault: true, heirName: "Aisha Bello", accepted: true, account: "aisha@example.com", status: rt.connection.status,
      state: rt.display()!.state, signedIn: rt.heirSignedIn, shardC: rt.releasedC, opensIn: "1d",
    });
    expect(view.open).toBe(false);
    expect(view.blind).toBe(true);
    expect(view.box).toContain("We won't guess");
    expect(view.box).toContain("break-glass route");

    // restored: the app catches up first, and only then does the release show
    rt.setCut(false);
    await rt.connection.read();
    rt.tick(0);
    expect(rt.display()?.state).toBe("RELEASED");
    expect(rt.vault!.outbox.some((m) => m.kind === "release")).toBe(true);
  });
});

describe("break-glass: card A + sealed backup + password, no chain", () => {
  it("opens the vault while the chain is cut, and before release (by design)", async () => {
    const { rt, cut, a, backup } = await world({ backup: true });
    await cut();
    expect(rt.display()?.state).toBe("ALIVE");
    const r = await breakGlassOpen(rt, a, backup, PW);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.text).toBe(SECRET);
      expect(r.value.meta).toMatch(/opened by break-glass on day \d{3}$/);
    }
  });
  it("works on a device with no vault at all: the DBB2 backup carries its own copy", async () => {
    const { a, backup } = await world({ backup: true });
    const stranger = new DeadBoltRuntime({ storage: memoryStorage(), startMs: T0, autoRetry: false });
    const r = await breakGlassOpen(stranger, a, backup, PW);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.text).toBe(SECRET);
      expect(r.value.meta).toBe("Opened by break-glass");
    }
  });
  it("never touches the chain: a cut chain stays untouched and no write is attempted", async () => {
    const { rt, cut, a, backup } = await world({ backup: true });
    await cut();
    const failures = rt.connection.failures;
    await breakGlassOpen(rt, a, backup, PW);
    expect(rt.connection.failures).toBe(failures);
  });
  it("needs the card first", async () => {
    const { rt, backup } = await world({ backup: true });
    expect(msg(await breakGlassOpen(rt, "  ", backup, PW))).toBe("Paste your card (shard A) above first. The backup alone opens nothing.");
  });
  it("invalid card text", async () => {
    const { rt, backup } = await world({ backup: true });
    expect(msg(await breakGlassOpen(rt, "garbage", backup, PW))).toBe(COPY.badShard);
  });
  it("not a backup", async () => {
    const { rt, a } = await world();
    expect(msg(await breakGlassOpen(rt, a, "hello", PW))).toBe(COPY.badBackup);
  });
  it("wrong password reveals nothing", async () => {
    const { rt, a, backup } = await world({ backup: true });
    expect(msg(await breakGlassOpen(rt, a, backup, "not the password"))).toBe(COPY.wrongPassword);
  });
  it("the same shard twice: You need two different shards.", async () => {
    const { rt, created, backup } = await world({ backup: true });
    // shard B (x = 2) in the card box, together with the backup that holds shard B
    expect(msg(await breakGlassOpen(rt, created.shards.b, backup, PW))).toBe(COPY.sameShard);
  });
  it("a backup from another vault reveals nothing", async () => {
    const { rt, a } = await world();
    const other = await createVault("another");
    const foreign = await sealBackup({ shardB: other.shards.b, vault: other.vault }, PW);
    expect(msg(await breakGlassOpen(rt, a, foreign, PW))).toBe(COPY.wrongPassword);
  });
});

describe("retired pieces say so plainly", () => {
  it("after a reseal: the old card, the old backup and the old invitation are retired everywhere", async () => {
    const { rt, a, backup } = await world({ backup: true, accepted: false });
    const oldToken = rt.vault!.inviteToken;
    const r = await reseal(rt, { heirName: "Aisha Bello", heirEmail: "aisha@example.com", secret: "a new secret", sealedBackup: backup, password: PW });
    expect(r.ok).toBe(true);

    // /invite
    expect(inviteKind(rt.vault, oldToken)).toBe("withdrawn");
    expect(msg(await acceptInvite(rt, oldToken))).toBe("This invitation is no longer active.");
    expect(inviteKind(rt.vault, rt.vault!.inviteToken)).toBe("valid");

    // /claim: the old card, even though nothing is released yet
    expect(msg(await reanimate(rt, a))).toBe(RETIRED_COPY.card);
    // break-glass: the old card, then (with a fresh card) the old backup
    expect(msg(await breakGlassOpen(rt, a, backup, PW))).toBe(RETIRED_COPY.card);
    const newCard = rt.vault!.demoShards!.a;
    expect(msg(await breakGlassOpen(rt, newCard, backup, PW))).toBe(RETIRED_COPY.backup);
  });
});
