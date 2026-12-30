import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(
  new URL("../ro-survivors-frontend-2026-12-02/builds.html", import.meta.url),
  "utf8",
);
const lines = html.split(/\r?\n/);
const jobsLine = lines.find(l => l.startsWith("const JOBS = "));
const raidLine = lines.find(l => l.startsWith("const RAID_BUILDS = "));
const socketLine = lines.find(l => l.startsWith("const SOCKET_TESTS = "));

const helperStart = html.indexOf("function parseCfgCardTokens(");
const helperEnd = html.indexOf("function socketSummary(");
const helpersCode = html.slice(helperStart, helperEnd);

const ctx = {};
vm.runInNewContext(
  `
  ${jobsLine}
  ${raidLine}
  ${socketLine}
  ${helpersCode}
  this.JOBS = JOBS;
  this.RAID_BUILDS = RAID_BUILDS;
  this.SOCKET_TESTS = SOCKET_TESTS;
  this.syncSocketRows = syncSocketRows;
  `,
  ctx,
);

test("syncSocketRows syncs all 51 profiles' 10-slot cards with upper JOBS/RAID_BUILDS presets", () => {
  const modes = ["clear", "boss", "raid"];
  let checked = 0;

  for (const job of ctx.JOBS) {
    for (const mode of modes) {
      const key = `${job.id}/${mode}`;
      const cfg = mode === "raid" ? ctx.RAID_BUILDS.abyss_03.jobs[job.id] : job[mode];
      const data = ctx.SOCKET_TESTS[key];
      assert.ok(cfg, `Missing cfg for ${key}`);
      assert.ok(data, `Missing SOCKET_TESTS for ${key}`);

      const synced = ctx.syncSocketRows(cfg, data.rows);
      assert.equal(synced.length, data.rows.length, `${key} row count changed`);
      for (const [slot, cards, gems] of synced) {
        assert.ok(cards && cards.length > 0, `${key} ${slot} has empty cards`);
        assert.ok(gems && gems.length > 0, `${key} ${slot} has empty gems`);
      }
      checked++;
    }
  }
  assert.equal(checked, 51);

  // Verify specific previously-stale profiles are now synced to latest cfg cards
  const hpClear = Object.fromEntries(
    ctx.syncSocketRows(
      ctx.JOBS.find(j => j.id === "high_priest").clear,
      ctx.SOCKET_TESTS["high_priest/clear"].rows,
    ).map(([s, c]) => [s, c]),
  );
  assert.equal(hpClear["頭中"], "迷幻之王 ×2");
  assert.equal(hpClear["護甲"], "水晶龍 ×2");
  assert.equal(hpClear["飾品 2"], "貝雷傑 ×2");

  const hwClear = Object.fromEntries(
    ctx.syncSocketRows(
      ctx.JOBS.find(j => j.id === "high_wizard").clear,
      ctx.SOCKET_TESTS["high_wizard/clear"].rows,
    ).map(([s, c]) => [s, c]),
  );
  assert.equal(hwClear["頭中"], "墨蛇君 ×2");
  assert.equal(hwClear["護甲"], "水晶龍 ×2");
  assert.equal(hwClear["飾品 2"], "貝雷傑 ×2");

  const sniperClear = Object.fromEntries(
    ctx.syncSocketRows(
      ctx.JOBS.find(j => j.id === "sniper").clear,
      ctx.SOCKET_TESTS["sniper/clear"].rows,
    ).map(([s, c]) => [s, c]),
  );
  assert.equal(sniperClear["飾品 2"], "玩具士兵 ×2");
});

