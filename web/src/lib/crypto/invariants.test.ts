// Security invariants (.kiro/steering/security-invariants.md, design-system.md):
// the plaintext, the unsplit key, shard A and shard B never leave the browser,
// are never logged, and shard B only ever leaves sealed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { breakGlass, sealBackup } from "./backup";
import { createVault, decodeShard, rebuildKey } from "./vault";
import { toHex } from "./bytes";

const PLAINTEXT = "SEED: abandon ability able about above absent absorb abstract";
const PW = "a password only I know";

/** Every way a secret could be written into a request, as strings to look for. */
function needles(secrets: Record<string, Uint8Array | string>): [string, string][] {
  const out: [string, string][] = [];
  for (const [name, v] of Object.entries(secrets)) {
    const bytes = typeof v === "string" ? new TextEncoder().encode(v) : v;
    const forms = [
      typeof v === "string" ? v : toHex(v),
      toHex(bytes),
      Buffer.from(bytes).toString("base64"),
      Buffer.from(bytes).toString("base64url"),
      encodeURIComponent(typeof v === "string" ? v : toHex(v)),
    ];
    for (const f of forms) out.push([name, f]);
  }
  return out;
}

function leaks(haystack: string, secrets: Record<string, Uint8Array | string>): string[] {
  const hit = needles(secrets).filter(([, n]) => n.length > 0 && haystack.includes(n)).map(([name]) => name);
  return [...new Set(hit)];
}

function serialise(calls: unknown[][]): string {
  return JSON.stringify(calls, (_k, v) =>
    v instanceof Uint8Array || v instanceof ArrayBuffer ? Buffer.from(v as ArrayBuffer).toString("hex") : v,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
const spies: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  fetchMock = vi.fn(async () => new Response("ok"));
  vi.stubGlobal("fetch", fetchMock);
  for (const m of ["log", "info", "warn", "error", "debug"] as const) {
    spies.push(vi.spyOn(console, m).mockImplementation(() => {}));
  }
});
afterEach(() => {
  vi.unstubAllGlobals();
  spies.splice(0).forEach((s) => s.mockRestore());
});

describe("mocked fetch never sees plaintext, key, A or B", () => {
  it("through create, seal, break-glass and the normal A + C rebuild", async () => {
    const { vault, shards } = await createVault(PLAINTEXT);
    const key = rebuildKey(decodeShard(shards.a), decodeShard(shards.c));
    const secrets = { plaintext: PLAINTEXT, key, shardA: shards.a, shardB: shards.b };

    const sealed = await sealBackup({ shardB: shards.b, vault }, PW);
    const opened = await breakGlass(shards.a, sealed, PW);
    expect(new TextDecoder().decode(opened)).toBe(PLAINTEXT);

    // the library must not touch the network at all
    expect(fetchMock).not.toHaveBeenCalled();
    expect(leaks(serialise(fetchMock.mock.calls), secrets)).toEqual([]);

    // nothing written to the console, and no secret in anything that was
    const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    expect(leaks(logged, { ...secrets, password: PW })).toEqual([]);
  });

  it("the sealed backup is the only form of B that can be sent, and it hides B, the vault and the password", async () => {
    const { vault, shards } = await createVault(PLAINTEXT);
    const sealed = await sealBackup({ shardB: shards.b, vault }, PW);
    const key = rebuildKey(decodeShard(shards.a), decodeShard(shards.c));
    const secrets = { plaintext: PLAINTEXT, key, shardA: shards.a, shardB: shards.b, password: PW };
    expect(leaks(sealed, secrets)).toEqual([]);
  });

  it("shard C, the vault ciphertext and the iv are the only pieces meant to travel, and each alone is not the key", async () => {
    const { vault, shards } = await createVault(PLAINTEXT);
    const key = rebuildKey(decodeShard(shards.a), decodeShard(shards.c));
    const outbound = JSON.stringify({ c: shards.c, iv: vault.iv, ct: vault.ct });
    expect(leaks(outbound, { plaintext: PLAINTEXT, key, shardA: shards.a, shardB: shards.b })).toEqual([]);
  });

  it("the detector works: a deliberate leak is caught", async () => {
    const { shards } = await createVault(PLAINTEXT);
    await fetch("https://example.invalid/oops", { method: "POST", body: JSON.stringify({ a: shards.a }) });
    expect(leaks(serialise(fetchMock.mock.calls), { shardA: shards.a, shardB: shards.b })).toEqual(["shardA"]);
    await fetch(`https://example.invalid/?q=${Buffer.from(PLAINTEXT).toString("base64")}`);
    expect(leaks(serialise(fetchMock.mock.calls), { plaintext: PLAINTEXT })).toContain("plaintext");
  });

  it("a failed open does not echo the password or shards into the error", async () => {
    const { vault, shards } = await createVault(PLAINTEXT);
    const sealed = await sealBackup({ shardB: shards.b, vault }, PW);
    const err = await breakGlass(shards.a, sealed, "totally wrong password").catch((e: Error) => e);
    expect(leaks(String((err as Error).message) + String((err as Error).stack), {
      password: "totally wrong password", shardA: shards.a, shardB: shards.b, plaintext: PLAINTEXT,
    })).toEqual([]);
  });
});
