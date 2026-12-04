# Design Document — DeadBolt UI

> Kiro spec. In the `deadbolt` repo this lives at `.kiro/specs/deadbolt-ui/design.md`.

## Overview

The DeadBolt UI is a Next.js (App Router) + TypeScript frontend styled with CSS Modules (no Tailwind). It ports the
`deadbolt-lab` prototype into production structure. All plaintext-touching cryptography runs client-side; the backend
and chain only ever see ciphertext and shard C.

Two runtime modes share every component:

| Mode | Clock | Pulse source | Storage |
| --- | --- | --- | --- |
| **Demo** (default) | `SimulatedClock` (1 day = 1 s) | Pulse button only | `localStorage` |
| **Live** | `OnChainClock` | Email / Telegram / SMS links + button | Chain + backend metadata |

## Architecture

```
app/
  page.tsx                  Anatomy (landing)
  table/page.tsx            Operating Table (create)
  vitals/page.tsx           Vitals (owner)
  claim/page.tsx            Reading of the Will (heir)
  layout.tsx                TopBar, DemoPill, Grain, Flash, Toast, PlatesCredit
components/
  Ecg.tsx                   sweep-style canvas monitor, props: mode
  Plate.tsx                 bone-paper engraving card with caption + onError hide
  Etched.tsx                full-bleed inverted engraving backdrop
  Stepper.tsx, ShardChip.tsx, PulseButton.tsx, LifecycleTrack.tsx, ShardMap.tsx, LabNotebook.tsx, Tombstone.tsx
lib/
  crypto/shamir.ts          GF(2^8) split/combine (ported from deadbolt-lab/shamir.js)
  crypto/vault.ts           AES-256-GCM encrypt/decrypt, key generation, shard encode/decode
  lifecycle.ts              pure state machine: stateOf(), dueAt(), releaseAt()
  clock/ChainClock.ts       interface + SimulatedClock + OnChainClock
  pulse/PulseChannel.ts     interface + implementations
  store/vaultStore.ts       React context; persistence per mode
styles/
  tokens.css                design tokens from the steering file
```

### Data flow: create

1. The browser generates a 32-byte key and a 12-byte IV and encrypts the secret (AES-256-GCM).
2. `shamir.split(key, 3, 2)` produces A, B and C; the key and plaintext references are dropped.
3. A → heir card (download/print), B → owner backup (download), C → `ChainClock.lockShard(c, releaseAt)`.
4. Ciphertext + IV → the vault object on Sui (secrets are small) **and** inside the sealed backup. Never only on
   DeadBolt's backend. Walrus is optional for large attachments only: storage is bought for at most ~2 years at a time
   and must be renewed, so a funded contract renews it and the ciphertext is never kept on Walrus alone. No shard is
   ever sent to the backend.

### Data flow: claim

1. The heir pastes A. The UI asks `ChainClock.releasedShard(vaultId)`.
2. If released, `shamir.combine([A, C])` → AES-GCM decrypt → reveal. A GCM auth failure means the wrong shard.

## Components and Interfaces

```ts
type LifecycleState = "ALIVE" | "FLATLINE" | "GRACE" | "RELEASED";

interface ChainClock {
  now(): Promise<number>;                                  // ms
  lockShard(vaultId: string, shard: string, intervalMs: number, graceMs: number): Promise<void>;
  recordPulse(vaultId: string): Promise<{ lastPulse: number }>;
  status(vaultId: string): Promise<{ lastPulse: number; released: boolean }>;
  releasedShard(vaultId: string): Promise<string | null>;  // null until released
}

interface PulseChannel {
  kind: "Email" | "Telegram" | "SMS" | "Button";
  // live: backend issues one-time pulse links; tapping one calls ChainClock.recordPulse
}
```

**Recommended `OnChainClock`:** a Sui Move object storing `last_pulse_ms`, read with `clock::timestamp_ms()`, with shard C
encrypted via **Sui Seal** under a `seal_approve` policy that passes only when
`now ≥ last_pulse + interval + grace`. This is the pattern already proven in Persist. Any chain with a native clock and
policy-gated decryption works behind the same interface.

### Lifecycle (pure, unit-tested)

```ts
const DAY = 86_400_000, GRACE = 14 * DAY, MISSES = 3; // matches the engine's steering rules
stateOf({ lastPulse, intervalMs }, now):
  now < lastPulse + intervalMs                        → ALIVE
  now < lastPulse + MISSES * intervalMs               → FLATLINE  (1st or 2nd missed check-in)
  now < lastPulse + MISSES * intervalMs + GRACE       → GRACE     (alarms on every channel)
  otherwise                                           → RELEASED  (terminal)
```

### State names

The Python engine (`src/vault.py`) and the UI use different names for the same four states. The UI names are display names only. Nothing in the Python code is renamed.

| Python engine (`VaultState`) | UI (`LifecycleState`) | Headline | Meaning |
| --- | --- | --- | --- |
| `ACTIVE` | `ALIVE` | "Subject is alive." | Pulse is within the interval. |
| `PING_MISSED` | `FLATLINE` | "Check-in missed (n of 3)." | 1st or 2nd missed check-in in a row. |
| `GRACE_PERIOD` | `GRACE` | "Grace period. Tap to live." | 3 missed in a row; 14-day window running. |
| `DECEASED_RELEASED` | `RELEASED` | "It has risen." | Grace expired; shard C released. Terminal. |

