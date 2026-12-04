# Implementation Plan — DeadBolt UI

> Kiro spec. In the `deadbolt` repo this lives at `.kiro/specs/deadbolt-ui/tasks.md`.
> Order is demo-first: tasks 1–9 produce a complete, judgeable demo; tasks 10–12 make it live.

- [x] 1. Scaffold the frontend and design tokens
  - Create a Next.js App Router + TypeScript app with CSS Modules (no Tailwind)
  - Add `styles/tokens.css` with every token from the design-system steering file; load IM Fell English, Inter and JetBrains Mono via `next/font`
  - Build `layout.tsx` with TopBar, the Grain overlay, the Flash layer, the Toast region and the plates credit line
  - _Requirements: 8.1, 8.3_

- [x] 2. Port the crypto core with tests
  - [x] 2.1 Port `shamir.js` to `lib/crypto/shamir.ts` (GF(2^8), split/combine)
    - Unit test: 200 random 32-byte keys, every 2-of-3 pair round-trips; a single share ≠ key
    - _Requirements: 2.6_
  - [x] 2.2 Implement `lib/crypto/vault.ts`: key generation, AES-256-GCM encrypt/decrypt, `DB1-` shard encode/decode
    - Unit test: invalid shard text, wrong-vault shard → GCM failure
    - _Requirements: 2.6, 5.5, 5.7_

- [x] 3. Implement the lifecycle state machine
  - Pure `stateOf`, `dueAt`, `graceAt`, `releaseAt` and `missedCount` in `lib/lifecycle.ts`, plus the headline map (grace only after 3 missed check-ins in a row)
  - Boundary tests at ±1 ms for each transition; RELEASED is terminal
  - _Requirements: 4.1–4.6_

- [x] 4. Build the clock abstraction and demo mode
  - `ChainClock` interface and `SimulatedClock` (speed 0 / 1 / 5 days per second; jump to grace or release)
  - DemoPill in the top bar; vault store with `localStorage` persistence wrapped in try/catch
  - _Requirements: 6.1, 7.1–7.3, 7.5_

- [x] 5. Build shared visual components
  - `Ecg` (sweep canvas: ALIVE 68 bpm volt, GRACE 138 bpm erratic stitch, FLATLINE/RELEASED flat)
  - `Scene` (full-bleed inverted engraving + scrim) and `EtchedBand` (faint title backdrop), following the imagery rule in the steering file
  - `ShardChip`, `Stepper`, `Toast` and the `lightning()` flash, all respecting `prefers-reduced-motion`
  - _Requirements: 1.2, 1.6, 1.7, 8.4_

- [x] 6. Build the Anatomy landing page
  - Full-bleed hero (frontispiece), stat strip, Aldini quote scene, three organs with stitched seams, lifecycle, custody table, closing Raven scene into the footer
  - Check the 20-second test at 390px: headline + lede + CTA above the fold
  - _Requirements: 1.1–1.8_

- [x] 7. Build the Operating Table
  - [x] 7.1 Four-step form with the stepper, validation copy and the interval/channel radio cards
    - _Requirements: 2.1–2.5_
  - [x] 7.2 "Throw the switch": encrypt, split, animate, drop the plaintext and key, clear the input
    - _Requirements: 2.6–2.8_
  - [x] 7.3 Heir card (printable shard A) and the password-sealed owner backup (shard B, never unsealed); hand C to `ChainClock.lockShard`
    - Done: sealing, opening and break-glass combine in `lib/crypto/backup.ts` (DBB2, DBB1 still read); the printable heir card with the invite link, the "Seal my backup" form (10+ characters, typed twice) and the `lockShard` hand-off (`runtime.createVault`) are on `/table`. Shard B is kept in tab memory only and never saved unsealed.
  - [x] 7.4 Break-glass route on the claim page: heir card + sealed backup + password, no chain needed
    - Done: the "break-glass route" on `/claim` (`lib/store/claim.ts` `breakGlassOpen`, which never touches the chain), with the trade-off stated and a "Paste the backup sealed in this demo" helper (`runtime.lastSealedBackup`). E2E: works with the chain cut.
    - Unit test: seal/open round-trip; wrong password and wrong-vault backups reveal nothing (done: `backup.test.ts`)
    - _Requirements: 5a.1–5a.6_
    - Invariant test: mocked `fetch` never receives plaintext, the key, A or B (done: `lib/crypto/invariants.test.ts`, and the create path in `lib/store/create.test.ts`)
    - _Requirements: 2.9–2.11_

- [x] 8. Build Vitals
  - Monitor + HUD, PulseButton (urgent and disabled states), LifecycleTrack, ShardMap, LabNotebook, time-warp controls
  - Transition side effects: log, toast, and the flash on RELEASED
  - _Requirements: 3.1–3.9, 4.7, 7.2_

