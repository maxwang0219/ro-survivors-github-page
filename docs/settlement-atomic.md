# Local battle settlement transaction

This patch hardens local game persistence only. It does not change upstream item/skill rules, portable cloud profile keys, NPC equipment recommendations or native online service reward acknowledgment.

## Protocol

- Prepare a single isolated character draft and current canonical account inventory, preserving other characters and shared-account updates. Reject stale character progression/equipment or a replaced run checkpoint; permit only the two intentional recent expedition/festival picker fields to differ and adopt their current values.
- Use the existing strict ProgressStorage IndexedDB replacement to commit account, roster, achievement, pet and (when owned by this run) checkpoint deletion together. Local MVP never consumes an unrelated ordinary checkpoint, even while the boss run is armed but unclaimed. Each game's settlement promise blocks repeated completion and Leiji's next-round scheduling until success.
- Store the exact existing artifact-merit and device-only local-learning changes in a bounded hidden IndexedDB outbox, in the same native transaction. Apply only whitelisted localStorage keys, only if their current string equals the original or already-applied value. Retry/reload never applies a completed effect twice. The hidden key is absent from progress keys, exports, cloud payloads and schema. Its unresolved state blocks competing replacement and durable cloud acknowledgment.
- Settlement failure before native commit leaves account, character and old checkpoint unchanged. After native commit but before local effect replay, the durable native reward remains exact and the outbox retries. No result, Leiji next round or cloud notification is emitted by the settlement until durability succeeds.
- Local ordinary/manual termination, Leiji, local MVP, arena one-time prize, promotion/story skip and suspended-run abandonment all use the new protocol. Real online server transport and rank-claim service preserve their original path.
- Browser fallback without IndexedDB deliberately does not claim success for a local settlement; it shows a retry warning instead of risking partial writes. External localStorage edits that conflict with a pending outbox are not overwritten: resolution must occur before further replacement. Older clients do not understand this new hidden local outbox, so upgrade active tabs before resuming a failed settlement. Local-only learning still obeys its existing 96 KB retention and does not sync.

## Validation (synthetic isolated Chromium only)

- settlement-draft-parity-browser.mjs: exact original Rw result/character parity for victory/retreat/skip; draft does not modify the source character or storage.
- settlement-atomic-core-browser.mjs: faults at each account/roster/checkpoint/achievement/pet IndexedDB write; preserved old state and retry once; stale character and shared account guards.
- settlement-flow-browser.mjs: real Pc injected failures and retry, exact prepared gear UID, +1230 Kafra sale, +42 EXP, +1 card and +1 run; outbox LocalStorage quota failure followed by retry/reload before retry (exact +20 merit); V1 discard on cold reload; real Leiji session receives one report and queues next round only after successful durable settlement.
- local-mvp-checkpoint-browser.mjs: no checkpoint for MVP, normal stage resume, retreat and victory reward once, time-budgeted solo Phreeoni EXP and one prize, unrelated suspended checkpoint unchanged.
- google-cloud-durable-browser.mjs: mock quota failure blocks upload; retry exactly one upload of 10,025 gear (~1.83 MB), remote newer revision not applied/overwritten.
- settlement-effects.test.mjs: staged local changes, partial replay idempotence, external change rejection.
- Existing storage and class/loot/learning tests retained, source-bound assertions updated to new settlement boundary.

No live account, production cloud or user save was read or modified during testing.