### Shard encoding

`DB1-<index>-<hex>`. This is human-pasteable and versioned, so the format can change later.

## Data Models

```ts
interface Vault {
  id: string;
  heirName: string;
  heirEmail?: string;
  intervalDays: 7 | 30 | 90;
  channel: "Email" | "Telegram" | "SMS";
  iv: string;          // hex
  ciphertext: string;  // hex
  born: number;        // ms
  lastPulse: number;   // ms (live: mirrored from chain)
  log: { t: number; msg: string; kind: "v" | "r" | "e" | "" }[];
  // demo only, never sent anywhere:
  demoShards?: { a: string; b: string; c: string };
}
```

## Trust model (displayed in the UI)

| Component | Trust | Label shown |
| --- | --- | --- |
| Shamir split, AES-GCM | None: runs in the owner's browser | "Encrypted on your device" |
| Heir binding | The invitation code is printed on the heir's card (never seen by DeadBolt); the heir accepts with Google and the vault stores their address; the release only goes to that address | "Released only to the account your heir accepted with." |
| Owner backup (shard B) | Sealed with the owner's password. Alone: nothing. With the heir's card *and* the password: opens the vault without the chain, by design (break-glass) | "Sealed with a password only you know. Even your heir can't use it alone." |
| Shard C release | Chain clock + Seal key-server threshold | "Released by the chain clock" |
| Check-ins | Signed by the owner's zkLogin address; DeadBolt only sponsors the fee (Enoki) | "Signed by you. DeadBolt pays the fee but can't sign for you." |
| Sign-in | Google plus Enoki's managed salt. Together they could sign as the owner, which could only *delay* a release, never open a vault | "Sign-in by Google. The worst it could do is keep your vault shut longer." |

**Who could open a vault early, all of them stated in the UI:**

- A colluding majority (threshold) of the Seal key-server committee **plus** the heir's card. The real build targets
  Seal's decentralized (committee) key server, run by independent operators with threshold MPC; it is live on Sui
  testnet today, with independent key servers in a t-of-n setup as the fallback.
- Whoever holds the sealed backup **and** its password, **plus** the heir's card (break-glass, by design).
- Nobody else: not DeadBolt, not Google, not Mysten. Google + Enoki's salt could sign as the owner, which only lets
  them check in or change the interval (delay); `set_interval` refuses any change that would bring the release
  earlier, and reseal and destroy also need proof of shard B.

The Move package is made immutable after audit (`sui::package::make_immutable` destroys the UpgradeCap), so the
release rule can never be changed, at the cost of no later bug fixes.

**Known risk, stated honestly:** if DeadBolt stops sponsoring fees, check-ins still work from the owner's own wallet, and
reminders plus 14 days of alarms on every channel give the owner time to notice. DeadBolt can never sign a check-in.

### Signed check-ins (Sui)

```move
public struct Vault has key { id: UID, owner: address, last_pulse_ms: u64, interval_ms: u64 }

/// Only the owner's own (zkLogin) address can check in. The sponsor pays gas but can't sign.
public fun pulse(v: &mut Vault, clock: &Clock, ctx: &TxContext) {
    assert!(ctx.sender() == v.owner, ENotOwner);
    v.last_pulse_ms = clock.timestamp_ms();
}
```

The check-in page builds this transaction, the owner signs it through Enoki's zkLogin wallet, and DeadBolt's server
asks Enoki to sponsor and submit it. The fallback path signs and pays from the same address with the owner's own gas.

### Messages

A small worker watches each vault's on-chain state (last check-in, deadlines) and sends exactly one message per event
per cycle: `r1`, `r2` (owner reminders), `grace` (owner, every channel, daily) and `release` (heir). A cycle is keyed
by the last check-in time, so a new check-in starts a fresh cycle. The worker only ever holds contact details and
public chain state, never secrets, shards or invitation codes. Templates live in one file so the copy can be reviewed.

### Heir-bound release (Sui + Seal)

```move
// Vault gains: heir: Option<address>, invite_hash: vector<u8>
public fun accept_heir(v: &mut Vault, code: vector<u8>, ctx: &TxContext) {
    assert!(hash::sha2_256(code) == v.invite_hash, EBadInvite);
    assert!(option::is_none(&v.heir), EAlreadyAccepted);
    v.heir = option::some(ctx.sender());
}

/// Seal key servers only release the decryption key if this passes.
entry fun seal_approve(id: vector<u8>, v: &Vault, clock: &Clock, ctx: &TxContext) {
    assert!(clock.timestamp_ms() >= release_at(v), ETooSoon);
    assert!(option::contains(&v.heir, &ctx.sender()), ENotHeir);
}
```

### Chain connection states

```ts
type ChainStatus = "reading" | "ok" | "unreachable";
interface ChainView { status: ChainStatus; lastSeen?: { state: State; lastPulse: number; at: number } }
```

