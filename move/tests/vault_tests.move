/// Every assert in deadbolt::vault, plus the boundaries the UI's lifecycle shares (all deadlines inclusive).
#[test_only]
module deadbolt::vault_tests;

use deadbolt::vault::{Self, Vault};
use std::hash;
use sui::clock::{Self, Clock};
use sui::test_scenario::{Self as ts, Scenario};

const OWNER: address = @0xA11CE;
const SPONSOR: address = @0x5B0;
const HEIR: address = @0xB0B;
const STRANGER: address = @0xBAD;

const DAY: u64 = 86_400_000;
const T0: u64 = 1_767_225_600_000;

// ---- fixtures ----

/// sha256(shard B): only someone who can open the sealed backup can compute it.
fun proof(): vector<u8> { hash::sha2_256(b"DB1-2-0123456789abcdef") }
fun manage_hash(): vector<u8> { hash::sha2_256(proof()) }
fun code(): vector<u8> { b"the invitation code on the heir's card" }
fun invite_hash(): vector<u8> { hash::sha2_256(code()) }

/// After a reseal: the new shard B, its proof and hash, and a new invitation.
fun proof2(): vector<u8> { hash::sha2_256(b"DB1-2-fedcba9876543210") }
fun manage_hash2(): vector<u8> { hash::sha2_256(proof2()) }
fun code2(): vector<u8> { b"the new invitation code" }
fun invite_hash2(): vector<u8> { hash::sha2_256(code2()) }

/// A 30-day vault created by OWNER at T0. Returns the scenario (next tx by OWNER) and the clock.
fun setup(): (Scenario, Clock) {
    setup_with(30 * DAY)
}

fun setup_with(interval: u64): (Scenario, Clock) {
    let mut sc = ts::begin(OWNER);
    let mut clock = clock::create_for_testing(sc.ctx());
    clock.set_for_testing(T0);
    vault::create(interval, manage_hash(), invite_hash(), b"sealed shard C v1", b"iv+ciphertext v1", &clock, sc.ctx());
    sc.next_tx(OWNER);
    (sc, clock)
}

fun done(sc: Scenario, clock: Clock, v: Vault) {
    ts::return_shared(v);
    clock.destroy_for_testing();
    sc.end();
}

/// The heir accepts in their own transaction, then the scenario continues as `next`.
fun accept(sc: &mut Scenario, next: address) {
    sc.next_tx(HEIR);
    let mut v = sc.take_shared<Vault>();
    vault::accept_heir(&mut v, code(), sc.ctx());
    ts::return_shared(v);
    sc.next_tx(next);
}

// =====================================================================
// create
// =====================================================================

#[test]
fun create_records_the_owner_and_counts_as_the_first_check_in() {
    let (mut sc, clock) = setup();
    let v = sc.take_shared<Vault>();
    assert!(v.owner() == OWNER);
    assert!(v.last_pulse_ms() == T0);
    assert!(v.interval_ms() == 30 * DAY);
    assert!(v.version() == 1);
    assert!(v.heir().is_none());
    assert!(v.manage_hash() == manage_hash());
    assert!(v.invite_hash() == invite_hash());
    assert!(v.sealed_c() == b"sealed shard C v1");
    assert!(v.ciphertext() == b"iv+ciphertext v1");
    // 3 missed check-ins then 14 days of grace
    assert!(v.grace_at() == T0 + 90 * DAY);
    assert!(v.release_at() == T0 + 90 * DAY + 14 * DAY);
    assert!(vault::grace_ms() == 14 * vault::day_ms());
    done(sc, clock, v);
}

#[test]
fun create_accepts_7_30_and_90_days() {
    let (mut sc, clock) = setup(); // 30 days
    vault::create(7 * DAY, manage_hash(), invite_hash(), b"c", b"ct", &clock, sc.ctx());
    vault::create(90 * DAY, manage_hash(), invite_hash(), b"c", b"ct", &clock, sc.ctx());
    clock.destroy_for_testing();
    sc.end();
}

#[test, expected_failure(abort_code = vault::EBadInterval)]
fun create_refuses_any_other_interval() {
    let (sc, clock) = setup_with(1);
    clock.destroy_for_testing();
    sc.end();
}

