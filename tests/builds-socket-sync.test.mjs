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

test("syncSocketRows syncs all 68 profiles' 10-slot cards with upper JOBS/RAID_BUILDS presets", () => {
  const modes = ["clear", "hybrid", "boss", "raid"];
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
  assert.equal(checked, 68);

  // Verify specific previously-stale profiles are now synced to latest cfg cards
  const hpClear = Object.fromEntries(
    ctx.syncSocketRows(
      ctx.JOBS.find(j => j.id === "high_priest").clear,
      ctx.SOCKET_TESTS["high_priest/clear"].rows,
    ).map(([s, c]) => [s, c]),
  );
  assert.equal(hpClear["頭中"], "墨蛇君 ＋ 法老王");
  assert.equal(hpClear["護甲"], "古鐘魔 ＋ 水晶龍");
  assert.equal(hpClear["飾品 2"], "蓋俄斯提 ＋ 石砲火樹");

  const hwClear = Object.fromEntries(
    ctx.syncSocketRows(
      ctx.JOBS.find(j => j.id === "high_wizard").clear,
      ctx.SOCKET_TESTS["high_wizard/clear"].rows,
    ).map(([s, c]) => [s, c]),
  );
  assert.equal(hwClear["頭中"], "墨蛇君 ＋ 法老王");
  assert.equal(hwClear["護甲"], "古鐘魔 ＋ 水晶龍");
  assert.equal(hwClear["飾品 2"], "蓋俄斯提 ＋ 石砲火樹");

  const sniperClear = Object.fromEntries(
    ctx.syncSocketRows(
      ctx.JOBS.find(j => j.id === "sniper").clear,
      ctx.SOCKET_TESTS["sniper/clear"].rows,
    ).map(([s, c]) => [s, c]),
  );
  assert.equal(sniperClear["飾品 2"], "玩具士兵 ＋ 蓋俄斯提");
});
