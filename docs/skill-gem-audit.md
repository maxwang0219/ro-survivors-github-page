# Focus-bound equipment jewels

Pinned upstream: Unknown-ai-game/ro-survivors-github-page main, 84a447c7b8cde2d9e457a1837c290bf0dc3091d0.

The unmodified upstream game recipe factory and native skill/talent registry were evaluated for all 17 advanced jobs. There are 205 named skill recipes in the upstream lookup and 215 in the custom lookup. Every common recipe agrees. Ten extended first-job recipes exist only in the custom version: tornado_kick, heel_drop, shuriken, kunai, huuma, lightning_strike, triple_action, spread_attack, desperado and tracking.

The manual jeweler keeps the custom catalog intact. Managed NPC/LeiJi recommendations use the same catalog with the custom extension disabled. Main/offhand damage rubies and accessory utility gems follow the *actual selected focus* (including AI choices, manual choices and learned selection), independently of the legally available gear affix. Utility is chosen from the native recipe: cooldown first; on wave builds area is preferred for the second accessory when supported, with existing risk/coverage logic retained. If the actual skill has no native recipe/route, use green gems for its actual damage family. Body/head jewels retain native crit and damage-reduction caps and dynamic stock evaluation.

The website shows its guide baseline and, where different, the actual default AI selection; historical combat matrices are not evidence of new DPS. The fixture in scripts/upstream-gem-recipes.json comes from the pinned upstream registry, and the generator validates static skill jewel slots against it.

Final runtime reconciliation uses the same focus after skills/gear have settled. Incompatible occupied gems are returned to the private draft stash before their replacements are acquired. If a necessary replacement is unavailable, discard the draft and preserve the character and previous LeiJi plan. No existing jewels are deleted or newly fabricated from unsupported recipes. The local-learning ruleset is versioned so prior samples cannot pin a configuration whose gem policy has changed.

Verification: node --test tests/skill-gem-focus.test.mjs; node tests/gem-focus-audit-browser.mjs. The browser harness uses real engine registries, isolated characters, and the actual NPC and LeiJi adjustment functions, rather than live user saves.