test("builds.html 6-stat simulator follows exact upstream main budget and derived stat formulas", () => {
  const simStart = html.indexOf("const STAT_KEYS = [");
  const simEnd = html.indexOf("let statSimMode = ");
  assert.ok(simStart > 0 && simEnd > simStart, "Missing 6-stat simulator math block");

  const simCtx = { JOBS: ctx.JOBS, RAID_BUILDS: ctx.RAID_BUILDS, currentRaid: "abyss_03", assassinRaidDual:(id,mode)=>id==="assassin_cross"&&mode==="raid" };
  vm.runInNewContext(
    html.slice(simStart, simEnd) + `
    this.statCost = statCost;
    this.statSpent = statSpent;
    this.statBudget = statBudget;
    this.statTotalSpent = statTotalSpent;
    this.minBaseLvForSpent = minBaseLvForSpent;
    this.effectiveMainStat = effectiveMainStat;
    this.calcDerivedStats = calcDerivedStats;
    this.getPresetStatsFor = getPresetStatsFor;
    `,
    simCtx,
  );

  // Upstream main point budget & cost curve
  assert.equal(simCtx.statBudget(1), 48);
  assert.equal(simCtx.statBudget(70), 710);
  assert.equal(simCtx.statBudget(80), 885);
  assert.equal(simCtx.statBudget(90), 1080);
  assert.equal(simCtx.statBudget(99), 1273);
  assert.equal(simCtx.statCost(1), 2);
  assert.equal(simCtx.statCost(11), 3);
  assert.equal(simCtx.statCost(91), 11);
  assert.equal(simCtx.statSpent(99), 628);

  // Diminishing returns past 50
  assert.equal(simCtx.effectiveMainStat(50), 50);
  assert.ok(Math.abs(simCtx.effectiveMainStat(80) - 70) < 1e-9);
  assert.ok(Math.abs(simCtx.effectiveMainStat(99) - (50 + 20 * (Math.sqrt(5.9) - 1))) < 1e-9);

  // Derived real benefits
  const d = simCtx.calcDerivedStats({ str: 50, agi: 99, vit: 99, int: 50, dex: 99, luk: 99 }, 0, 0, 2);
  assert.ok(Math.abs(d.cdReduction - 0.4) < 1e-9, "99 AGI must give -40% cooldown");
  assert.ok(Math.abs(d.maxHpBonus - 1.98) < 1e-9);
  assert.ok(Math.abs(d.regen - 9.9) < 1e-9);
  assert.ok(Math.abs(d.potionMult - 2.98) < 1e-9);
  assert.ok(Math.abs(d.critChance - 0.327) < 1e-9);
  assert.ok(Math.abs(d.flee - 0.297) < 1e-9);
  assert.ok(Math.abs(d.castSingle - 0.02) < 1e-9);

  // All 17 jobs x 4 modes load valid presets for Lv 70, 80, 90, 99
  for (const job of ctx.JOBS) {
    for (const mode of ["clear", "boss", "raid"]) {
      const p70 = simCtx.getPresetStatsFor(job.id, mode, 70);
      const p80 = simCtx.getPresetStatsFor(job.id, mode, 80);
      const p90 = simCtx.getPresetStatsFor(job.id, mode, 90);
      const p99 = simCtx.getPresetStatsFor(job.id, mode, 99);
      assert.ok(simCtx.statTotalSpent(p70) <= 710, `${job.id}/${mode} Lv70 exceeds 710 pts`);
      assert.ok(simCtx.statTotalSpent(p80) <= 885, `${job.id}/${mode} Lv80 exceeds 885 pts`);
      assert.ok(simCtx.statTotalSpent(p90) <= 1080, `${job.id}/${mode} Lv90 exceeds 1080 pts`);
      assert.ok(simCtx.statTotalSpent(p99) <= 1273, `${job.id}/${mode} Lv99 exceeds 1273 pts`);
    }
  }

  // UI tab and press-and-hold rapid repeat handler are wired
  assert.match(html, /data-view="stats"/);
  assert.match(html, /function bindHoldRepeat\(/);
});

test("builds.html embeds complete CARD_EFFECTS for all CARD_LINK_MAP cards and wires inline popup", () => {
  const mapMatch = html.match(/const CARD_LINK_MAP = (\{[\s\S]*?\r?\n\});/);
  const effMatch = html.match(/const CARD_EFFECTS = (\{.*?\});/);
  assert.ok(mapMatch && effMatch, "Missing CARD_LINK_MAP or CARD_EFFECTS");
  const linkMap = vm.runInNewContext("(" + mapMatch[1] + ")");
  const effects = JSON.parse(effMatch[1]);
  const ids = [...new Set(Object.values(linkMap))];
  for (const id of ids) {
    const entry = effects[id];
    assert.ok(Array.isArray(entry) && entry[0] && entry[2], `Missing effect for card #${id}`);
  }
  assert.match(html, /data-card-id="\$\{hit\.id\}"/);
  assert.match(html, /function openCardEffectPopup\(/);
});