#[test, expected_failure(abort_code = vault::EBadHash)]
fun create_refuses_a_short_manage_hash() {
    let mut sc = ts::begin(OWNER);
    let clock = clock::create_for_testing(sc.ctx());
    vault::create(30 * DAY, b"short", invite_hash(), b"c", b"ct", &clock, sc.ctx());
    clock.destroy_for_testing();
    sc.end();
}

#[test, expected_failure(abort_code = vault::EBadHash)]
fun create_refuses_a_short_invite_hash() {
    let mut sc = ts::begin(OWNER);
    let clock = clock::create_for_testing(sc.ctx());
    vault::create(30 * DAY, manage_hash(), b"short", b"c", b"ct", &clock, sc.ctx());
    clock.destroy_for_testing();
    sc.end();
}

// =====================================================================
// the lifecycle (same boundaries as web/src/lib/lifecycle.ts)
// =====================================================================

#[test]
fun state_boundaries_are_inclusive() {
    let (mut sc, clock) = setup();
    let v = sc.take_shared<Vault>();
    assert!(v.state_at(T0) == 0);
    assert!(v.state_at(T0 + 30 * DAY - 1) == 0);
    assert!(v.state_at(T0 + 30 * DAY) == 1); // one miss: FLATLINE, never grace
    assert!(v.state_at(T0 + 60 * DAY) == 1); // two misses: still FLATLINE
    assert!(v.state_at(T0 + 90 * DAY - 1) == 1);
    assert!(v.state_at(T0 + 90 * DAY) == 2); // third miss: GRACE
    assert!(v.state_at(T0 + 104 * DAY - 1) == 2);
    assert!(v.state_at(T0 + 104 * DAY) == 3); // RELEASED
    assert!(v.state(&clock) == 0);
    assert!(!v.is_released(&clock));
    done(sc, clock, v);
}

// =====================================================================
// pulse
// =====================================================================

#[test]
fun the_owner_checks_in_and_resets_the_timer() {
    let (mut sc, mut clock) = setup();
    let mut v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 95 * DAY); // in grace
    assert!(v.state(&clock) == 2);
    vault::pulse(&mut v, &clock, sc.ctx());
    assert!(v.last_pulse_ms() == T0 + 95 * DAY);
    assert!(v.state(&clock) == 0);
    done(sc, clock, v);
}

#[test]
fun a_check_in_one_ms_before_release_still_counts() {
    let (mut sc, mut clock) = setup();
    let mut v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 104 * DAY - 1);
    vault::pulse(&mut v, &clock, sc.ctx());
    assert!(v.state(&clock) == 0);
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::ENotOwner)]
fun the_sponsor_cant_pulse() {
    let (mut sc, clock) = setup();
    sc.next_tx(SPONSOR);
    let mut v = sc.take_shared<Vault>();
    vault::pulse(&mut v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::ENotOwner)]
fun the_heir_cant_pulse() {
    let (mut sc, clock) = setup();
    accept(&mut sc, HEIR);
    let mut v = sc.take_shared<Vault>();
    vault::pulse(&mut v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EReleased)]
fun a_check_in_cant_undo_a_release() {
    let (mut sc, mut clock) = setup();
    let mut v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 104 * DAY); // exactly the release time: already released
    vault::pulse(&mut v, &clock, sc.ctx());
    done(sc, clock, v);
}

// =====================================================================
// accept_heir
// =====================================================================

#[test]
fun the_heir_accepts_with_the_code_on_their_card() {
    let (mut sc, clock) = setup();
    accept(&mut sc, OWNER);
    let v = sc.take_shared<Vault>();
    assert!(v.heir() == option::some(HEIR));
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EBadInvite)]
fun a_wrong_invitation_code_is_refused() {
    let (mut sc, clock) = setup();
    sc.next_tx(STRANGER);
    let mut v = sc.take_shared<Vault>();
    vault::accept_heir(&mut v, b"a guess", sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EAlreadyAccepted)]
fun the_invitation_can_be_accepted_only_once() {
    let (mut sc, clock) = setup();
    accept(&mut sc, STRANGER);
    let mut v = sc.take_shared<Vault>();
    vault::accept_heir(&mut v, code(), sc.ctx()); // the code is on the card, but the heir is already set
    done(sc, clock, v);
}

// =====================================================================
// set_interval (signature only)
// =====================================================================

