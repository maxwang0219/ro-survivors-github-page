
# Phase 3–5 review (V2.17.1)

Baseline: published 1b43dfdf. These are static native-engine calculations and isolated browser/profile tests; no new actual combat runs, no live player-save edits. Do not interpret panel or per-hit proxies as measured DPS.

## Equipment
85 references, 143 native T4 drops, 52,426 attempts (52,311 legal), 3,683 ordered hand pairs, 16,993 ordinary-affix comparisons. 11 multi-item balanced candidates warrant prior-matched evidence review, 45 require context tradeoffs, 29 retain. No unconditional replacement from those provisional combinations. Sniper boss retains #1722: it adds 2 projectiles, so the +4.35% per-projectile proxy for #1734 cannot prove a net improvement. Keep user-specified weapon families, legal stars, all +20% skill affixes, unique/reserved equipment and protection; do not infer identical actual hit counts, triggers, summon damage, or coverage from the panel. All 56 candidate profiles remain provisional, not fixed changes.

## Skills
85 native references legal; 14 advanced-focus rows have no direct advanced equipment skill affix. Native +10 refine multiplies a +20% roll by 1.7 (+34% to skill modifier, not overall DPS). Upstream a9184eb source validates Call Homunculus skill-affix pool and damage linkage; Acid Bomb advanced skill lacks a direct roll. Retain six user-fixed advanced selections or backups and the other seven unproven comparisons; one preference change makes the previously available, historically better Abyss Professor Heaven's Drive profile default, retaining old Soul Burn as the explicit alternative. No claim of measured current-kit DPS; historical comparison 4/5 vs 3/5 successes, +12% median output using earlier respective kits. At existing +20% affixes, other than shoes #2418 -> #2419, IDs are unchanged. Reuse owned gear; exact regular-roll list is optional. Old records/defaults with matching focus/deity/skills must not rewrite the user's kit. 85 total entries (70 defaults/15 alternatives) preserved. Ninja shorter compatible skill sets remain (one native support).

## Range-gem safety
The previously released exact-build range trial selected evidence without proving the upcoming battle context. Actual resolved squad builds, plan and strategy/environment can differ even when saved selections match. The narrow patch requires an exact upcoming context; current pre-launch callers cannot guarantee this prior to World creation, so new automatic Abbey area-to-crit swaps pause until a shared deterministic, verified preflight is implemented. Other local gem/card AI is unchanged. Existing manual or unmarked deviations and locks remain untouched; a marked automatic trial can restore an owned, legal original gem when context or performance proof fails. New provenance is bounded within the existing local-only 96 KiB storage; no cloud or portable schema growth. Never silently reapply or displace protected items.

## Verification
85/85 browser website render, native preview/apply and same-mode resume pass; targeted old Professor plan and A/B context fixtures use isolated synthetic saves. Regression tests run with production-like saved inputs and no user data writes.
