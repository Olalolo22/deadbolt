# DeadBolt Security Invariants & System Steering Rules

These rules are permanent security invariants for DeadBolt. Any code generated, refactored, or audited by the agent must strictly satisfy these constraints.

---

## 1. Zero Custody Invariant (No Cleartext Secret Retention)
- Neither the server, the database, nor the heartbeat monitor may ever possess the full unencrypted secret (seed phrase, private key, or testament letter) at rest.
- Secrets must be encrypted client-side via AES-256-GCM before storage, and the key split into threshold secret shards (Shamir's Secret Sharing 2-of-3).
- Shard custody: **A** = the heir's card, **B** = the owner's backup sealed with a password (it never leaves the browser unsealed), **C** = time-locked to the chain clock. Before release, no single party holds 2 shards. DeadBolt's servers hold 0.
- Master decryption keys can only be reconstructed after a verified state transition to `DECEASED_RELEASED` (A + C), with one disclosed exception: break-glass (A + sealed backup B + its password), see section 6.

---

## 2. Heartbeat State Machine Invariants
The heartbeat state machine must follow this strict monotonic sequence:
`ACTIVE` -> `PING_MISSED` -> `GRACE_PERIOD` -> `DECEASED_RELEASED`

1. **No Instant Release:** A single missed heartbeat must NEVER trigger a release.
2. **Mandatory Grace Period:** The grace window is fixed at 14 days. It begins only after 3 consecutive missed check-ins.
3. **Escalation Signals:** During `GRACE_PERIOD`, high-priority alerts must be dispatched across all registered channels (Email, Telegram, SMS).
4. **Revocability:** At any moment prior to `DECEASED_RELEASED`, a single signed owner check-in immediately resets the state machine back to `ACTIVE` and extends the heartbeat expiration timer. Changing the interval, the heir or the contents, each signed by the owner, also counts as a check-in.
5. **Messages:** On miss 1 and miss 2 the owner gets a light reminder on their chosen channel. On miss 3 the owner gets a last warning on every channel, repeated daily during grace. On release the heir gets one plain email. Messages never contain secrets, shards or the invitation code.
6. **Boundaries:** Deadlines are inclusive: a miss, grace and release each occur when `now >=` the deadline.

---

## 3. Cryptographic Invariants
- **Non-Repudiation:** Heartbeat check-in tokens must be signed or hashed with single-use nonces to prevent replay attacks.
- **Heir Verification:** The release of encrypted shards or funds is strictly gated to the pre-registered heir public key or verified claimant token.
- **Fail-Safe Immutability:** Once state transitions to `DECEASED_RELEASED`, the transition is permanent and non-reversible to prevent post-mortem inheritance tampering. No check-in can undo it. The owner may still destroy the vault after release, which removes it but never reverses the release.

---

## 4. Chain Read Failure Invariant
- A failure to read the chain must never be shown as a release, and must never trigger the heir's notice.
- This rule applies to every component that reads the chain or its clock: the UI, the heartbeat monitor and the message dispatcher. An unreadable chain causes no missed-check-in count, no state transition and no message to the heir.
- While the chain is unreachable, the UI shows only the last answer the chain gave, labelled as such, and refuses every write.
- When the chain is reachable again, the system catches up on the missed time before it shows any new state.

---

## 5. Stolen Sign-in Invariant
- A stolen owner sign-in may only delay a release.
- Changing the heir, changing the contents, and destroying a vault also require proof of the owner's sealed backup (the backup and its password), in addition to the owner's signature. Changing the heir or contents makes a new key and retires the old card, backup and invitation.
- Checking in and changing the interval require only the owner's signature.

---

## 6. Sealed Backup and Break-Glass Invariant
- The sealed backup carries shard B and a copy of the encrypted vault.
- The break-glass route must need nothing from the chain or from DeadBolt.
- Shard B must never leave the browser unsealed.
- Break-glass (heir's card A + sealed backup B + its password) may open the vault before release. This is allowed on purpose and must be disclosed wherever custody is claimed: whoever holds the backup and its password, together with the heir, could open the vault early.

---

## 7. Honest Claims Invariant
- Every trust claim shown in the UI must match a row of the "Claims we make" table in `design-system.md`, and must show that row's limit.
- A claim with no matching row must not be shown.
- Simulated parts (sign-in, chain clock, key servers, messages) must be labelled as simulated.

---

## 8. Reconciliation Note
The first version of these invariants and `deadbolt-core` disagreed with the `deadbolt-ui` spec. The UI spec won on shard custody, break-glass, fixed 14-day grace, messages, channels (no webhook), what counts as a check-in, destroy after release, and the chain-unreachable rule. Reason: it describes the product being built and states each trust claim together with its limit. Deadlines keep `>=` to match `src/vault.py`, and the `STATE_DECEASED_RELEASED` typo is now `DECEASED_RELEASED`. The Python engine has not been updated yet. See the alignment tasks in `specs/deadbolt-core/tasks.md`.