- [x] 9. Build the claim page and the end-to-end demo
  - Tombstone (crack when released), shard A input, released shard C box, Reanimate → reveal
  - Error copy for invalid, duplicate and wrong-vault shards
  - Heir invitation page `/invite` (code from the card), "Accept with Google", accepted/invited status on Vitals
  - Claim requires the heir's sign-in; `accept_heir` and the heir check in `seal_approve`; the never-accepted path points to break-glass
  - Playwright E2E at 390px and 1366px: full run in under 120 s of simulated time
  - Done: `/claim`, `/invite` (code in the link's `#t=` fragment, never sent to a server), `/pulse` (state-aware copy, own-wallet fallback); pure views in `lib/heirPages.ts`, actions in `lib/store/claim.ts` and `lib/store/invite.ts`. E2E in `web/e2e/` (`npm run e2e`, CI job `web-e2e`), including a chain cut during grace.
  - _Requirements: 5.1–5.7, 5b.1–5b.6, 7.4_

- [x] 9a. Build the Raven guide
  - Port `guideFor()` as a pure function returning `{ text, label, action }`, with unit tests per route/state pair
  - Hush/bird toggle; keyboard and screen-reader friendly; reduced motion
  - Playwright: the full guided tour from the landing page to the reveal using only the Raven's button
  - Done: `lib/guide/guide.ts` (pure, the prototype's copy; actions are data) with `guide.test.ts`; `lib/guide/bridge.ts` (pages publish their flags and register the actions they own); `components/Raven.tsx` in the layout. E2E: `e2e/raven.spec.ts` (the tour, hush/wake by keyboard, a cut chain).
  - _Requirements: 7b.1–7b.6_

- [ ] 10. Implement the on-chain clock (live mode)
  - [x] 10.1 Sui Move module: vault object with `last_pulse_ms`, `pulse()` and `seal_approve` gated on `clock::timestamp_ms() ≥ last_pulse + interval + grace` (`Clock` 0x6, milliseconds throughout)
    - Done: `move/sources/vault.move`, 47 tests at 100% coverage (`sui move test`). Release time is `last_pulse + 3 × interval + 14 days`, as in the design's `release_at` and the state machine. `seal_approve` also checks the heir and the current version. Publish with `move/scripts/publish-testnet.sh` (not yet published: the testnet address has no gas; the UpgradeCap is kept, not immutable). See `move/README.md` for where it differs from the design snippets.
  - [ ] 10.2 `OnChainClock` adapter: `lockShard` (Seal-encrypt C), `recordPulse`, `status` and `releasedShard`
  - Live mode reads state from the chain only; a read failure never shows RELEASED
  - _Requirements: 6.1, 6.3_

- [ ] 10.3 Chain connection states
  - [x] `reading` / `ok` / `unreachable` with a shared banner (`ChainBanner`); the "last seen" day is in `runtime.display()`, the badge itself arrives with Vitals (task 8)
  - [x] Derive state only from the last chain answer; refuse writes while not `ok` (`runtime.write`); back-off retries + "Try again"
  - [x] Demo "Cut the chain" switch (`ChainToggle`, in the top bar)
  - [x] Claim page: "can't tell yet, won't guess" plus the break-glass pointer
  - [x] Tests: a read failure during GRACE past the release time never renders RELEASED (`store/runtime.test.ts`)
  - _Requirements: 6c.1–6c.7_

- [ ] 10a. Signed check-ins
  - Google sign-in through Enoki (zkLogin) in the create flow; store the owner's address on the vault
  - [x] Move `pulse()` that asserts `sender == owner` (a sponsor can't pulse; refused after release): `move/sources/vault.move`
  - [ ] Enoki-sponsored transactions; own-wallet fallback
  - `/pulse` check-in page with state-aware copy; API keys only from environment variables
  - _Requirements: 6a.1–6a.7_

- [ ] 10b. Messages
  - [x] Templates for `r1`, `r2`, `grace`, `release` (owner copy in the Raven's voice; the heir notice gentle and plain): `lib/messages.ts`
  - [x] One message per event per check-in cycle; the grace alarm is one outbox entry that says it repeats daily on every channel; nothing is queued unless the chain reported the state
  - [x] Outbox on Vitals in demo mode
  - [ ] Live mode: the worker that watches the chain and really sends (needs 10)
  - _Requirements: 6b.1–6b.6_

- [ ] 10c. Manage vault
  - [x] "Manage vault" card on Vitals: interval, change heir or contents (reseal), destroy with inline confirm
  - [x] Reseal and destroy behind "Prove it's you" (sealed backup + password, checked against `manageHash`); interval and check-in need only the signature
  - [x] Retired card / backup / invitation fingerprints recorded on reseal (`lib/store/retired.ts`)
  - [x] After reseal, route to the keepsakes step (new card, new backup)
  - [x] Retired card / backup / invitation messages on Claim, break-glass and `/invite`
  - [x] Move `set_interval`, `reseal` (bumps `version`), `destroy`; `seal_approve` checks the current version. `reseal` and `destroy` need the `manage_hash` proof; `set_interval` can never bring the release earlier (security-invariants.md, section 5)
  - _Requirements: 5c.1–5c.9_

- [ ] 11. Implement pulse channels
  - Backend issues one-time pulse links per channel; tapping one relays `pulse()`; always offer a direct wallet pulse
  - Alarms on every channel when FLATLINE starts and daily during GRACE
  - _Requirements: 6.2_

- [ ] 12. Add honest trust labels and the final pass
  - Trust labels on Create, Vitals and Claim exactly as in the design's trust-model table
  - "What else you're trusting, and the worst it could do" on the landing page; demo labels on every simulated part
  - DBB2 backups (shard B + locked vault copy); "Prove it's you" on reseal and destroy; `manage_hash` in Move
  - `make_immutable` in the deploy script, after audit; the "nobody can change the rules" copy ships only after it
  - _Requirements: 5a.7, 5c.10, 7a.1–7a.6_
  - Accessibility pass exactly as in design-system.md "Accessibility": 44px tap areas, focus ring, skip link, heading order, hidden decorative canvases, live regions, reduced motion; screenshot every route for Devpost
  - Motion pass: awakening, sewing, developing and the crack, verified under reduced motion
  - _Requirements: 6.4, 8.2–8.6_