#[test]
fun changing_the_interval_counts_as_a_check_in() {
    let (mut sc, mut clock) = setup();
    let mut v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 40 * DAY); // FLATLINE
    vault::set_interval(&mut v, 90 * DAY, &clock, sc.ctx());
    assert!(v.interval_ms() == 90 * DAY);
    assert!(v.last_pulse_ms() == T0 + 40 * DAY);
    assert!(v.state(&clock) == 0);
    assert!(v.release_at() == T0 + 40 * DAY + 270 * DAY + 14 * DAY);
    done(sc, clock, v);
}

#[test]
fun a_shorter_interval_is_fine_when_it_doesnt_bring_the_release_earlier() {
    let (mut sc, mut clock) = setup();
    let mut v = sc.take_shared<Vault>();
    // release at T0 + 104d. With 7 days from T0 + 70d: 70 + 21 + 14 = 105d, later. Allowed.
    clock.set_for_testing(T0 + 70 * DAY);
    vault::set_interval(&mut v, 7 * DAY, &clock, sc.ctx());
    assert!(v.release_at() == T0 + 105 * DAY);
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EWouldShorten)]
fun a_stolen_sign_in_cant_bring_the_release_earlier() {
    let (mut sc, mut clock) = setup_with(90 * DAY);
    let mut v = sc.take_shared<Vault>();
    // release at T0 + 284d. Switching to 7 days now would release at T0 + 1d + 35d.
    clock.set_for_testing(T0 + DAY);
    vault::set_interval(&mut v, 7 * DAY, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::ENotOwner)]
fun only_the_owner_changes_the_interval() {
    let (mut sc, clock) = setup();
    sc.next_tx(SPONSOR);
    let mut v = sc.take_shared<Vault>();
    vault::set_interval(&mut v, 90 * DAY, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EBadInterval)]
fun the_interval_must_be_7_30_or_90_days() {
    let (mut sc, clock) = setup();
    let mut v = sc.take_shared<Vault>();
    vault::set_interval(&mut v, 365 * DAY, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EReleased)]
fun the_interval_cant_change_after_release() {
    let (mut sc, mut clock) = setup();
    let mut v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 104 * DAY);
    vault::set_interval(&mut v, 90 * DAY, &clock, sc.ctx());
    done(sc, clock, v);
}

// =====================================================================
// reseal (signature AND proof)
// =====================================================================

fun do_reseal(sc: &mut Scenario, v: &mut Vault, clock: &Clock, p: vector<u8>, keep_heir: bool) {
    vault::reseal(v, p, manage_hash2(), b"sealed shard C v2", b"iv+ciphertext v2", invite_hash2(), keep_heir, clock, sc.ctx());
}

#[test]
fun reseal_makes_a_new_version_and_counts_as_a_check_in() {
    let (mut sc, mut clock) = setup();
    accept(&mut sc, OWNER);
    let mut v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 95 * DAY); // in grace
    do_reseal(&mut sc, &mut v, &clock, proof(), true);
    assert!(v.version() == 2);
    assert!(v.manage_hash() == manage_hash2());
    assert!(v.invite_hash() == invite_hash2());
    assert!(v.sealed_c() == b"sealed shard C v2");
    assert!(v.ciphertext() == b"iv+ciphertext v2");
    assert!(v.last_pulse_ms() == T0 + 95 * DAY);
    assert!(v.state(&clock) == 0);
    assert!(v.heir() == option::some(HEIR)); // same heir: their acceptance carries over
    done(sc, clock, v);
}

#[test]
fun reseal_for_a_new_heir_clears_the_old_acceptance() {
    let (mut sc, clock) = setup();
    accept(&mut sc, OWNER);
    let mut v = sc.take_shared<Vault>();
    do_reseal(&mut sc, &mut v, &clock, proof(), false);
    assert!(v.heir().is_none());
    ts::return_shared(v);
    // the old card's code is no longer accepted; the new one is
    sc.next_tx(HEIR);
    let mut v = sc.take_shared<Vault>();
    vault::accept_heir(&mut v, code2(), sc.ctx());
    assert!(v.heir() == option::some(HEIR));
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EBadInvite)]
fun the_old_invitation_is_dead_after_a_reseal() {
    let (mut sc, clock) = setup();
    let mut v = sc.take_shared<Vault>();
    do_reseal(&mut sc, &mut v, &clock, proof(), false);
    ts::return_shared(v);
    sc.next_tx(HEIR);
    let mut v = sc.take_shared<Vault>();
    vault::accept_heir(&mut v, code(), sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EBadProof)]
