# DeadBolt Core Specification: Requirements

## 1. Problem Statement
Self-custody crypto assets (Solana, EVM, Bitcoin) and private digital credentials (passwords, encrypted notes) have no legal succession mechanism. If a holder dies unexpectedly without sharing seed phrases, 100% of the funds are permanently burned. Conversely, writing seed phrases into traditional legal wills exposes private keys to public probate court records and untrusted executors.

## 2. Product Objectives
DeadBolt bridges traditional fiduciary trust law with autonomous cryptographic release:
- Enable asset owners to deposit encrypted payloads (private keys, recovery seeds, testament letters).
- Maintain an autonomous heartbeat check-in schedule (every 7, 30 or 90 days).
- If 3 check-ins in a row are missed and the fixed 14-day grace period then runs out, release the last key piece to the designated heir.
- Guarantee zero custody: DeadBolt's servers hold no key piece and never see the cleartext secret or the key.

## 3. Functional Requirements

> Reconciled with the `deadbolt-ui` spec. See the note at the end of this file.

### FR-1: Vault Initialization & Secret Encryption
- **FR-1.1:** Owner creates a DeadBolt Vault specifying:
  - Check-in interval: 7, 30 or 90 days
  - Grace period: fixed at 14 days (not configurable)
  - Designated heir (email) and the channel for reminders (Email, Telegram or SMS)
  - Secret payload (seed phrase, private key, or markdown letter)
- **FR-1.2:** The secret payload is encrypted client-side using AES-256-GCM. The decryption key is split into a 2-of-3 Shamir threshold:
  - **Shard A:** the heir's card (dormant). Printed by the owner and given to the heir.
  - **Shard B:** the owner's backup, sealed in the browser with an owner-chosen password. It never leaves the browser unsealed.
  - **Shard C:** time-locked to the chain clock. Released only after the grace period expires, and only to the heir's accepted account.
- **FR-1.3:** DeadBolt's servers hold 0 shards. Before release, no single party holds 2 shards.
- **FR-1.4:** The sealed backup carries shard B and a copy of the encrypted vault.

### FR-2: Heartbeat Monitoring & Ping Dispatch
- **FR-2.1:** System tracks `last_checkin_timestamp` and `next_checkin_due`.
- **FR-2.2:** Every check-in is signed by the owner. A reminder message carries a one-tap link to the check-in page. Reminders are sent after a miss (FR-3.4), not before the due date.
- **FR-2.3:** A valid check-in in any state except `DECEASED_RELEASED` resets the timer and returns the state to `ACTIVE`.
- **FR-2.4:** Each of these counts as a signed check-in: changing the interval, changing the heir or the contents, and the "I'm alive" tap. Changing the interval applies from that moment.

### FR-3: Missed Check-ins, Grace Period & Alarm Escalation
- **FR-3.1:** If `next_checkin_due` is reached (`now >= next_checkin_due`) without a check-in, a miss is counted and the state becomes `PING_MISSED`.
- **FR-3.2:** After 3 misses in a row, the state becomes `GRACE_PERIOD`. A single miss never starts grace or a release.
- **FR-3.3:** The grace period lasts 14 days. In terms of the clock: grace starts at `last_checkin + 3 x interval` and ends at that moment plus 14 days.
- **FR-3.4:** Messages to the owner:
  - Miss 1 and miss 2 (`r1`, `r2`): a light reminder on the owner's chosen channel, with a one-tap "I'm alive" link.
  - Miss 3 (grace starts): a firm "last warning" on every registered channel, repeated daily until a check-in or release.
- **FR-3.5:** Channels are Email, Telegram and SMS. There is no webhook channel.
- **FR-3.6:** Messages never contain secrets, shards or the invitation code.

### FR-4: Settlement & Heir Inheritance Release
- **FR-4.1:** When `now >= grace_period_end`, the state becomes `DECEASED_RELEASED`. This cannot be reversed: no check-in can undo it.
- **FR-4.2:** Shard C is released, and only to the account the heir accepted the invitation with.
- **FR-4.3:** The heir is told by one plain email ("Something was left for you"). It has no jokes and no secrets.
- **FR-4.4:** The heir combines shard A + shard C client-side, decrypts the payload, and claims the assets.
- **FR-4.5:** After release the owner may still destroy the vault. Destroying never undoes the release.

### FR-5: Break-glass (early opening)
- **FR-5.1:** The heir may combine shard A with the owner's sealed backup (shard B) and its password, without the chain or DeadBolt, and open the vault before release.
- **FR-5.2:** This is allowed on purpose and must be disclosed wherever the custody claim is shown: whoever holds the sealed backup and its password, together with the heir's card, can open the vault early.

### FR-6: Owner management and stolen sign-ins
- **FR-6.1:** Checking in and changing the interval need only the owner's signature.
- **FR-6.2:** Changing the heir or the contents, and destroying the vault, also need proof of the sealed backup (backup and password). A stolen sign-in can therefore only delay a release.
- **FR-6.3:** After a change of heir or contents, the key is new. The old card, old backup and old invitation are retired.

### FR-7: When the chain can't be read
- **FR-7.1:** A failure to read the chain or the clock must never be treated as a miss, a release, or a reason to notify the heir.
- **FR-7.2:** While the chain is unreachable, the system shows the last answer it had, refuses writes, and makes no state transition.
- **FR-7.3:** When the chain is back, the system catches up on the time it missed before any new state is shown.

---

## 4. Reconciliation note

The first core draft and the `deadbolt-ui` spec disagreed on several rules. The UI spec was chosen as the source of truth because it describes the product that will be built and demoed, and it states its trust claims together with their limits. Changes made here: shards were renamed and re-homed (the old design had a server-held shard 1), grace length was fixed at 14 days, the 7-day-before reminder was dropped, webhook was removed, break-glass was added, owner management and chain-unreachable rules were added. Boundaries keep `>=`, matching `src/vault.py`.
