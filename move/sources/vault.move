/// DeadBolt's on-chain clock (the Hand). One shared `Vault` per owner's vault.
///
/// What the chain enforces (.kiro/steering/security-invariants.md, .kiro/specs/deadbolt-ui/design.md):
///  - Time is `Clock` 0x6, in milliseconds, everywhere. Every deadline is inclusive (`now >= deadline`).
///  - Release time = last check-in + 3 x interval + 14 days (3 missed check-ins, then the fixed grace period).
///  - Only the owner's address can check in, change the interval, reseal or destroy. A sponsor pays gas but can't sign.
///  - Reseal and destroy also need `proof = sha256(shard B)`; the vault stores only `manage_hash = sha256(proof)`.
///    So a stolen sign-in alone can only check in or change the interval, and neither can bring the release earlier.
///  - Once released, nothing but destroy works: no check-in, interval change or reseal can undo a release.
///  - `seal_approve` (Seal key servers) passes only when the clock is past the release time AND the sender is the
///    heir who accepted the invitation AND the requested id is this vault's id plus its CURRENT version.
///
/// Replay: every check-in is a transaction signed by the owner. Sui's transaction digests and object versions make
/// each one single-use, so no extra nonce is kept here.
module deadbolt::vault;

use std::bcs;
use std::hash;
use sui::clock::Clock;

// ---- time ----
const DAY_MS: u64 = 86_400_000;
const GRACE_MS: u64 = 14 * 86_400_000;
const MISSES_TO_GRACE: u64 = 3;

// ---- lifecycle states, as numbers (matches the UI's ALIVE / FLATLINE / GRACE / RELEASED) ----
const ALIVE: u8 = 0;
const FLATLINE: u8 = 1;
const GRACE: u8 = 2;
const RELEASED: u8 = 3;

// ---- errors ----
#[error]
const ENotOwner: vector<u8> = b"Only the owner's address can do this.";
#[error]
const EReleased: vector<u8> = b"The vault has been released. Only destroy is possible now.";
#[error]
const EBadInvite: vector<u8> = b"That invitation code does not match this vault.";
#[error]
const EAlreadyAccepted: vector<u8> = b"An heir has already accepted this vault's invitation.";
#[error]
const ETooSoon: vector<u8> = b"The release time has not been reached.";
#[error]
const ENotHeir: vector<u8> = b"Only the heir who accepted the invitation can receive the release.";
#[error]
const EBadProof: vector<u8> = b"That proof does not match this vault's sealed backup.";
#[error]
const EBadInterval: vector<u8> = b"The check-in interval must be 7, 30 or 90 days.";
#[error]
const EWrongVersion: vector<u8> = b"That id is not this vault's current version.";
#[error]
const EBadHash: vector<u8> = b"Hashes must be 32 bytes.";
#[error]
const EWouldShorten: vector<u8> = b"A new interval may not bring the release time earlier.";

public struct Vault has key {
    id: UID,
    /// The owner's (zkLogin) address: the only one allowed to check in or manage the vault.
    owner: address,
    last_pulse_ms: u64,
    interval_ms: u64,
    /// The address that accepted the invitation. None until then.
    heir: Option<address>,
    /// sha256 of the invitation code printed on the heir's card. The code itself never reaches the chain
    /// until the heir accepts.
    invite_hash: vector<u8>,
    /// sha256(sha256(shard B)), set at create and at every reseal.
    manage_hash: vector<u8>,
    /// Starts at 1, +1 on every reseal. Seal ids from older versions are refused.
    version: u64,
    /// Shard C, encrypted with Seal under this package's `seal_approve`.
    sealed_c: vector<u8>,
    /// The encrypted vault (IV + AES-256-GCM ciphertext). Useless without two shards.
    ciphertext: vector<u8>,
}

// =====================================================================
// Create
// =====================================================================

/// Create and share a vault. The sender becomes the owner, and creating counts as the first check-in.
public fun create(
    interval_ms: u64,
    manage_hash: vector<u8>,
    invite_hash: vector<u8>,
    sealed_c: vector<u8>,
    ciphertext: vector<u8>,
    clock: &Clock,
    ctx: &mut TxContext,
): ID {
    assert_interval(interval_ms);
    assert!(manage_hash.length() == 32 && invite_hash.length() == 32, EBadHash);
    let vault = Vault {
        id: object::new(ctx),
        owner: ctx.sender(),
        last_pulse_ms: clock.timestamp_ms(),
        interval_ms,
        heir: option::none(),
        invite_hash,
        manage_hash,
        version: 1,
        sealed_c,
        ciphertext,
    };
    let id = object::id(&vault);
    transfer::share_object(vault);
    id
}

// =====================================================================
// The owner: check in, change the interval (signature only)
// =====================================================================

/// "I'm alive." Only the owner's address can check in; a sponsor pays the gas but is not the sender.
public fun pulse(v: &mut Vault, clock: &Clock, ctx: &TxContext) {
    assert!(ctx.sender() == v.owner, ENotOwner);
    let now = clock.timestamp_ms();
    assert!(now < release_at(v), EReleased);
    v.last_pulse_ms = now;
}

/// A signed change is also a check-in. It may never bring the release time earlier, so a stolen sign-in
/// can only delay a release (security-invariants.md, section 5).
public fun set_interval(v: &mut Vault, interval_ms: u64, clock: &Clock, ctx: &TxContext) {
    assert!(ctx.sender() == v.owner, ENotOwner);
    assert_interval(interval_ms);
    let now = clock.timestamp_ms();
    assert!(now < release_at(v), EReleased);
    assert!(release_at_from(now, interval_ms) >= release_at(v), EWouldShorten);
    v.interval_ms = interval_ms;
    v.last_pulse_ms = now;
}