- Every chain page starts in `reading` and shows the cached `lastSeen` (dimmed) until the first answer.
- `unreachable` keeps `lastSeen`. The UI derives the state from `lastSeen` only, never from the device clock, so
  a long outage can't make a vault look released.
- Writes (`pulse`, `accept_heir`, the Seal request, `set_interval`, `reseal`, `destroy`) are disabled while not `ok`
  and fail loudly ("wasn't sent, nothing changed"). Nothing is queued silently.
- Retries back off (1 s, 2 s, 5 s, 10 s, then every 30 s) and "Try again" retries at once.
- The message worker follows the same rule: no chain answer, no message. A release notice is only sent after the
  chain itself reports the release.

### Managing a vault (Sui)

```move
// Vault gains: version: u64 (starts at 1)
/// Signature only, so it may never bring the release earlier: a stolen sign-in can only delay a release
/// (security-invariants.md, section 5). Lengthening is always allowed before release; shortening only once
/// the shorter schedule's release time is no earlier than the current one.
public fun set_interval(v: &mut Vault, interval_ms: u64, clock: &Clock, ctx: &TxContext) {
    assert!(ctx.sender() == v.owner, ENotOwner);
    assert_interval(interval_ms);                        // 7, 30 or 90 days
    let now = clock.timestamp_ms();
    assert!(now < release_at(v), EReleased);
    assert!(now + 3 * interval_ms + GRACE_MS >= release_at(v), EWouldShorten);
    v.interval_ms = interval_ms;
    v.last_pulse_ms = now; // a signed change is also a check-in
}

/// Change the heir or the contents: the browser made a new key, new pieces and a new invite code.
// Vault gains: manage_hash = sha256(sha256(shard B)), set at create and at every reseal.
// reseal and destroy need proof = sha256(shard B), which only someone who can open the sealed backup can compute.
// So a stolen Google sign-in alone can check in or change the interval (delay), never reseal or destroy.
public fun reseal(v: &mut Vault, proof: vector<u8>, new_manage_hash: vector<u8>, sealed_c: vector<u8>,
                  invite_hash: vector<u8>, keep_heir: bool, clock: &Clock, ctx: &TxContext) {
    assert!(ctx.sender() == v.owner, ENotOwner);
    assert!(hash::sha2_256(proof) == v.manage_hash, EBadProof);
    v.manage_hash = new_manage_hash;
    assert!(clock.timestamp_ms() < release_at(v), EReleased);
    v.version = v.version + 1;           // seal_approve refuses ids from older versions
    v.sealed_c = sealed_c;
    v.invite_hash = invite_hash;
    if (!keep_heir) v.heir = option::none();
    v.last_pulse_ms = clock.timestamp_ms();
}

public fun destroy(v: Vault, proof: vector<u8>, ctx: &TxContext) {
    assert!(ctx.sender() == v.owner, ENotOwner);
    assert!(hash::sha2_256(proof) == v.manage_hash, EBadProof);
    let Vault { id, .. } = v;
    object::delete(id);                  // nothing left for seal_approve to approve
}
```

`seal_approve` also checks that the requested id is this vault's id plus its **current** version, so a piece sealed
for an older version can never be released. Retired cards and backups fail to open because their key no longer
matches the stored ciphertext; the UI also keeps short fingerprints (SHA-256) of retired pieces so it can say so
plainly instead of showing a generic error. If the encrypted vault lives on Walrus, the old blob is deleted on reseal
and destroy.

### Sealed backup format

`DBB2-<salt 16 bytes hex>-<iv 12 bytes hex>-<AES-256-GCM ciphertext hex>`. The plaintext is JSON:
`{ b: "DB1-2-…", iv, ct }`, i.e. shard B plus a copy of the encrypted vault, so break-glass needs nothing from the
chain or DeadBolt. `DBB1-` (shard B only) is still read for older backups. The key comes from the password via Argon2id (production) or PBKDF2-HMAC-SHA256 with 600,000 iterations
(prototype). The version prefix lets the format change later without breaking old backups.

## Error Handling

- WebCrypto unavailable → block creation with "This browser is too old for WebCrypto."
- Invalid shard text, duplicate shard index, GCM auth failure → the exact copy in Requirement 5.
- Chain read failure in live mode → keep the last known state, show "Can't reach the chain. Showing what it last told us (day N)," offer "Try again", and never infer RELEASED from a failure. See *Chain connection states* below.
- Engraving load failure → the plate hides itself (`onError`).

## Testing Strategy

- **Unit:** `shamir` round-trip for every 2-of-3 pair, 200 random keys; `lifecycle.stateOf` at each boundary (±1 ms); shard encode/decode.
- **Invariant tests** (wired to the existing Kiro save hook): no network call carries plaintext, the unsplit key, or shards A or B (assert on mocked `fetch`); RELEASED is terminal.
- **E2E (Playwright, 390px and 1366px):** create → skip to grace → pulse → back to ALIVE; create → skip to release → claim → reveal matches the input.
- **Visual:** screenshot each route in demo mode for the Devpost gallery.
