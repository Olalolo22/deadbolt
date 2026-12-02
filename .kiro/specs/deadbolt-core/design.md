# DeadBolt Core Specification: Architecture & Design

## 1. System Architecture Diagram

```
+-------------------------------------------------------------+
|                      DEADBOLT PROTOCOL                      |
+-------------------------------------------------------------+
|                                                             |
|   +-------------------+              +------------------+   |
|   |   VAULT CREATOR   |              |  HEIR / CLAIMANT |   |
|   |      (Owner)      |              |                  |   |
|   +---------+---------+              +--------+---------+   |
|             | Client-side Encrypt             |             |
|             | 2-of-3 Shamir Split             |             |
|             v                                 v             |
|   +-----------------------------------------------------+   |
|   |                DEADBOLT STATE ENGINE                |   |
|   |                                                     |   |
|   |   State Machine:                                    |   |
|   |   [ACTIVE] -> [PING_MISSED] -> [GRACE] -> [RELEASE] |   |
|   |                                                     |   |
|   |   Components:                                       |   |
|   |   - Heartbeat Monitor (Timer Loop)                  |   |
|   |   - Encrypted Vault Storage (ciphertext only)       |   |
|   |   - Notification Dispatcher (Multi-channel Alerts)  |   |
|   |   - Threshold Release Module                        |   |
|   +-----------------------------------------------------+   |
|                                                             |
+-------------------------------------------------------------+
```

## 2. State Machine Transitions

UI display names: `ACTIVE` = ALIVE, `PING_MISSED` = FLATLINE, `GRACE_PERIOD` = GRACE, `DECEASED_RELEASED` = RELEASED. Boundaries use `>=`.

| Current State | Event Trigger | Next State | Actions Executed |
|---|---|---|---|
| `ACTIVE` | Signed owner check-in (including interval / heir / contents change) | `ACTIVE` | Extend `next_checkin_due = now + interval` |
| `ACTIVE` | `now >= next_checkin_due` | `PING_MISSED` | Count miss 1, send `r1` to owner's channel |
| `PING_MISSED` | `now >= next_checkin_due` and `missed_count < 3` | `PING_MISSED` | Count miss 2, send `r2` to owner's channel |
| `PING_MISSED` | Signed owner check-in | `ACTIVE` | Reset missed count to 0, extend due date |
| `PING_MISSED` | `missed_count >= 3` (miss 3) | `GRACE_PERIOD` | Start 14-day countdown, send "last warning" on every channel |
| `GRACE_PERIOD` | Each day | `GRACE_PERIOD` | Repeat the "last warning" on every channel |
| `GRACE_PERIOD` | Signed owner check-in | `ACTIVE` | Cancel alarms, reset state to active |
| `GRACE_PERIOD` | `now >= grace_period_end` | `DECEASED_RELEASED` | Release shard C to the accepted heir, send the plain release email |
| `DECEASED_RELEASED` | Check-in | `DECEASED_RELEASED` | Refused. Release is terminal |
| `DECEASED_RELEASED` | Destroy | (vault removed) | Allowed. It does not undo the release |
| any | Chain or clock cannot be read | unchanged | No transition, no message to the heir, writes refused. Catch up when readable |

Clock form of the same rules (what the UI computes): ALIVE while `now < last + interval`; FLATLINE while `now < last + 3 x interval`; GRACE while `now < last + 3 x interval + 14 days`; otherwise RELEASED.

## 3. Cryptographic Key Sharding (2-of-3 Shamir)
1. **Master Key ($K$):** 256-bit random AES key encrypting the secret payload.
2. **Shamir Split:** $K \rightarrow \{A, B, C\}$ where any 2 shards can reconstruct $K$.
   - **A:** the heir's printed card (dormant). Never sent to DeadBolt.
   - **B:** the owner's backup, sealed in the browser with a password (10+ characters, no reset). It carries shard B and a copy of the encrypted vault. Never sent to DeadBolt.
   - **C:** time-locked to the chain clock. Released only when the state is `DECEASED_RELEASED`, and only to the heir's accepted account.
3. **Custody:** before release, no single party holds 2 shards. DeadBolt's servers hold 0.
4. **Normal reconstruction:** after release, the heir supplies A, receives C, combines $K = \text{combine}(A, C)$ and decrypts in the browser.
5. **Break-glass:** $K = \text{combine}(A, B)$ using the heir's card and the sealed backup with its password. It needs nothing from the chain or DeadBolt, and it can open the vault before release. This is disclosed in the UI.

## 4. Owner management
- Check-in and interval change: owner signature only.
- Change heir or contents, destroy: owner signature plus proof of shard B (from the sealed backup and its password). A stolen sign-in can only delay a release.
- A change of heir or contents makes a new key and new shards, and retires the old card, backup and invitation.
- Every signed change counts as a check-in.

## 5. Messages
| When | To | Channel |
|---|---|---|
| Miss 1, miss 2 | Owner | Their chosen channel (Email, Telegram or SMS) |
| Miss 3, then daily in grace | Owner | Every registered channel |
| Release | Heir | Email, plain, no secrets |

Messages never contain secrets, shards or the invitation code.

## 6. Reconciliation note
This design follows the `deadbolt-ui` spec wherever the two differed. See `requirements.md`, section 4. The Python engine in `src/` has not been updated yet. Known gaps: it names shards 1/2/3, allows any grace length of 14 days or more, accepts check-ins only through single-use HMAC tokens, sends a warning on every miss, offers a webhook channel, counts one miss per `tick()` call, and has no break-glass, heir-acceptance, management or chain-unreachable handling.
