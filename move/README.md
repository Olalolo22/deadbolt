# DeadBolt on Sui (the Hand)

The on-chain clock and release policy from `.kiro/specs/deadbolt-ui/design.md`: one shared `Vault` object per vault,
in `sources/vault.move` (Sui Move 2024). Every time is milliseconds from `Clock` (`0x6`), and every deadline is
inclusive (`now >= deadline`).

| Function | Who | What the chain checks |
| --- | --- | --- |
| `create` | the owner | interval is 7, 30 or 90 days; `manage_hash` and `invite_hash` are 32 bytes. Counts as the first check-in. |
| `pulse` | owner only | `sender == owner` (a sponsor pays gas but is not the sender); not yet released |
| `set_interval` | owner only | as `pulse`, plus 7/30/90 days, and the new release time is not earlier than the current one. Counts as a check-in. |
| `accept_heir` | the heir | `sha256(code) == invite_hash`; nobody has accepted yet |
| `reseal` | owner + proof | `sha256(proof) == manage_hash`; not released; bumps `version`; new `manage_hash`, shard C, ciphertext and invite; `keep_heir = false` clears the heir. Counts as a check-in. |
| `destroy` | owner + proof | `sha256(proof) == manage_hash`. Allowed after release too. |
| `seal_approve` | Seal key servers | `id == seal_id(vault)` (vault id ++ BCS `u64` version), `now >= release_at`, `sender` is the accepted heir |

- `release_at = last_pulse + 3 × interval + 14 days` (3 missed check-ins, then the fixed grace period).
- `proof = sha256(shard B)`; the vault keeps only `manage_hash = sha256(proof)`, so a stolen sign-in can check in or
  change the interval (delay) but can't reseal or destroy.
- `state_at(v, now)` returns 0 ALIVE, 1 FLATLINE, 2 GRACE, 3 RELEASED, with the same boundaries as
  `web/src/lib/lifecycle.ts`.

## Where this differs from the snippets in design.md

- **`pulse` refuses after release.** The snippet has no such check, but security-invariants.md section 3 says no
  check-in can undo `DECEASED_RELEASED`.
- **`set_interval` can't bring the release earlier** (`EWouldShorten`), and only takes 7, 30 or 90 days. Without this,
  a stolen sign-in could switch 90 → 7 days right after a check-in and move the release from about 284 to 35 days away,
  which breaks section 5 ("a stolen owner sign-in may only delay a release"). The cost: right after a check-in, an
  owner can't shorten the interval until the shorter schedule's release time is no earlier than the current one.
  The web app (requirement 5c.3, "applies from that moment") has not been changed yet.
- **`create` and `reseal` also take the encrypted vault** (`ciphertext`: IV + AES-256-GCM ciphertext). The design
  keeps it on the vault object, and a reseal makes a new key, so the ciphertext has to change with it.
- **Replay:** every check-in is a transaction signed by the owner. Sui's transaction digests and object versions make
  each one single-use, so no separate nonce is stored.

## Test

```bash
cd move
sui move test             # 47 tests, one or more for every assert
sui move test --coverage && sui move coverage summary   # 100%
```

## Publish to testnet

```bash
move/scripts/publish-testnet.sh
```

The script refuses to run unless the active `sui client` environment is testnet, checks the active address has gas
(and prints the address, balance and faucet link if not), runs the tests, publishes, prints `PACKAGE_ID=…`, and
writes `move/deployments/testnet.json`.

**The UpgradeCap is kept** by the publishing address for now, so the package is still upgradable and bug fixes are
possible during the hackathon. The package is **not** made immutable, so the UI must not yet claim "Nobody can
change the rules, not even us" (design-system.md, "Claims we make"; requirement 7a.6). Making it immutable
(`sui::package::make_immutable`, which destroys the UpgradeCap) is a separate, deliberate step after audit.
