import test from "node:test";
import assert from "node:assert/strict";
import {
  ARTIFACT_EXCHANGE_KEY,
  CHEST_COST,
  PITY_LIMIT,
  DAILY_MERIT_CAP,
  MATERIALS,
  ARTIFACT_RECIPES,
  readArtifactState,
  writeArtifactState,
  activeStandaloneArtifact,
  computeRunMerit,
  awardRunMerit,
  openArtifactChest,
  canForgeArtifact,
  forgeArtifact,
  equipArtifact,
} from "../ro-survivors-frontend-2026-12-02/standalone-artifact-exchange.js";
import {
  applyGuildAttributes,
  applyGuildBoots,
  guildTownEquip,
} from "../ro-survivors-frontend-2026-12-02/standalone-guild-artifacts.js";
import { checkProfile, isProfileKey } from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";

function makeCtx() {
  const data = new Map();
  let checkpoints = 0;
  let lastEquipped = undefined;
  return {
    storage: {
      getItem: k => data.get(k) ?? null,
      setItem: (k, v) => data.set(k, v),
    },
    keyFor: k => `slot.${k}`,
    notifyCloudCheckpoint: () => { checkpoints++; },
    onEquipChange: id => { lastEquipped = id; },
    getCheckpoints: () => checkpoints,
    getLastEquipped: () => lastEquipped,
  };
}

test("War Merit rules award Expeditions, Events, and Large Raids cleanly with 300 daily cap", () => {
  assert.equal(DAILY_MERIT_CAP, 300);
  assert.equal(computeRunMerit({ kind: "expedition", win: true, difficultyMult: 1.5 }).merit, 15);
  assert.equal(computeRunMerit({ kind: "event", win: true, difficultyMult: 2.0 }).merit, 10);
  assert.equal(computeRunMerit({ kind: "raid", win: true, difficultyMult: 2.0 }).merit, 30);
  assert.equal(computeRunMerit({ kind: "expedition", win: false, time: 180 }).merit, 3);
  assert.equal(computeRunMerit({ kind: "event", win: false, time: 200 }).merit, 1);
  assert.equal(computeRunMerit({ kind: "raid", win: false, time: 240 }).merit, 5);
  assert.equal(computeRunMerit({ kind: "raid", win: false, time: 120 }).merit, 0);

  const ctx = makeCtx();
  const r1 = awardRunMerit(ctx, { kind: "raid", win: true, difficultyMult: 2, day: "2026-12-27" });
  assert.equal(r1.awarded, 30);
  assert.equal(r1.dailyMerit, 30);
  assert.equal(r1.state.merit, 30);
  assert.equal(ctx.getCheckpoints(), 1);

  // Fill up to 290 and verify daily cap clamps at 300
  const st = readArtifactState(ctx.storage, ctx.keyFor);
  st.dailyMerit = 290;
  writeArtifactState(ctx.storage, ctx.keyFor, st);
  const r2 = awardRunMerit(ctx, { kind: "raid", win: true, difficultyMult: 2, day: "2026-12-27" });
  assert.equal(r2.awarded, 10);
  assert.equal(r2.capped, true);
  assert.equal(r2.dailyMerit, 300);

  // Further runs on same day award 0
  const r3 = awardRunMerit(ctx, { kind: "expedition", win: true, difficultyMult: 2, day: "2026-12-27" });
  assert.equal(r3.awarded, 0);
  assert.equal(r3.capped, true);

  // Next day resets daily cap
  const r4 = awardRunMerit(ctx, { kind: "expedition", win: true, difficultyMult: 2, day: "2026-12-28" });
  assert.equal(r4.awarded, 20);
  assert.equal(r4.dailyMerit, 20);
  assert.equal(r4.capped, false);
});

