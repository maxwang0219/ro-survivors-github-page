import test from "node:test";
import assert from "node:assert/strict";
import { buildStageCatalog, filterStages, formatDropRate } from "../ro-survivors-frontend-2026-12-02/stage-guide.js";
import { buildCardCatalog, filterCards } from "../ro-survivors-frontend-2026-12-02/card-guide.js";

function sampleData() {
  const stages = [
    {
      id: "glast_heim", name: "古城騎士團 1 樓", tier: 4, map: "gl_knt01",
      gsMin: 420, monsters: ["raydric"], minis: [{ id: "whisper_boss", t: 240 }], mvp: { id: "dark_illusion", t: 480 },
    },
    {
      id: "xmas", name: "薑餅城雪夜祭", tier: 4, map: "xmas_fild01", season: true,
      monsters: ["marin"], minis: [{ id: "ice_titan", t: 180 }], mvp: { id: "knight_of_windstorm", t: 420 },
    },
  ];
  const scripts = {
    glast_heim: { runLength: 540, rareMob: { id: "alice", t: 300, chance: 0.25 }, reward: 2367 },
    xmas: { runLength: 480, rare: { id: "garm", chance: 0.2 } },
  };
  const enemies = {
    raydric: { id: "raydric", level: 70 },
    alice: { id: "alice", level: 71 },
    whisper_boss: { id: "whisper_boss", level: 72, boss: "mini" },
    dark_illusion: { id: "dark_illusion", level: 75, boss: "mvp" },
    marin: { id: "marin", level: 68 },
    ice_titan: { id: "ice_titan", level: 70, boss: "mini" },
    knight_of_windstorm: { id: "knight_of_windstorm", level: 72, boss: "mvp" },
    garm: { id: "garm", level: 72, boss: "mvp" },
    maya: { id: "maya", level: 75, boss: "mvp" },
  };
  const gearDefs = { 2367: { id: 2367 }, 2507: { id: 2507 }, 2114: { id: 2114 } };
  const gearDrops = {
    raydric: [{ id: 2507, rate: 20 }],
    whisper_boss: [{ id: 2114, rate: 200 }],
    dark_illusion: [{ id: 2114, rate: 150 }],
  };
  const cardByMob = {
    raydric: 4133,
    alice: 4253,
    whisper_boss: 4303,
    dark_illusion: 4169,
    marin: 4196,
    ice_titan: 4417,
    knight_of_windstorm: 4318,
    garm: 4324,
  };
  const cards = {
    4133: { compound: "garment", bonuses: ["無屬性減傷 20%"] },
    4253: { compound: "shield", bonuses: ["對頭目傷害減免 40%"] },
    4303: { compound: "garment", bonuses: ["閃避 +2%"] },
    4169: { compound: "headgear", bonuses: ["詠唱加速"] },
    4196: { compound: "weapon", bonuses: ["擊殺回復"] },
    4417: { compound: "armor", bonuses: ["護甲 +4"] },
    4318: { compound: "weapon", bonuses: ["機率施放暴風雪"], uniquePerCharacter: true },
    4324: { compound: "armor", bonuses: ["受擊凍結敵人"] },
    4146: { compound: "shield", bonuses: ["反彈魔法"] },
    4147: { compound: "weapon", bonuses: ["普攻擴散"] },
  };
  const names = {
    raydric: "幽靈劍士", alice: "愛麗絲女僕", whisper_boss: "巨大白幽靈", dark_illusion: "迷幻之王",
    marin: "冰波利", ice_titan: "冰巨人", knight_of_windstorm: "冰暴騎士", garm: "卡崙", maya: "蟻后",
    2367: "剪裁服裝", 2507: "斗篷", 2114: "石製圓盾",
    4133: "幽靈劍士卡片", 4253: "愛麗絲女僕卡片", 4303: "巨大白幽靈卡片", 4169: "迷幻之王卡片",
    4196: "冰波利卡片", 4417: "冰巨人卡片", 4318: "冰暴騎士卡片", 4324: "卡崙卡片",
    4146: "蟻后卡片", 4147: "巴風特卡片",
  };
  const slotNames = { weapon: "武器", shield: "盾牌", headgear: "頭飾", armor: "護甲", garment: "披肩", shoes: "鞋子", accessory: "飾品" };
  const stageCatalog = buildStageCatalog({
    stages, scripts, enemies, gearDrops, gearDefs, cardByMob, cards,
    dropRate: (_id, rate, isBoss) => (isBoss ? 0.35 : 0.0006),
    cardRates: { mob: 0.001, boss: 0.01 },
    easyCardFactor: 0.5,
    festivalBalls: id => (id === "xmas" ? [3, 4, 5] : []),
    ballByMob: { ice_titan: 3, knight_of_windstorm: 4, garm: 5 },
    ballCards: { 3: [4417], 4: [4318], 5: [4324] },
    ballInfo: idx => ({ name: ["", "", "", "聖誕禮物", "冰暴騎士的禮物", "卡崙禮物"][idx], icon: "", rate: idx === 3 ? 0.01 : 0.02, cost: 10 }),
    partyStages: ["glast_heim", "xmas"],
    quickPartyStages: ["glast_heim"],
    stageLevelsLabel: () => "Lv 68–75",
    mobName: id => names[id] ?? id,
    itemName: id => names[id] ?? String(id),
    cardName: id => names[id] ?? String(id),
    specialStages: [{
      id: "ant_hell", name: "螞蟻地獄 · 世界王／副本王", category: "special", categoryLabel: "特殊副本",
      tier: 4, storyOnly: false, levelsLabel: "Lv 70+", durationText: "15:00",
      modes: ["世界王"], requirements: [], mvps: [{
        id: "maya", name: "蟻后", kind: "mvp", kindLabel: "MVP", level: 75, spawnText: "進場", note: "",
        traits: [], weak: "", gear: [], card: { id: 4146, name: "蟻后卡片", icon: "", rate: null, rateText: "最後一擊獎勵" }, ball: null, pet: null,
      }], minis: [], normals: [], balls: [], rewards: [],
    }],
  });
  const cardCatalog = buildCardCatalog({
    cards,
    cardName: id => names[id] ?? String(id),
    cardBonuses: def => def.bonuses,
    slotOrder: Object.keys(slotNames),
    slotLabel: s => slotNames[s],
    stages: stageCatalog,
    cardByMob,
    enemies,
    mayaCardId: 4146,
    arenaPrizeCardId: 4147,
  });
  return { stageCatalog, cardCatalog };
}