fun reseal_without_the_proof_fails() {
    let (mut sc, clock) = setup();
    let mut v = sc.take_shared<Vault>();
    do_reseal(&mut sc, &mut v, &clock, vector[], true);
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EBadProof)]
fun reseal_with_the_manage_hash_itself_fails() {
    // the stored hash is public on chain; it is not the proof
    let (mut sc, clock) = setup();
    let mut v = sc.take_shared<Vault>();
    do_reseal(&mut sc, &mut v, &clock, manage_hash(), true);
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EBadProof)]
fun the_old_proof_is_dead_after_a_reseal() {
    let (mut sc, clock) = setup();
    let mut v = sc.take_shared<Vault>();
    do_reseal(&mut sc, &mut v, &clock, proof(), true);
    do_reseal(&mut sc, &mut v, &clock, proof(), true); // proof() was revealed in the first reseal; it opens nothing now
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::ENotOwner)]
fun only_the_owner_reseals_even_with_the_proof() {
    let (mut sc, clock) = setup();
    sc.next_tx(STRANGER);
    let mut v = sc.take_shared<Vault>();
    do_reseal(&mut sc, &mut v, &clock, proof(), true);
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EReleased)]
fun reseal_is_refused_after_release() {
    let (mut sc, mut clock) = setup();
    let mut v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 104 * DAY);
    do_reseal(&mut sc, &mut v, &clock, proof(), true);
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EBadHash)]
fun reseal_refuses_a_short_new_manage_hash() {
    let (mut sc, clock) = setup();
    let mut v = sc.take_shared<Vault>();
    vault::reseal(&mut v, proof(), b"short", b"c", b"ct", invite_hash2(), true, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EBadHash)]
fun reseal_refuses_a_short_invite_hash() {
    let (mut sc, clock) = setup();
    let mut v = sc.take_shared<Vault>();
    vault::reseal(&mut v, proof(), manage_hash2(), b"c", b"ct", b"short", true, &clock, sc.ctx());
    done(sc, clock, v);
}

// =====================================================================
// destroy (signature AND proof)
// =====================================================================

#[test]
fun the_owner_destroys_the_vault_with_the_proof() {
    let (mut sc, clock) = setup();
    let v = sc.take_shared<Vault>();
    vault::destroy(v, proof(), sc.ctx());
    sc.next_tx(OWNER);
    assert!(!ts::has_most_recent_shared<Vault>());
    clock.destroy_for_testing();
    sc.end();
}

#[test]
fun destroy_is_still_possible_after_release() {
    let (mut sc, mut clock) = setup();
    clock.set_for_testing(T0 + 200 * DAY);
    let v = sc.take_shared<Vault>();
    assert!(v.is_released(&clock));
    vault::destroy(v, proof(), sc.ctx());
    clock.destroy_for_testing();
    sc.end();
}

#[test, expected_failure(abort_code = vault::EBadProof)]
fun destroy_without_the_proof_fails() {
    let (mut sc, clock) = setup();
    let v = sc.take_shared<Vault>();
    vault::destroy(v, b"not the proof", sc.ctx());
    clock.destroy_for_testing();
    sc.end();
}

#[test, expected_failure(abort_code = vault::EBadProof)]
fun destroy_with_an_old_proof_fails() {
    let (mut sc, clock) = setup();
    let mut v = sc.take_shared<Vault>();
    do_reseal(&mut sc, &mut v, &clock, proof(), true);
    vault::destroy(v, proof(), sc.ctx());
    clock.destroy_for_testing();
    sc.end();
}

#[test, expected_failure(abort_code = vault::ENotOwner)]
fun only_the_owner_destroys_even_with_the_proof() {
    let (mut sc, clock) = setup();
    sc.next_tx(SPONSOR);
    let v = sc.take_shared<Vault>();
    vault::destroy(v, proof(), sc.ctx());
    clock.destroy_for_testing();
    sc.end();
}

// =====================================================================
// seal_approve: clock past release AND sender is the heir AND id is the current version
// =====================================================================