// =====================================================================
// The heir: accept the invitation
// =====================================================================

/// The heir accepts with the code from their card. Their address is the only one the release can go to.
public fun accept_heir(v: &mut Vault, code: vector<u8>, ctx: &TxContext) {
    assert!(hash::sha2_256(code) == v.invite_hash, EBadInvite);
    assert!(v.heir.is_none(), EAlreadyAccepted);
    v.heir = option::some(ctx.sender());
}

// =====================================================================
// The owner: reseal and destroy (signature AND proof of the sealed backup)
// =====================================================================

/// Change the heir or the contents. The browser made a new key, new pieces and a new invitation code.
/// Needs `proof = sha256(old shard B)`. Bumps the version, so pieces sealed for the old version are never released.
public fun reseal(
    v: &mut Vault,
    proof: vector<u8>,
    new_manage_hash: vector<u8>,
    sealed_c: vector<u8>,
    ciphertext: vector<u8>,
    invite_hash: vector<u8>,
    keep_heir: bool,
    clock: &Clock,
    ctx: &TxContext,
) {
    assert!(ctx.sender() == v.owner, ENotOwner);
    assert!(hash::sha2_256(proof) == v.manage_hash, EBadProof);
    let now = clock.timestamp_ms();
    assert!(now < release_at(v), EReleased);
    assert!(new_manage_hash.length() == 32 && invite_hash.length() == 32, EBadHash);
    v.manage_hash = new_manage_hash;
    v.version = v.version + 1;
    v.sealed_c = sealed_c;
    v.ciphertext = ciphertext;
    v.invite_hash = invite_hash;
    if (!keep_heir) v.heir = option::none();
    v.last_pulse_ms = now;
}

/// Delete the vault and its locked piece, so nothing can ever be released. Also allowed after release:
/// it removes the vault but never reverses a release that already happened.
public fun destroy(v: Vault, proof: vector<u8>, ctx: &TxContext) {
    assert!(ctx.sender() == v.owner, ENotOwner);
    assert!(hash::sha2_256(proof) == v.manage_hash, EBadProof);
    let Vault { id, .. } = v;
    id.delete();
}

// =====================================================================
// Seal: the release policy
// =====================================================================

/// Seal key servers release the key for `id` only if this does not abort.
/// `id` must be `seal_id(v)`: this vault's id followed by its current version (BCS u64).
entry fun seal_approve(id: vector<u8>, v: &Vault, clock: &Clock, ctx: &TxContext) {
    assert!(id == seal_id(v), EWrongVersion);
    assert!(clock.timestamp_ms() >= release_at(v), ETooSoon);
    assert!(v.heir.contains(&ctx.sender()), ENotHeir);
}

/// The Seal identity for this vault's current version: object id bytes ++ bcs(version).
public fun seal_id(v: &Vault): vector<u8> {
    let mut id = object::id(v).to_bytes();
    id.append(bcs::to_bytes(&v.version));
    id
}

// =====================================================================
// Reading the vault
// =====================================================================

/// When the 3rd missed check-in lands and the 14-day grace period opens.
public fun grace_at(v: &Vault): u64 { v.last_pulse_ms + MISSES_TO_GRACE * v.interval_ms }

/// When shard C may be released (inclusive).
public fun release_at(v: &Vault): u64 { release_at_from(v.last_pulse_ms, v.interval_ms) }

/// 0 ALIVE, 1 FLATLINE, 2 GRACE, 3 RELEASED, at chain time `now`. Same boundaries as the UI's lifecycle.ts.
public fun state_at(v: &Vault, now: u64): u8 {
    if (now < v.last_pulse_ms + v.interval_ms) ALIVE
    else if (now < grace_at(v)) FLATLINE
    else if (now < release_at(v)) GRACE
    else RELEASED
}

public fun state(v: &Vault, clock: &Clock): u8 { state_at(v, clock.timestamp_ms()) }

public fun is_released(v: &Vault, clock: &Clock): bool { clock.timestamp_ms() >= release_at(v) }

public fun owner(v: &Vault): address { v.owner }

public fun last_pulse_ms(v: &Vault): u64 { v.last_pulse_ms }

public fun interval_ms(v: &Vault): u64 { v.interval_ms }

public fun heir(v: &Vault): Option<address> { v.heir }

public fun version(v: &Vault): u64 { v.version }

public fun manage_hash(v: &Vault): vector<u8> { v.manage_hash }

public fun invite_hash(v: &Vault): vector<u8> { v.invite_hash }

public fun sealed_c(v: &Vault): vector<u8> { v.sealed_c }

public fun ciphertext(v: &Vault): vector<u8> { v.ciphertext }

public fun day_ms(): u64 { DAY_MS }

public fun grace_ms(): u64 { GRACE_MS }

// =====================================================================
// Internal
// =====================================================================

fun release_at_from(last_pulse_ms: u64, interval_ms: u64): u64 {
    last_pulse_ms + MISSES_TO_GRACE * interval_ms + GRACE_MS
}

fun assert_interval(interval_ms: u64) {
    assert!(interval_ms == 7 * DAY_MS || interval_ms == 30 * DAY_MS || interval_ms == 90 * DAY_MS, EBadInterval);
}

#[test_only]
/// Lets the tests (another module) reach the private `seal_approve` entry function exactly as Seal would.
public fun seal_approve_for_testing(id: vector<u8>, v: &Vault, clock: &Clock, ctx: &TxContext) {
    seal_approve(id, v, clock, ctx)
}
