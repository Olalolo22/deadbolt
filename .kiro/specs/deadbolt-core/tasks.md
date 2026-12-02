# DeadBolt Core Specification: Implementation Tasks

This task list is consumed by Kiro's Spec-driven development engine.

---

- [x] **Task 1: Core Cryptographic Sharding Engine**
  - Implement AES-256-GCM symmetric encryption/decryption utilities.
  - Implement 2-of-3 Shamir's Secret Sharing (SSS) key splitter and reconstructor.
  - Write unit tests verifying: $K = \text{combine}(S_1, S_2) = \text{combine}(S_1, S_3) = \text{combine}(S_2, S_3)$.
  - Verify that a single shard reveals zero information about $K$.

- [x] **Task 2: Heartbeat State Machine Engine**
  - Implement the `HeartbeatVault` data model with timestamps, intervals, and state enums.
  - Implement state transition methods: `record_checkin()`, `tick()`, `trigger_grace()`, `finalize_release()`.
  - Enforce monotonic state rules and immutability once `DECEASED_RELEASED`.

- [x] **Task 3: Invariant Fuzzing & Property Tests**
  - Write property-based tests verifying the **Zero Early Release** invariant: no combination of ticks or missed pings prior to `grace_period_end` can expose Shard 1.
  - Verify that an owner check-in during `GRACE_PERIOD` immediately reverts state to `ACTIVE`.

- [x] **Task 4: CLI & Interactive Demonstration Surface**
  - Build a high-impact terminal CLI / simulation script:
    - `deadbolt init`: Creates a new vault, encrypts payload, and outputs Shard 2 to heir.
    - `deadbolt checkin`: Authenticated owner check-in simulating health status.
    - `deadbolt fast-forward --days 45`: Fast-forwards simulation clock to demonstrate missed pings and grace period.
    - `deadbolt claim`: Heir submits Shard 2 and receives decrypted testament/funds.

- [x] **Task 5: Kiro Agent Hooks & CI Integration**
  - Configure `.kiro/hooks/` to run cryptographic property tests whenever state transition code is edited.

---

## Alignment tasks (added after reconciliation with the UI spec)

The docs now follow the `deadbolt-ui` spec. The Python code and its tests still follow the earlier draft, so the tasks above stay checked as "done against the old draft". Nothing below is started.

- [ ] **Task 6: Rename shards to A / B / C** and remove the server-held shard from `src/` and the CLI. Keep the 2-of-3 tests passing.
- [ ] **Task 7: Fix grace at 14 days** (remove the configurable duration) and limit intervals to 7, 30 or 90 days.
- [ ] **Task 8: Messages.** `r1` and `r2` on misses 1 and 2, a last warning on every channel on miss 3 and daily, a plain release notice to the heir. Remove the webhook channel and the "before due date" reminder.
- [ ] **Task 9: Catch-up.** Make one `tick()` apply every missed interval so the engine matches the clock formula.
- [ ] **Task 10: Management and break-glass.** Interval/heir/contents changes count as check-ins, destroy stays allowed after release, and A + B opens the vault without the chain.
- [ ] **Task 11: Chain-unreachable.** A read failure causes no transition and no heir notice.