test("Artifact material chest uses only War Merit (25/250) and enforces v2.13.0 10-box magic_chain pity", () => {
  assert.equal(CHEST_COST, 25);
  assert.equal(PITY_LIMIT, 10);
  assert.equal(Math.round(MATERIALS.reduce((s, m) => s + m.rate, 0) * 100), 100);

  const ctx = makeCtx();
  assert.throws(() => openArtifactChest(ctx, 1), /戰功不足/);
  assert.throws(() => openArtifactChest(ctx, 5), /1 箱或 10 箱/);

  awardRunMerit(ctx, { kind: "raid", win: true, difficultyMult: 20, day: "2026-12-27" }); // +300 merit (daily cap)
  // Force non-magic_chain rolls (0.0 -> sacred_rock) for 10-pull; 10th box MUST guarantee magic_chain!
  const res = openArtifactChest(ctx, 10, () => 0.0);
  assert.equal(res.spent, 250);
  assert.equal(res.state.merit, 50);
  assert.equal(res.state.totalMerit, 300);
  assert.equal(res.drops.length, 10);
  assert.equal(res.drops.filter(d => d === "sacred_rock").length, 9);
  assert.equal(res.drops[9], "magic_chain");
  assert.equal(res.state.misses, 0);
  assert.equal(res.state.stock.magic_chain, 1);
  assert.equal(res.state.opened, 10);

  // Early magic_chain resets pity immediately
  const r2 = openArtifactChest(ctx, 1, () => 0.95); // falls in magic_chain [0.93, 0.98)
  assert.equal(r2.drops[0], "magic_chain");
  assert.equal(r2.state.misses, 0);
  assert.equal(r2.state.merit, 25);
});

test("Forging and equipping all 5 v2.13.0 Guild Artifacts enforces recipes and applies combat/town stats", () => {
  const ctx = makeCtx();
  assert.deepEqual(ARTIFACT_RECIPES[1530], { sacred_rock: 20, hugin_soul: 7, munin_soul: 7, magic_chain: 5 });
  assert.deepEqual(ARTIFACT_RECIPES[5022], { sacred_rock: 20, hugin_soul: 7, munin_soul: 7, magic_chain: 5, sun_symbol: 1 });

  assert.throws(() => forgeArtifact(ctx, 1530), /材料不足/);

  const st = readArtifactState(ctx.storage, ctx.keyFor);
  st.stock = { sacred_rock: 40, hugin_soul: 14, munin_soul: 14, magic_chain: 10, sun_symbol: 0 };
  writeArtifactState(ctx.storage, ctx.keyFor, st);

  assert.equal(canForgeArtifact(readArtifactState(ctx.storage, ctx.keyFor), 1530), true);
  assert.equal(canForgeArtifact(readArtifactState(ctx.storage, ctx.keyFor), 5022), false);

  const afterHammer = forgeArtifact(ctx, 1530);
  assert.equal(afterHammer.forged[1530], 1);
  assert.equal(afterHammer.equipped, 1530);
  assert.equal(activeStandaloneArtifact(ctx.storage, ctx.keyFor), 1530);
  assert.equal(ctx.getLastEquipped(), 1530);

  // Add sun_symbol and forge Solar God Helm (#5022)
  afterHammer.stock.sun_symbol = 1;
  writeArtifactState(ctx.storage, ctx.keyFor, afterHammer);
  forgeArtifact(ctx, 5022);
  equipArtifact(ctx, 5022);
  assert.equal(activeStandaloneArtifact(ctx.storage, ctx.keyFor), 5022);

  // Verify official v2.13.0 combat & town hooks
  const stats = { str: 10, agi: 10, vit: 10, int: 10, dex: 10, luk: 10, damageMult: 1, damageReduction: 0, maxHp: 1000, speedMult: 1 };
  applyGuildAttributes(stats, 1530);
  assert.ok(Math.abs(stats.damageMult - 1.1) < 1e-9);
  applyGuildBoots(stats, 2410);
  assert.ok(Math.abs(stats.maxHp - 1120) < 1e-9);
  assert.ok(Math.abs(stats.speedMult - 1.12) < 1e-9);
  assert.deepEqual(guildTownEquip({ headTop: 5038, headMid: 5090 }, 5022), { headTop: 5022, headMid: undefined });

  equipArtifact(ctx, null);
  assert.equal(activeStandaloneArtifact(ctx.storage, ctx.keyFor), undefined);
});

test("cloud-profile backs up and validates ro-survivors.artifact-exchange.v1", () => {
  assert.equal(isProfileKey(ARTIFACT_EXCHANGE_KEY), true);
  const save = {
    data: { "ro-survivors.characters.v1": [] },
    customV1: [["artifactExchange", "", {
      merit: 75, totalMerit: 325, dailyDay: "2026-12-27", dailyMerit: 120, opened: 10, misses: 3,
      stock: { sacred_rock: 5, hugin_soul: 2, munin_soul: 2, magic_chain: 1, sun_symbol: 0 },
      forged: { 1530: 1 }, equipped: 1530, history: [],
    }]],
  };
  const checked = checkProfile(save);
  assert.equal(checked.length, 1);
  assert.equal(checked[0][1], ARTIFACT_EXCHANGE_KEY);
});