test("formatDropRate formats small and large probabilities cleanly", () => {
  assert.equal(formatDropRate(0.001), "0.1%");
  assert.equal(formatDropRate(0.0005), "0.05%");
  assert.equal(formatDropRate(0.01), "1%");
  assert.equal(formatDropRate(0.354), "35.4%");
  assert.equal(formatDropRate(0), "—");
});

test("buildStageCatalog includes expedition, festival, rare mob, and drop rates", () => {
  const { stageCatalog } = sampleData();
  const glast = stageCatalog.find(s => s.id === "glast_heim");
  assert.equal(glast.category, "expedition");
  assert.equal(glast.mvps[0].id, "dark_illusion");
  assert.equal(glast.mvps[0].card.rateText, "1%（簡單不掉）");
  assert.equal(glast.minis[0].id, "whisper_boss");
  assert.equal(glast.minis[0].gear[0].rateText, "35%");
  assert.deepEqual(glast.normals.map(m => m.id), ["raydric", "alice"]);
  assert.equal(glast.normals[0].card.rateText, "0.1%（簡單 0.05%）");
  assert.match(glast.normals[1].note, /25%/);

  const xmas = stageCatalog.find(s => s.id === "xmas");
  assert.equal(xmas.category, "festival");
  assert.deepEqual(xmas.mvps.map(m => m.id), ["knight_of_windstorm", "garm"]);
  assert.match(xmas.mvps[1].card.rateText, /2%/);
  assert.equal(xmas.balls.length, 3);
  assert.deepEqual(xmas.balls[0].droppers, ["冰巨人"]);

  assert.equal(filterStages(stageCatalog, { category: "expedition" }).length, 1);
  const events = filterStages(stageCatalog, { category: "event" });
  assert.equal(events.length, 3);
  const desert = events.find(stage => stage.id === "sograt_desert");
  assert.equal(desert.category, "special");
  assert.equal(desert.mvps[0].id, "phreeoni");
  assert.equal(desert.mvps[0].card.id, 4121);
  assert.deepEqual(filterStages(stageCatalog, { query: "巨大白幽靈" }).map(s => s.id), ["glast_heim"]);
});

test("buildCardCatalog classifies normal/mini/mvp and compound slots with stage drop sources", () => {
  const { cardCatalog } = sampleData();
  const byId = id => cardCatalog.find(c => c.id === id);

  assert.equal(byId(4133).rank, "normal");
  assert.equal(byId(4133).compound, "garment");
  assert.equal(byId(4303).rank, "mini");
  assert.equal(byId(4417).rank, "mini");
  assert.equal(byId(4169).rank, "mvp");
  assert.equal(byId(4318).rank, "mvp");
  assert.equal(byId(4324).rank, "mvp");
  assert.equal(byId(4146).rank, "mvp");
  assert.equal(byId(4147).rank, "mvp");

  assert.deepEqual(filterCards(cardCatalog, { rank: "mini" }).map(c => c.id).sort(), [4303, 4417]);
  assert.deepEqual(filterCards(cardCatalog, { slot: "garment" }).map(c => c.id).sort(), [4133, 4303]);
  assert.deepEqual(filterCards(cardCatalog, { rank: "mvp", slot: "weapon" }).map(c => c.id).sort(), [4121, 4147, 4318]);
  assert.deepEqual(filterCards(cardCatalog, { query: "薑餅城" }).map(c => c.id).sort(), [4196, 4318, 4324, 4417]);
  assert.deepEqual(filterCards(cardCatalog, { query: "愛麗絲" }).map(c => c.id), [4253]);
});