#[test]
fun the_heir_passes_at_the_release_time() {
    let (mut sc, mut clock) = setup();
    accept(&mut sc, HEIR);
    let v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 104 * DAY); // inclusive
    vault::seal_approve_for_testing(v.seal_id(), &v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test]
fun the_seal_id_is_the_vault_id_then_the_version() {
    let (mut sc, clock) = setup();
    let v = sc.take_shared<Vault>();
    let mut expected = object::id(&v).to_bytes();
    expected.append(std::bcs::to_bytes(&1u64));
    assert!(v.seal_id() == expected);
    assert!(v.seal_id().length() == 32 + 8);
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::ETooSoon)]
fun the_heir_is_refused_one_ms_before_release() {
    let (mut sc, mut clock) = setup();
    accept(&mut sc, HEIR);
    let v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 104 * DAY - 1);
    vault::seal_approve_for_testing(v.seal_id(), &v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::ETooSoon)]
fun one_missed_check_in_never_releases() {
    let (mut sc, mut clock) = setup();
    accept(&mut sc, HEIR);
    let v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 30 * DAY);
    vault::seal_approve_for_testing(v.seal_id(), &v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::ENotHeir)]
fun a_non_heir_cant_pass_seal_approve() {
    let (mut sc, mut clock) = setup();
    accept(&mut sc, STRANGER);
    let v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 200 * DAY);
    vault::seal_approve_for_testing(v.seal_id(), &v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::ENotHeir)]
fun the_owner_cant_pass_seal_approve() {
    let (mut sc, mut clock) = setup();
    accept(&mut sc, OWNER);
    let v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 200 * DAY);
    vault::seal_approve_for_testing(v.seal_id(), &v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::ENotHeir)]
fun nobody_passes_if_the_heir_never_accepted() {
    // the normal route is shut; only break-glass (off-chain) remains
    let (mut sc, mut clock) = setup();
    sc.next_tx(HEIR);
    let v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 200 * DAY);
    vault::seal_approve_for_testing(v.seal_id(), &v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EWrongVersion)]
fun an_old_version_id_is_refused() {
    let (mut sc, mut clock) = setup();
    accept(&mut sc, OWNER);
    let mut v = sc.take_shared<Vault>();
    let old_id = v.seal_id();
    do_reseal(&mut sc, &mut v, &clock, proof(), true);
    ts::return_shared(v);
    sc.next_tx(HEIR);
    let v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 200 * DAY);
    vault::seal_approve_for_testing(old_id, &v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test]
fun the_current_version_id_passes_after_a_reseal() {
    let (mut sc, mut clock) = setup();
    accept(&mut sc, OWNER);
    let mut v = sc.take_shared<Vault>();
    do_reseal(&mut sc, &mut v, &clock, proof(), true);
    ts::return_shared(v);
    sc.next_tx(HEIR);
    let v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 200 * DAY);
    vault::seal_approve_for_testing(v.seal_id(), &v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EWrongVersion)]
fun another_vaults_id_is_refused() {
    let (mut sc, mut clock) = setup();
    accept(&mut sc, HEIR);
    let v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 200 * DAY);
    let mut other = object::id_from_address(@0x1234).to_bytes();
    other.append(std::bcs::to_bytes(&1u64));
    vault::seal_approve_for_testing(other, &v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::EWrongVersion)]
fun a_bare_vault_id_without_the_version_is_refused() {
    let (mut sc, mut clock) = setup();
    accept(&mut sc, HEIR);
    let v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 200 * DAY);
    vault::seal_approve_for_testing(object::id(&v).to_bytes(), &v, &clock, sc.ctx());
    done(sc, clock, v);
}

#[test, expected_failure(abort_code = vault::ETooSoon)]
fun a_check_in_during_grace_pushes_the_release_back() {
    let (mut sc, mut clock) = setup();
    accept(&mut sc, OWNER);
    let mut v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 100 * DAY);
    vault::pulse(&mut v, &clock, sc.ctx());
    ts::return_shared(v);
    sc.next_tx(HEIR);
    let v = sc.take_shared<Vault>();
    clock.set_for_testing(T0 + 104 * DAY); // the old release time is now meaningless
    vault::seal_approve_for_testing(v.seal_id(), &v, &clock, sc.ctx());
    done(sc, clock, v);
}
