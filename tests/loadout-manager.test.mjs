import {createStandaloneJeweler} from "../ro-survivors-frontend-2026-12-02/standalone-jeweler.js";
const loadoutJeweler=(readStash,writeStash,roll=.99)=>createStandaloneJeweler({
  readStash,writeStash,random:()=>roll,canCraftJewel:()=>true,
  parseJewel:key=>({spec:key.slice(0,-2),quality:Number(key.at(-1))}),
  jewelKey:j=>j.spec+"."+j.quality,
  rules:{craftDust:100,craftKafra:1000,craftWeights:[35,30,20,11.5,3.5],breakDust:[20,40,70,100,160]}
});
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {pathToFileURL} from "node:url";
const {LOADOUT_JOBS,LOADOUT_SOURCE}=await import(process.env.RO_STAGED_GAME
  ? pathToFileURL(process.env.RO_STAGED_GAME+"/standalone-loadout-data.js").href
  : "../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js");
import {
  readCustomStore, previewOutfit, resolveLoadoutJobId, recommendedPetsForMode, applyRecommendedPet,
  refineGemSet, recommendedJewelsForSlot,
  visibleCustomSlotCount, readRecentLoadouts, rememberRecentLoadout,
  applyBuiltInLoadout,
  captureCustomLoadout,
  applyCustomLoadout,
  syncSquadConfig,
} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";

function raidAccessoryFixture(job,inventory){
  const gear=globalThis.RO_VERIFIED_LOADOUTS[job.id+"/clear"].gear;
  const registry={4386:{compound:"armor"}};
  for(const slot of ["acc1","acc2"]){
    const item=inventory.find(x=>x.uid==="valid-"+slot);
    item.cards=gear[slot].cards.slice();
    for(const id of item.cards)registry[id]={compound:"accessory"};
  }
  return registry;
}
function matchingGear(job, mode) {
  const spec = job.modes[mode];
  const inventory = [];
  const itemsRegistry = {};
  for (const [slot, ids] of Object.entries(spec.gear)) {
    if (!ids.length || (slot === "shield" && spec.twoHand)) continue;
    const itemId = ids[0];
    inventory.push({
      uid: `valid-${slot}`, itemId, tier: 4, quality: 5, refine: 0,
      affixes: [(slot==="weapon"?(spec.weaponSkills?.[0]||spec.gearSkill):spec.gearSkill) === "basic" ? {stat:"basic",value:.2} : { stat: "skill", skill: (slot==="weapon"?(spec.weaponSkills?.[0]||spec.gearSkill):spec.gearSkill), value: .20 }, { stat: "cd", value: .04 }],
      cards: mode==="raid"&&slot==="armor"?[4386,null]:Array.from({ length: spec.cards[slot]?.length ?? (slot === "weapon" ? 4 : 2) }, () => null),
    });
    itemsRegistry[itemId] ??= { id: itemId, slot: slot === "acc1" || slot === "acc2" ? "acc" : slot };
  }
  return { inventory, itemsRegistry };
}

test("recommended jewel details use the same skill and mode rules as one-click loadouts",()=>{
  const skillJewels={lookup:id=>id==="pierce"?{dmg:true,utils:["haste","area","pierce"]}:id==="storm_gust"?{dmg:true,utils:["haste"]}:null};
  const spec={skill:"pierce"};
  assert.deepEqual(recommendedJewelsForSlot(spec,"clear","weapon",skillJewels),["r.pierce.4","r.pierce.4"]);
  assert.deepEqual(recommendedJewelsForSlot(spec,"clear","acc1",skillJewels),["y.pierce.haste.4","y.pierce.haste.4"]);
  assert.deepEqual(recommendedJewelsForSlot(spec,"clear","acc2",skillJewels),["y.pierce.area.4","y.pierce.area.4"]);
  assert.deepEqual(recommendedJewelsForSlot(spec,"boss","head_top",skillJewels),["o.cd.4","o.critDmg.4"]);
  assert.deepEqual(recommendedJewelsForSlot(spec,"raid","armor",skillJewels),["b.dr.4","b.hp.4"]);
  assert.deepEqual(recommendedJewelsForSlot(spec,"clear","weapon",skillJewels,"storm_gust"),["r.storm_gust.4","r.storm_gust.4"]);
});

test("loadout data covers all 17 jobs with clear, boss, and raid presets and valid trees", () => {
  assert.equal(LOADOUT_JOBS.length, 17);
  for (const job of LOADOUT_JOBS) {
    assert.deepEqual(Object.keys(job.petGuide ?? {}).sort(), ["boss", "budget", "clear", "note"]);
    for (const value of Object.values(job.petGuide)) assert.ok(value.length > 0);
    assert.ok(job.id && job.name && job.baseJob);
    for (const mode of ["clear", "boss", "raid"]) {
      assert.ok(job.modes[mode], `${job.id} missing ${mode}`);
      assert.ok(job.trees[mode]?.nodes?.length > 0, `${job.id} missing ${mode} tree`);
    }
  }
  assert.equal(resolveLoadoutJobId({ job: "bard", look: { gender: "m" } }), "clown");
  assert.equal(resolveLoadoutJobId({ job: "bard", look: { gender: "f" } }), "gypsy");
  assert.equal(resolveLoadoutJobId({ job: "knight", advancedJob: "lord_knight" }), "lord_knight");
  assert.equal(resolveLoadoutJobId({ job: "star_gladiator" }), "star_gladiator");
});

test("all 51 built-in loadouts bind +4% cooldown reduction and replace Swordfish by flow needs", () => {
  let replacedCards = 0;
  let fireTurtleCards = 0;
  for (const job of LOADOUT_JOBS) for (const mode of Object.values(job.modes)) {
    assert.deepEqual(mode.requiredAffixes, [{ stat: "cd", min: 0.04 }], `${job.id} ${mode.label}`);
    for (const slot of ["weapon", "shield", "head_top", "head_mid", "head_low", "armor", "garment", "shoes", "acc1", "acc2"]) {
      assert.ok(mode.cards[slot].every(id => id !== 4324), `${job.id} ${mode.label} still recommends Swordfish in ${slot}`);
    }
    replacedCards += mode.cards.acc1.filter(id => id === 4225).length + mode.cards.acc2.filter(id => id === 4225).length;
    fireTurtleCards += mode.cards.acc1.filter(id => id === 4331).length + mode.cards.acc2.filter(id => id === 4331).length;
  }
  assert.equal(replacedCards, 5, "performer raids use four Stone Shooters and Assassin MVP retains one");
  for (const [id, key] of [["sniper","clear"],["gypsy","clear"],["gunslinger","clear"]]) {
    const {acc1,acc2}=LOADOUT_JOBS.find(job=>job.id===id).modes[key].cards;
    assert.deepEqual([acc1,acc2],[[4144,4297],[4297,4297]],id+" "+key);
  }
  assert.equal(fireTurtleCards, 40, "Fire Turtle remains in the audited crit presets");
});

test("all 51 focus and Lv20 deity presets match the skill recommended by builds.html", () => {
  const html = fs.readFileSync(new URL("../ro-survivors-frontend-2026-12-02/builds.html", import.meta.url), "utf8");
  const start = html.indexOf("const JOBS = ") + "const JOBS = ".length;
  const end = html.indexOf(";", start);
  const sourceJobs = Object.fromEntries(JSON.parse(html.slice(start, end)).map(job => [job.id, job]));
  const skillIds = JSON.parse(fs.readFileSync(new URL("../scripts/loadout-skills.json", import.meta.url), "utf8"));
  const recommendedSkill = build => {
    const match = build.skills.match(/專注鎖定[^：:]*：\s*【([^】]+)】/);
    assert.ok(match, `Missing focus guidance for ${build.spec}`);
    for (const raw of match[1].split(/或/)) {
      const names = [raw, ...[...raw.matchAll(/[（(]([^）)]+)[）)]/g)].map(item => item[1]), raw.replace(/[（(].*?[）)]/g, "").trim()];
      for (const slot of build.slots5) {
        const label = slot.split(/[（(]/)[0].trim();
        if (names.some(name => name && (label === name || label.startsWith(name) || name.startsWith(label))) && skillIds[label]) return skillIds[label];
      }
    }
    assert.fail(`Cannot map focus guidance ${match[1]} to a skill slot`);
  };
  let checked = 0;
  for (const job of LOADOUT_JOBS) {
    const source = sourceJobs[job.id];
    for (const mode of ["clear", "boss"]) {
      const expected = recommendedSkill(source[mode]);
      assert.equal(job.modes[mode].skill, expected, `${job.name} ${mode} focus`);
      assert.equal(job.modes[mode].deity, expected, `${job.name} ${mode} Lv20 deity`);
      checked++;
    }
    const raid = job.modes.raid;
    const baseMode="raidCore";
    assert.deepEqual(raid.slots5,source.raidCore.slots5.map(x=>Array.isArray(x)?x[0]:x));
    const raidGuide = JSON.parse(html.match(/const RAID_BUILDS = (.*?);/)[1]).abyss_03.jobs[job.id];
    const expected = recommendedSkill({...source[baseMode], skills: raidGuide.skills || source[baseMode].skills});
    assert.equal(raid.skill, expected, `${job.name} raid focus`);
    assert.equal(raid.deity, expected, `${job.name} raid Lv20 deity`);
    checked++;
  }
  assert.equal(checked, 51);
});

test("full Job 100 builds use independent first and main talent budgets",()=>{
  for(const entry of LOADOUT_JOBS){
    const extended=["ninja","gunslinger"].includes(entry.id);
    const spent=tree=>tree?.nodes.reduce((total,node)=>total+node[3],0)??0;
    for(const k of ["first","raid_first"]) assert.equal(spent(entry.trees[k]),extended?0:50,entry.id+"/"+k);
    for(const k of ["clear","boss","raid"]) assert.equal(spent(entry.trees[k]),100,entry.id+"/"+k);
  }
});

test("all 51 automatic talent trees match the three builds.html tree sources", () => {
  const html = fs.readFileSync(new URL("../ro-survivors-frontend-2026-12-02/builds.html", import.meta.url), "utf8");
  const sourceTree = name => {
    const match = html.match(new RegExp(`const ${name} = (.*?);`));
    assert.ok(match, `Missing ${name} in builds.html`);
    return JSON.parse(match[1]);
  };
  const sources = {
    clear: sourceTree("ALL_TREES"),
    boss: sourceTree("BOSS_TREES"),
    raid: sourceTree("RAID_TREES").abyss_03,
  };
  const compactTree = tree => {
    if (!tree) return null;
    const branches = tree.branches.filter(branch => branch.spent > 0);
    return {
      specs: branches.map(branch => branch.branch),
      nodes: branches.flatMap(branch => branch.nodes
        .filter(node => node.pts > 0)
        .map(node => [branch.branch, node.r, node.c, node.pts])),
    };
  };
  let checked = 0;
  for (const job of LOADOUT_JOBS) {
    for (const mode of ["clear", "boss", "raid"]) {
      assert.deepEqual(job.trees[mode], compactTree(sources[mode][job.id]), `${job.name} ${mode} talent tree`);
      checked++;
    }
  }
  assert.equal(checked, 51);
});

test("applyBuiltInLoadout equips matching gear, auto-delivers missing cards for owner, adjusts talents, and round-trips custom presets", () => {
  const lk = LOADOUT_JOBS.find(j => j.id === "lord_knight");
  const talentsRegistry = {};
  for (const [b, r, c, pts] of lk.trees.boss.nodes) {
    const id = `knight.${b}.${r - 1}_${c - 1}`;
    talentsRegistry[id] = { id, job: "knight", branch: b, row: r - 1, col: c - 1, maxRank: pts };
  }
  const slotCompound = {
    weapon: "weapon", shield: "shield", head_top: "headgear", head_mid: "headgear",
    head_low: "headgear", armor: "armor", garment: "garment", shoes: "shoes", acc: "accessory",
  };
  const cardsRegistry = {};
  for (const [slot, ids] of Object.entries(lk.modes.boss.cards)) {
    const comp = slotCompound[slot === "acc1" || slot === "acc2" ? "acc" : slot];
    for (const cid of ids) cardsRegistry[cid] = { id: cid, compound: comp };
  }

  const gearFixture = matchingGear(lk, "boss");
  const inventory = gearFixture.inventory;

  const hero = {
    id: "c1", name: "TestLK", job: "knight", advancedJob: "lord_knight", level: 99, jobLevel: 70,
    equipped: {}, talents: {}, inventory, cards: {},
  };

  let saved = 0;
  let refreshed = 0;
  const account = { jewels: {}, dust:3700,kafra:37000 };
  const ctx = {
    hero,
    characters: [hero],
    isOwner: true,
    talentsRegistry,
    itemsRegistry: gearFixture.itemsRegistry,
    cardsRegistry,
    cardName: id => `Card#${id}`,
    jobName: k => k,
    equipItem: (h, uid, slot) => { h.equipped[slot] = uid; },
    unequipHolder: () => null,
    unsocketCard: (h, uid, i) => {
      const it = h.inventory.find(x => x.uid === uid);
      if (it?.cards[i]) { h.cards[it.cards[i]] = (h.cards[it.cards[i]] ?? 0) + 1; it.cards[i] = null; }
    },
    socketCard: (h, uid, i, cid) => {
      const it = h.inventory.find(x => x.uid === uid);
      if (!it || (h.cards[cid] ?? 0) <= 0) return "missing";
      h.cards[cid]--;
      it.cards[i] = cid;
      return null;
    },
    loadoutJeweler,readAccount: () => account,
    skillJewels: { lookup: () => ({ dmg: true, utils: ["haste", "area"] }) },
    jewelHoles: () => 2,
    parseJewel: k => ({ color: k.split(".")[0] }),
    jewelName: k => k,
    validateTalents: entries => Object.fromEntries(entries),
    talentSelection: () => [],
    activeAdvancedTalents: () => new Set(),
    specializationLimit: () => 2,
    saveCharacterWithStash: (_h, src) => { saved++; Object.assign(account,src); },
    refreshAvatar: () => { refreshed++; },
    lineage: () => ["swordsman", "knight"],
    storage: new Map(),
  };
  ctx.storage.setItem = (k, v) => ctx.storage.set(k, v);
  ctx.storage.getItem = k => ctx.storage.get(k) ?? null;

  const snapshot=structuredClone({account,hero});
  ctx.previewJeweler=(read,write)=>loadoutJeweler(read,write,0);
  ctx.stats=c=>({maxHp:c.level,atk:c.jobLevel,haste:.1});
  const preview=previewOutfit(ctx,lk,hero,"boss");
  assert.deepEqual({account,hero},snapshot);
  assert.equal(saved+refreshed+ctx.storage.size,0);
  assert.equal(preview.count,18);
  assert.equal(preview.points,18000);
  assert.equal(preview.dust,1800);
  assert.ok(preview.lines.some(line=>line.includes("預計製作：")));
  assert.ok(preview.lines.some(line=>line.includes("卡片：")));
  assert.ok(preview.lines.some(line=>line.includes("寶石：")));
  assert.ok(preview.lines.some(line=>line.includes("天賦：")));
  assert.ok(preview.lines.some(line=>line.includes("雷基技能：")));
  const emptyBag=previewOutfit(ctx,lk,{...structuredClone(hero),inventory:[],equipped:{}},"boss");
  assert.ok(emptyBag.lines.some(line=>line.includes("背包缺少裝備：")));
  // The fixed card is never auto-delivered, including to owners.
  assert.throws(()=>applyBuiltInLoadout(ctx,lk,"boss",hero),/4144/);
  assert.deepEqual({account,hero},snapshot);
  assert.equal(saved+refreshed+ctx.storage.size,0);
  hero.cards[4144]=1;
  const res = applyBuiltInLoadout(ctx, lk, "boss", hero);
  assert.equal(hero.inventory.find(it=>it.uid===hero.equipped.acc1).cards[0],4144);
  assert.equal(previewOutfit(ctx,lk,hero,"boss").points,0);
  assert.equal(res.equippedCount, 9);
  assert.equal(res.socketedCount, 20);
  assert.equal(res.jewelCount, 18);assert.equal(account.dust,1900);assert.equal(account.kafra,19000);
  assert.ok(res.deliveredCards.length > 0);
  assert.ok(res.craftedJewels.length > 0);
  assert.ok(res.talentTotal > 0);
  assert.equal(saved, 1);
  assert.equal(refreshed, 1);
  const savedRec = JSON.parse(ctx.storage.getItem(`leiji.loadout.v1.${hero.id}`));
  assert.equal(savedRec.jobId, lk.id);
  assert.equal(savedRec.mode, "boss");
  assert.ok(savedRec.skill);

  ctx.storage.setItem(`leiji.plan.v1.${hero.id}`, JSON.stringify({ skills: ["skill_a"], focus: "skill_a", strategy: "crowd" }));
  const custom = captureCustomLoadout(hero, "自訂打王", ctx.storage);
  assert.equal(custom.leiji.focus, "skill_a");
  hero.equipped = {};
  hero.talents = {};
  for (const it of hero.inventory) it.jewels = [null, null];
  const res2 = applyCustomLoadout(ctx, lk, custom, hero);
  assert.equal(res2.equippedCount, 9);
  assert.equal(res2.jewelCount, 18);
  assert.equal(res2.modeLabel, "自訂打王");
  const customRec = JSON.parse(ctx.storage.getItem(`leiji.loadout.v1.${hero.id}`));
  assert.equal(customRec.mode, "clear");
  assert.equal(customRec.skill, "skill_a");
  let w=hero.inventory.find(x=>x.uid===hero.equipped.weapon);
  let spare={...structuredClone(w),uid:"spare",cards:w.cards.map(()=>null),jewels:[null,null]};
  hero.inventory.push(spare);
  const other=structuredClone(custom);
  other.equipped.weapon.uid=spare.uid;
  other.cards.spare=[...w.cards];
  const original=[...w.jewels];
  other.jewels.spare=[original[0],"r.other.4"];
  const swap=applyCustomLoadout(ctx,lk,other,hero);
  w=hero.inventory.find(x=>x.uid===w.uid);spare=hero.inventory.find(x=>x.uid==="spare");
  assert.deepEqual(spare.cards,custom.cards[w.uid]);
  assert.ok(w.cards.every(x=>!x));
  assert.deepEqual(w.jewels,[null,null]);
  assert.equal(account.jewels[original[1]],1);
  assert.equal(swap.craftedJewels.length,1);
  const back=applyBuiltInLoadout(ctx,lk,"boss",hero);
  w=hero.inventory.find(x=>x.uid===w.uid);spare=hero.inventory.find(x=>x.uid==="spare");
  assert.equal(back.craftedJewels.length,0);
  assert.equal(back.deliveredCards.length,0);
  assert.equal(account.jewels["r.other.4"],1);
  assert.deepEqual(w.jewels,original);
  assert.equal(account.dust,0);assert.equal(account.kafra,0);
  other.jewels.spare=["r.new.4","r.new.4"];
  const priorHero=structuredClone(hero),priorAccount=structuredClone(account);
  assert.throws(()=>applyCustomLoadout(ctx,lk,other,hero),/r.new.4/);
  assert.deepEqual(hero,priorHero);assert.deepEqual(account,priorAccount);
  account.dust=200;account.kafra=1000;
  ctx.loadoutJeweler=(r,w)=>loadoutJeweler(r,w,0);
  const funded=structuredClone(account);
  assert.throws(()=>applyCustomLoadout(ctx,lk,other,hero),/r.new.4/);
  assert.deepEqual(hero,priorHero);assert.deepEqual(account,funded);
  account.kafra=2000;ctx.loadoutJeweler=loadoutJeweler;
  const success=applyCustomLoadout(ctx,lk,other,hero);
  spare=hero.inventory.find(x=>x.uid==="spare");
  assert.deepEqual(spare.jewels,["r.new.4","r.new.4"]);assert.equal(success.craftedJewels.length,1);
  assert.equal(account.dust,0);assert.equal(account.kafra,0);
});

test("applyBuiltInLoadout prefers +20% skill and cd affixes over higher-refine +15% gear", () => {
  const lk = LOADOUT_JOBS.find(j => j.id === "lord_knight");
  const spec = lk.modes.boss;
  const wId = spec.gear.weapon[0];
  const fixture = matchingGear(lk, "boss");
  const lowRollHighRef = { uid: "w-15", itemId: wId, tier: 4, quality: 5, refine: 10, cards: [null, null], affixes: [{ stat: "skill", skill: spec.gearSkill, value: 0.15 }, { stat: "cd", value: 0.039 }] };
  const topRoll = { uid: "w-20", itemId: wId, tier: 4, quality: 5, refine: 4, cards: [null, null], affixes: [{ stat: "skill", skill: spec.gearSkill, value: 0.20 }, { stat: "cd", value: 0.04 }] };
  const hero = { id: "h2", job: "knight", advancedJob: "lord_knight", jobLevel: 100, inventory: [...fixture.inventory.filter(item => item.itemId !== wId), lowRollHighRef, topRoll], equipped: {}, cards: {}, talents: {} };
  const ctx = {
    hero,
    isOwner: false,
    itemsRegistry: fixture.itemsRegistry,
    cardsRegistry: {},
    talentsRegistry: {},
    equipItem: (h, uid, slot) => { h.equipped[slot] = uid; },
    unequipHolder: () => false,
    cardName: id => id,
    unsocketCard: () => {},
    socketCard: () => null,
    readAccount: () => ({ jewels: {} }),
    jewelHoles: () => 0,
    validateTalents: entries => Object.fromEntries(entries),
    talentSelection: () => [],
    activeAdvancedTalents: () => new Set(),
    specializationLimit: () => 2,
    saveCharacterWithStash: () => {},
    lineage: () => ["swordsman", "knight"],
  };
  applyBuiltInLoadout(ctx, lk, "boss", hero);
  assert.equal(hero.equipped.weapon, "w-20");
});

test("applyBuiltInLoadout caps talents to jobLevel and preserves prerequisites for under-leveled characters", () => {
  const ninja = LOADOUT_JOBS.find(j => j.id === "ninja");
  const spec = ninja.modes.raid;
  const fixture = matchingGear(ninja, "raid");
  const hero = {
    id: "h-low-lv",
    job: "ninja",
    advancedJob: "ninja",
    jobLevel: 35,
    inventory: fixture.inventory,
    equipped: {},
    cards: {},
    talents: {},
  };
  // Build talentsRegistry from ninja.trees.raid.nodes with row metadata
  const talentsRegistry = {};
  for (const [b, r, c, pts] of ninja.trees.raid.nodes) {
    const id = `ninja.${b}.${r - 1}_${c - 1}`;
    talentsRegistry[id] = { id, job: "ninja", branch: b, row: r - 1, col: c - 1, maxRank: pts, max: pts };
  }
  const validateTalents = (entries) => {
    const out = {};
    const branchSpent = {};
    let left = hero.jobLevel;
    for (const [id, rawLv] of entries) {
      if (left <= 0) break;
      const t = talentsRegistry[id] || { branch: 0, row: 0, maxRank: 10 };
      const lv = Math.max(0, Math.min(t.maxRank || 10, Number(rawLv) || 0));
      if (!lv) continue;
      const spent = branchSpent[t.branch] || 0;
      if (spent < t.row * 5) continue;
      const take = Math.min(lv, left);
      if (take > 0) {
        out[id] = take;
        branchSpent[t.branch] = spent + take;
        left -= take;
      }
    }
    return out;
  };
  const res = applyBuiltInLoadout({
    hero,
    isOwner: false,
    itemsRegistry: fixture.itemsRegistry,
    cardsRegistry: raidAccessoryFixture(ninja,fixture.inventory),
    talentsRegistry,
    equipItem: (h, uid, slot) => { h.equipped[slot] = uid; },
    unequipHolder: () => false,
    cardName: id => id,
    unsocketCard: () => {},
    socketCard: () => null,
    readAccount: () => ({ jewels: {} }),
    jewelHoles: () => 0,
    validateTalents,
    talentSelection: () => [],
    activeAdvancedTalents: () => new Set(),
    specializationLimit: () => 2,
    saveCharacterWithStash: () => {},
    lineage: () => ["ninja"],
  }, ninja, "raid", hero);
  assert.ok(res.talentTotal > 0 && res.talentTotal <= 35, `Expected 0 < talentTotal <= 35, got ${res.talentTotal}`);
  const spentBeforeRow = {};
  for (const [id, lv] of Object.entries(hero.talents)) {
    const t = talentsRegistry[id];
    const prior = Object.entries(hero.talents)
      .filter(([oid]) => talentsRegistry[oid].branch === t.branch && talentsRegistry[oid].row < t.row)
      .reduce((s, [, olv]) => s + olv, 0);
    assert.ok(prior >= t.row * 5, `Prerequisite violated for ${id} (row ${t.row}): prior=${prior}`);
    spentBeforeRow[t.branch] = (spentBeforeRow[t.branch] || 0) + lv;
  }
});

test("applyBuiltInLoadout audits backpack for primary and secondary stat affixes in addition to gear and skill affixes", () => {
  const lk = LOADOUT_JOBS.find(j => j.id === "lord_knight");
  assert.deepEqual(lk.primaryStats, ["str"]);
  assert.deepEqual(lk.secondaryStats, ["vit", "agi"]);
  const spec = lk.modes.boss;
  const wId = spec.gear.weapon[0];
  const fixture = matchingGear(lk, "boss");
  const offStat = { uid: "off-stat", itemId: wId, tier: 4, quality: 5, refine: 10, cards: [null, null], affixes: [{ stat: "skill", skill: spec.gearSkill || spec.skill, value: 0.20 }, { stat: "cd", value: 0.04 }, { stat: "int", value: 8 }, { stat: "luk", value: 6 }] };
  const priStat = { uid: "pri-stat", itemId: wId, tier: 4, quality: 5, refine: 10, cards: [null, null], affixes: [{ stat: "skill", skill: spec.gearSkill || spec.skill, value: 0.20 }, { stat: "cd", value: 0.04 }, { stat: "str", value: 8 }, { stat: "vit", value: 6 }] };
  const hero = { id: "h-stat", job: "knight", advancedJob: "lord_knight", jobLevel: 100, inventory: [...fixture.inventory.filter(item => item.itemId !== wId), offStat, priStat], equipped: {}, cards: {}, talents: {} };
  applyBuiltInLoadout({
    hero,
    isOwner: false,
    itemsRegistry: fixture.itemsRegistry,
    cardsRegistry: {},
    talentsRegistry: {},
    equipItem: (h, uid, slot) => { h.equipped[slot] = uid; },
    unequipHolder: () => false,
    cardName: id => id,
    unsocketCard: () => {},
    socketCard: () => null,
    readAccount: () => ({ jewels: {} }),
    jewelHoles: () => 0,
    validateTalents: entries => Object.fromEntries(entries),
    talentSelection: () => [],
    activeAdvancedTalents: () => new Set(),
    specializationLimit: () => 2,
    saveCharacterWithStash: () => {},
    lineage: () => ["swordsman", "knight"],
  }, lk, "boss", hero);
  assert.equal(hero.equipped.weapon, "pri-stat");
});

test("cloud-profile backs up and validates ro-survivors.loadout-custom.v1", async () => {
  const { withProfile, checkProfile } = await import("../ro-survivors-frontend-2026-12-02/cloud-profile.js");
  const save = { data: { "ro-survivors.characters.v1": [{ id: "h1" }] } };
  const custom = { lord_knight: [{ name: "自訂1", equipped: {} }, null] };
  const result = withProfile(save, { getItem: k => k === "ro-survivors.loadout-custom.v1" ? JSON.stringify(custom) : null });
  const parsed = checkProfile(result);
  assert.ok(parsed.some(([type, , val]) => type === "loadoutCustom" && val.lord_knight[0].name === "自訂1"));
});

test("Leiji stage profiles use the new strategy and five slots without losing route settings", async () => {
  const {syncLeijiPlan} = await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const prev = {rounds:200, profiles:{a:{strategy:"safe",distance:180},b:{chest:"slot"}}};
  for (const strategy of ["crowd","boss","safe"]) {
    const prefs = {strategy, slots5:["a","b","c","d","e"], skills:["b"], focus:"b", deity:"b"};
    const next = syncLeijiPlan(prev, prefs);
    assert.equal(next.rounds,200);
    for(const id of ["a","b"])assert.deepEqual(next.profiles[id],{...prev.profiles[id],...prefs});
  }
  assert.equal(prev.profiles.a.strategy,"safe");
});

test("standalone-loadout-data.js stays synced with builds.html slots5 and focus skills", async () => {
  const fs = await import("node:fs");
  const html = fs.readFileSync("ro-survivors-frontend-2026-12-02/builds.html", "utf8");
  const jobs = JSON.parse(html.match(/const JOBS = (\[.*?\]);/)[1]);
  const lm = fs.readFileSync("ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js", "utf8");
  const SKILL_ZH = eval("(" + lm.match(/const SKILL_ZH = (\{[\s\S]*?\n\});/)[1] + ")");
  const aliases = { "流星墜落": "流星隕落", "投擲風魔飛鏢": "風魔手裡劍投擲" };
  for (const bj of jobs) {
    const lj = LOADOUT_JOBS.find(x => x.id === bj.id);
    assert.ok(lj, `missing job ${bj.id}`);
    for (const mode of ["clear", "boss"]) {
      const bSlots = (bj[mode].slots5 || []).map(x => Array.isArray(x) ? x[0] : x);
      assert.deepEqual(lj.modes[mode].slots5, bSlots, `${bj.id}.${mode} slots5 out of sync with builds.html`);
      const zh = SKILL_ZH[lj.modes[mode].skill];
      assert.ok(zh, `missing SKILL_ZH for ${lj.modes[mode].skill}`);
      const alt = aliases[zh] || zh;
      const focusTxt = bj[mode].skills || "";
      assert.ok(focusTxt.includes(zh) || focusTxt.includes(alt) || (bSlots[0] || "").includes(zh) || (bSlots[0] || "").includes(alt),
        `${bj.id}.${mode} focus ${lj.modes[mode].skill} (${zh}) does not match builds.html`);
    }
  }
  const RAID_BUILDS = eval("(" + html.match(/const RAID_BUILDS = (\{[\s\S]*?\});\s*let currentRaid/)[1] + ")");
  const CARD_MAP = eval("(" + html.match(/const CARD_LINK_MAP = (\{[\s\S]*?\});/)[1] + ")");
  const ALIAS = { 4115: ["獵人蒼蠅", "赤蒼蠅"], 300297: ["哥布林王", "哥布靈王"], 4144: ["歐西里斯", "俄塞里斯"], 4148: ["法老王", "黑蛇王"] };
  const ID_TO_NAMES = {};
  for (const [k, v] of Object.entries(CARD_MAP)) (ID_TO_NAMES[v] ??= []).push(k);
  for (const [k, v] of Object.entries(ALIAS)) ID_TO_NAMES[k] = [...new Set([...(ID_TO_NAMES[k] || []), ...v])];
  const sl = fs.readFileSync("ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js", "utf8");
  const mn = fs.readFileSync("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", "utf8");
  const ti = fs.readFileSync("ro-survivors-frontend-2026-12-02/standalone-turtle-island.js", "utf8");
  const gwc = fs.readFileSync("ro-survivors-frontend-2026-12-02/standalone-guild-war-catalog.js", "utf8");
  const compoundOf = {};
  for (const m of gwc.matchAll(/"(\d+)":\s*\{"slot":"([^"]+)"/g)) compoundOf[Number(m[1])] = m[2];
  for (const src of [sl, mn, ti, fs.readFileSync("ro-survivors-frontend-2026-12-02/standalone-nameless-abbey.js","utf8")]) {
    for (const m of src.matchAll(/\b(?:de|define)\((\d+),\s*"[^"]+",\s*"([^"]+)"/g)) compoundOf[Number(m[1])] = m[2];
    for (const m of src.matchAll(/\bid:(\d+),[^}]{0,220}?\bcompound:"([^"]+)"/g)) compoundOf[Number(m[1])] = m[2];
    for (const m of src.matchAll(/\bcompound:"([^"]+)"[^}]{0,220}?\bid:(\d+)/g)) compoundOf[Number(m[2])] = m[1];
  }
  const SLOT_COMP = { weapon: "weapon", shield: "shield", head_top: "headgear", head_mid: "headgear", head_low: "headgear", armor: "armor", garment: "garment", shoes: "shoes", acc1: "accessory", acc2: "accessory" };
  for (const lj of LOADOUT_JOBS) {
    const bj = jobs.find(x => x.id === lj.id);
    const rj = RAID_BUILDS.abyss_03.jobs[lj.id];
    for (const mode of ["clear", "boss", "raid"]) {
      const src = mode === "raid" ? rj : bj[mode];
      const g = lj.modes[mode].gear;
      const wMatch = src.weapon.match(/#(\d+)/);
      if (wMatch) assert.ok(g.weapon.includes(Number(wMatch[1])), `${lj.id}.${mode} weapon #${wMatch[1]} not in ${JSON.stringify(g.weapon)}`);
      for (const wid of g.weapon) assert.ok(![1969, 1614, 1814, 1369].includes(wid), `${lj.id}.${mode} uses non-existent upstream weapon #${wid}`);
      const hHead = (src.head || "").split("｜")[0];
      for (const hid of [...hHead.matchAll(/#(\d+)/g)].map(m => Number(m[1]))) {
        const allH = [...g.head_top, ...g.head_mid, ...g.head_low];
        assert.ok(allH.includes(hid), `${lj.id}.${mode} head #${hid} not in ${JSON.stringify(allH)}`);
      }
      const c = lj.modes[mode].cards;
      const headCards = [...src.head.split("｜").at(-1).matchAll(/\(#(\d+)\)\s*×(\d+)/g)]
        .flatMap(match => Array(Number(match[2])).fill(Number(match[1])));
      assert.equal(headCards.length, 6, `${lj.id}.${mode} guide headgear sockets`);
      assert.deepEqual([...c.head_top, ...c.head_mid, ...c.head_low], headCards, `${lj.id}.${mode} NPC headgear counts`);
      for (const [slotName, ids] of Object.entries(c)) {
        const expectedComp = slotName === "shield" && ids.length === 4 ? "weapon" : SLOT_COMP[slotName];
        for (const cid of ids) {
          assert.equal(compoundOf[cid], expectedComp, `${lj.id}.${mode}.${slotName} card #${cid} has compound=${compoundOf[cid]}, expected ${expectedComp}`);
        }
      }
      assert.ok([...c.acc1, ...c.acc2].includes(4144), `${lj.id}.${mode} missing mandatory Osiris #4144 in accessory cards`);
      for (const [slotName, text, ids] of [
        ["weapon", src.weapon, c.weapon],
        ["shield", src.shield, c.shield],
        ["head", src.head, [...c.head_top, ...c.head_mid, ...c.head_low]],
        ["armor", src.armor, [...c.armor, ...c.garment, ...c.shoes]],
        ["acc", src.acc, [...c.acc1, ...c.acc2]],
      ]) {
        for (const cid of [...new Set(ids)]) {
          const names = ID_TO_NAMES[cid] || [];
          const replacedSwordfish = (cid === 4225 || cid === 4331) && slotName === "acc";
          assert.ok(replacedSwordfish || text.includes("#" + cid) || names.some(n => text.includes(n)),
            `${lj.id}.${mode}.${slotName} card #${cid} (${names[0] || "?"}) not in builds.html`);
        }
      }
    }
  }
});

test("syncSquadConfig preserves enabled and count while updating stance and 4 members", () => {
  const sq = {
    selfStance: true,
    members: [
      { job: "high_priest", role: "heal", stance: false },
      { job: "sniper", role: "strike", stance: false },
      { job: "sniper", role: "strike", stance: false },
      { job: "gypsy", role: "aid", stance: false },
    ],
  };
  const disabled = syncSquadConfig(null, sq);
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.count, 1);
  assert.equal(disabled.stance, true);
  assert.equal(disabled.members.length, 4);

  const keptCount = syncSquadConfig({ enabled: true, count: 3, stance: false, members: [] }, sq);
  assert.equal(keptCount.enabled, true);
  assert.equal(keptCount.count, 3);
  assert.equal(keptCount.stance, true);
  assert.deepEqual(keptCount.members.map(m => m.job), ["high_priest", "sniper", "sniper", "gypsy"]);
});

test("standalone-loadout-data.js squad configs stay synced with builds.html PARTY_PRESETS and tips.html JOB_SQUAD_ROWS", async () => {
  const fs = await import("node:fs");
  const builds = fs.readFileSync("ro-survivors-frontend-2026-12-02/builds.html", "utf8");
  const tips = fs.readFileSync("ro-survivors-frontend-2026-12-02/tips.html", "utf8");
  assert.ok(!/虛擬|play-tools|soloSquad/.test(tips), "tips.html must not contain private squad terms");
  const PARTY_PRESETS = eval("(" + builds.match(/const PARTY_PRESETS = (\{[\s\S]*?\n\});/)[1] + ")");
  const JOB_PARTY_KEY = eval("(" + builds.match(/const JOB_PARTY_KEY = (\{[\s\S]*?\n\});/)[1] + ")");
  const rows = eval("(" + tips.match(/const JOB_SQUAD_ROWS = (\[[\s\S]*?\]);/)[1] + ")");
  const badgeToMember = {
    "聖": { job: "paladin", role: "tank", stance: true },
    "補": { job: "high_priest", role: "heal", stance: false },
    "援": { job: "high_priest", role: "reserve", stance: false },
    "獵": { job: "sniper", role: "strike", stance: false },
    "舞": { job: "gypsy", role: "aid", stance: false },
    "巫": { job: "high_wizard", role: "strike", stance: false },
    "刺": { job: "assassin_cross", role: "strike", stance: false },
  };
  assert.equal(rows.length, 17);
  for (const r of rows) {
    const lj = LOADOUT_JOBS.find(x => x.id === r.id);
    assert.ok(lj, `missing job ${r.id}`);
    const preset = PARTY_PRESETS[JOB_PARTY_KEY[r.id]];
    assert.ok(preset, `missing PARTY_PRESETS for ${r.id}`);
    for (const mode of ["clear", "boss", "raid"]) {
      const sq = lj.modes[mode].squad;
      assert.ok(sq, `missing squad for ${r.id}.${mode}`);
      const mObj = preset[mode];
      assert.equal(r[mode], mObj.p5, `tips.html ${r.id}.${mode} out of sync with builds.html PARTY_PRESETS`);
      const expectedSelf = Boolean(preset.selfTank) && !mObj.p1.includes("單刷關坦克姿態") && !mObj.p1.includes("單刷關姿態");
      assert.equal(r.selfTankModes.includes(mode), expectedSelf, `tips.html ${r.id}.${mode} selfTank mismatch`);
      assert.equal(sq.selfStance, expectedSelf, `${r.id}.${mode} selfStance mismatch`);
      const expectedMembers = [...mObj.p5].map(ch => badgeToMember[ch]);
      assert.deepEqual(sq.members, expectedMembers, `${r.id}.${mode} members mismatch vs builds.html`);
      const tankCount = (sq.selfStance ? 1 : 0) + sq.members.filter(m => m.stance).length;
      assert.ok(tankCount <= 1, `${r.id}.${mode} must have at most 1 tank stance`);
    }
  }
});

test("all published skill slots, NPC gear and training resume use the same IDs",async()=>{
  const {syncTraining}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const {z4:resume}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const values=new Map();
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const old=globalThis.localStorage;
  globalThis.localStorage=storage;
  try{
    for(const job of LOADOUT_JOBS)for(const [mode,spec] of Object.entries(job.modes)){
      values.clear();
      assert.equal(new Set(spec.skillIds).size,spec.skillIds.length);assert.ok(spec.skillIds.length>=1&&spec.skillIds.length<=5);
      assert.ok(spec.skillIds.includes(spec.skill));
      assert.ok(!spec.skillIds.includes("beast_strafe"));
      const id="hero",key="leiji.plan.v1.hero";
      const prev={profiles:{lake:{distance:"auto"}},rounds:200};
      storage.setItem(key,JSON.stringify(prev));
      const report={rounds:155,sales:15500,cost:1550};
      const saved={stage:"lake",leiji:{version:1,id,difficulty:{easy:1},round:156,report,
        plan:{stage:"lake",rounds:200,targets:[],skills:["old"],byStage:{lake:{chest:"slot"}}}}};
      assert.ok(Array.isArray(spec.gearSkills) && spec.gearSkills.length > 0, `${job.id}.${mode} missing website skill affixes`);
      assert.ok(spec.gearSkills.includes(spec.gearSkill), `${job.id}.${mode} primary gear skill is not allowed`);
      const fixture=matchingGear(job,mode);
      for (const candidate of fixture.inventory) {const skill=candidate.uid==="valid-weapon"?spec.weaponSkills.at(-1):spec.gearSkills.at(-1);candidate.affixes=[skill==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill,value:.2},{stat:"cd",value:.04}];}
      const item=fixture.inventory.find(candidate=>candidate.uid==="valid-weapon");
      item.jewels=["original"];
      const hero={id,job:job.baseJob,inventory:fixture.inventory,cards:{},talents:{},level:99,jobLevel:70};
      const ctx={storage,hero,isOwner:true,...(job.id==="assassin_cross"&&mode==="raid"?{raidVariant:0,confirmedHands:0,raidWeapon:"katar"}:{}),itemsRegistry:fixture.itemsRegistry,cardsRegistry:mode==="raid"?raidAccessoryFixture(job,fixture.inventory):{},
        talentsRegistry:{},lineage:()=>[job.baseJob],specializationLimit:()=>2,talentSelection:()=>[],
        activeAdvancedTalents:()=>new Set(),validateTalents:()=>({}),unequipHolder:()=>null,
        equipItem:(h,k,s)=>h.equipped[s]=k,loadoutJeweler,readAccount:()=>({jewels:{},dust:100,kafra:1000}),saveCharacterWithStash(){},
        jewelHoles:()=>1,skillJewels:{lookup:k=>k==="beast_strafing"?{dmg:true}:null},cardName:String};
      const result=applyBuiltInLoadout(ctx,job,mode,hero);
      assert.equal(result.syncFailed,false);
      const expected = recommendedJewelsForSlot(result.flow,mode,"weapon",ctx.skillJewels,spec.weaponSkills.at(-1))[0] || "original";
      assert.equal(hero.inventory.find(x=>x.uid===item.uid).jewels[0],expected,job.id+"/"+mode);
      const rec=JSON.parse(storage.getItem("leiji.loadout.v1.hero"));
      assert.deepEqual(resume(id,saved).plan.skills,["old"]);
      syncTraining(storage,id,{...rec,focus:rec.skill,strategy:mode==="clear"?"crowd":"boss"},spec.squad);
      const current=JSON.parse(storage.getItem(key));
      assert.deepEqual(current.profiles.lake.skills,spec.skillIds);
      const next=resume(id,saved);
      assert.equal(next.round,156);assert.deepEqual(next.report,report);
      assert.equal(next.plan.byStage.lake.chest,"slot");
      assert.equal(next.plan.byStage.lake.focus,spec.skill);
      assert.equal(next.plan.deity,spec.deity);
      assert.deepEqual(next.plan.skills,spec.skillIds);
      next.plan.skills=["manual"];
      assert.deepEqual(resume(id,{stage:"lake",leiji:next}).plan.skills,["manual"]);
    }
  }finally{if(old===undefined)delete globalThis.localStorage;else globalThis.localStorage=old}
});

test("squad-only custom presets preserve manual skills and team size",async()=>{
  const {syncTraining}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const plan="leiji.plan.v1.hero",key="ro.custom.tools.v1.squad.hero";
  const state=new Map([[plan,'{"skills":["manual"]}'],[key,'{"enabled":true,"count":3}']]);
  const storage={getItem:k=>state.get(k),setItem:(k,v)=>state.set(k,v)};
  syncTraining(storage,"hero",{},{selfStance:true,members:[{job:"priest",role:"heal"}]});
  assert.equal(state.get(plan),'{"skills":["manual"]}');
  const squad=JSON.parse(state.get(key));
  assert.equal(squad.count,3);
  assert.equal(squad.stance,true);
  assert.equal(squad.members[0].job,"priest");
});

test("opening loadouts never moves or overwrites legacy preset slots, even without a migration flag",()=>{
  const one={name:"打王",equipped:{weapon:{uid:"keep"}}},two={name:"自定義組合 2",talents:{x:2}};
  for(const slots of [[one],[one,null],[null,two],[one,two],[one,two,null,one]]){
    for(const useAccount of [true,false]){
      const saved={lord_knight:structuredClone(slots)};
      let writes=0;
      const ctx={keyFor:k=>k,storage:{getItem:k=>k==="ro-survivors.loadout-custom.v1"?JSON.stringify(saved):null,
        setItem(){writes++}},readAccount:()=>useAccount?{customLoadouts:saved}:{},writeAccount(){writes++}};
      const data=readCustomStore(ctx);
      assert.deepEqual(data.lord_knight,slots);
      data.lord_knight[0]=null;
      assert.deepEqual(saved.lord_knight,slots);assert.equal(writes,0);
    }
  }
});


test("pet recommendations follow the published flow guidance and mark owned choices", () => {
  const job={petGuide:{clear:"Poring for clear",boss:"Maya for boss"}};
  const pets=[{id:"poring"},{id:"maya"},{id:"garm"}];
  const clear=recommendedPetsForMode(job,"clear",pets,{poring:{intimacy:1000}},id=>({poring:"Poring",maya:"Maya",garm:"Garm"}[id]));
  assert.equal(clear.text,"Poring for clear");
  assert.equal(clear.source,"攻略清圖／跑圖推薦");
  assert.equal(clear.pets[0].id,"poring");
  assert.equal(clear.pets[0].owned,true);
  const boss=recommendedPetsForMode(job,"boss",pets,{},id=>({poring:"Poring",maya:"Maya",garm:"Garm"}[id]));
  assert.equal(boss.pets[0].owned,false);
  assert.equal(boss.source,"攻略打王推薦（同職業通用說明）");
  assert.equal(boss.budget,"");
});

test("recommended pet switching requires an owned catalog pet and can restore the previous selection", () => {
  const target={id:"isolated",pet:"poring"};
  const account={pets:{poring:{intimacy:950},maya:{intimacy:800}}};
  const ctx={petCatalog:[{id:"poring"},{id:"maya"}],readPets:()=>account,applyPet:(character,id)=>{character.pet=id;return true}};
  assert.equal(applyRecommendedPet(ctx,target,"maya"),true);
  assert.equal(target.pet,"maya");
  assert.equal(applyRecommendedPet(ctx,target,"missing"),false);
  assert.equal(target.pet,"maya");
  assert.equal(applyRecommendedPet({...ctx,readPets:()=>({pets:{}})},target,"poring"),false);
  assert.equal(target.pet,"maya");
  assert.equal(applyRecommendedPet(ctx,target,"poring"),true);
  assert.equal(target.pet,"poring");
});


test("same-job pet guidance distinguishes clear and boss categories without claiming four independent guide rows", () => {
  const sniper=LOADOUT_JOBS.find(job=>job.id==="sniper");
  assert.notEqual(sniper.petGuide.clear,sniper.petGuide.boss);
  assert.match(sniper.petGuide.clear,/黑蛇王|卡崙寶寶/);
  assert.match(sniper.petGuide.boss,/哥布靈首領/);
});


test("pet rankings use real effect text and change with mode needs", () => {
  const job={id:"sniper",petGuide:{clear:"Poring / Maya",boss:"Poring / Maya"},modes:{raid:{squad:{selfStance:true}}}};
  const catalog=[{id:"poring"},{id:"maya"}];
  const effects={poring:["+4% damage","+3% move speed"],maya:["+8% HP","+3 armor","+8 HP/s"]};
  const args=(mode)=>recommendedPetsForMode(job,mode,catalog,{poring:{},maya:{}},id=>({poring:"Poring",maya:"Maya"}[id]),id=>effects[id]);
  assert.equal(args("clear").pets[0].id,"poring");
  assert.match(args("clear").pets[0].reason,/移動效率/);
  assert.equal(args("raid").pets[0].id,"maya");
  assert.match(args("raid").pets[0].reason,/生存／續航/);
});

test("one custom slot remains available and recents stay bounded and replayable", () => {
  assert.equal(visibleCustomSlotCount([]),1);
  assert.equal(visibleCustomSlotCount([{equipped:{weapon:{}}},{equipped:{armor:{}}}]),1);
  assert.equal(visibleCustomSlotCount(Array.from({length:8},()=>null)),1);
  const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)},ctx={storage};
  for(let i=0;i<10;i++)rememberRecentLoadout(ctx,{kind:"apply-builtin",job:"sniper",mode:`mode${i}`,label:`Preset ${i}`,at:i});
  assert.equal(readRecentLoadouts(ctx).length,8);
  assert.equal(readRecentLoadouts(ctx)[0].label,"Preset 9");
  rememberRecentLoadout(ctx,{kind:"apply-builtin",job:"sniper",mode:"mode9",label:"Preset 9 updated",at:11});
  assert.equal(readRecentLoadouts(ctx)[0].label,"Preset 9 updated");
  rememberRecentLoadout(ctx,{kind:"apply-custom",job:"sniper",slot:0,label:"Visible custom",at:12});
  rememberRecentLoadout(ctx,{kind:"apply-custom",job:"sniper",slot:1,label:"Hidden custom",at:13});
  assert.ok(readRecentLoadouts(ctx).some(x=>x.label==="Visible custom"));
  assert.ok(!readRecentLoadouts(ctx).some(x=>x.label==="Hidden custom"));
});


test("loadout source status fingerprint tracks the exact published builds.html", async () => {
  const fs=await import("node:fs");
  const crypto=await import("node:crypto");
  assert.equal(LOADOUT_SOURCE.page,"builds.html");
  assert.equal(LOADOUT_SOURCE.jobs,17);
  assert.equal(LOADOUT_SOURCE.modesPerJob,3);
  assert.equal(LOADOUT_SOURCE.sha256,crypto.createHash("sha256").update(fs.readFileSync("ro-survivors-frontend-2026-12-02/builds.html","utf8").replace(/\r\n/g,"\n")).digest("hex").slice(0,16));
});

test("Soul linker uses a legal rod in all four guides and equips one Time Holder per flow", () => {
  const job = LOADOUT_JOBS.find(j => j.id === "soul_linker");
  for (const mode of ["clear","boss","raid"]) {
    assert.deepEqual(job.modes[mode].gear.weapon,[1648]);
    assert.equal(job.modes[mode].cards.weapon.filter(id=>id===4625).length,1);
  }
});

test("a shield conflict cancels the full outfit without replacing the current weapon", () => {
  const job = LOADOUT_JOBS.find(j=>j.id==="soul_linker");
  const spec = job.modes.clear;
  const fixture = matchingGear(job,"clear");
  const validAffix = [{stat:"skill",skill:spec.gearSkill,value:.2},{stat:"cd",value:.04}];
  const hero = {id:"linker",job:job.baseJob,jobLevel:100,equipped:{weapon:"old"},cards:{},talents:{},
    inventory:[...fixture.inventory.filter(item=>item.uid!=="valid-weapon"),...[
      {uid:"book",itemId:1557,refine:99},{uid:"old",itemId:1601,refine:1},{uid:"rod",itemId:1613,refine:10},{uid:"shield",itemId:2115,refine:5},
    ].map(item=>({...item,tier:4,quality:5,cards:[],affixes:validAffix}))]};
  const ctx = {hero,itemsRegistry:{...fixture.itemsRegistry,1557:{slot:"weapon"},1601:{slot:"weapon"},1613:{slot:"weapon"},2115:{slot:"shield"}},
    storage:{setItem(){},getItem(){return null}},cardsRegistry:{},talentsRegistry:{},unequipHolder:()=>false,
    equipItem(h,uid,slot){
      if(uid==="book")return false;
      if(slot==="shield")delete h.equipped.weapon;
      h.equipped[slot]=uid;
      return true;
    },
    readAccount:()=>({jewels:{}}),jewelHoles:()=>0,saveCharacterWithStash(){},
    lineage:()=>[hero.job],specializationLimit:()=>2,validateTalents:()=>({}),
    talentSelection:()=>[],activeAdvancedTalents:()=>new Set()};
  assert.throws(()=>applyBuiltInLoadout(ctx,job,"clear",hero),/盾牌/);
  assert.deepEqual(hero.equipped,{weapon:"old"});
});

test("no legal weapon cancels before changing equipment, stock, talents or training", () => {
  const job=LOADOUT_JOBS.find(j=>j.id==="soul_linker");
  for(const equipped of [{weapon:"old"},{}]){
    const target={equipped,inventory:[{uid:"old",itemId:1557,cards:[4121]}],cards:{},talents:{keep:1}};
    const before=structuredClone(target);
    const ctx={itemsRegistry:{1557:{slot:"weapon"}},unequipHolder:()=>false,equipItem:()=>false,
      storage:{setItem:()=>assert.fail()},saveCharacterWithStash:()=>assert.fail()};
    assert.throws(()=>applyBuiltInLoadout(ctx,job,"clear",target),/取消換裝/);
    assert.throws(()=>applyCustomLoadout(ctx,job,{equipped:{weapon:{uid:"old",itemId:1557}}},target),/取消換裝/);
    assert.deepEqual(target,before);
  }
});

test("boss armor, twin accessories and Gypsy mastery follow the guide",()=>{
  const nightmare = LOADOUT_JOBS.filter(j=>j.modes.boss.gear.armor[0]===2367);
  assert.equal(nightmare.length,17);
  for(const id of ["high_wizard","professor","high_priest","soul_linker"]) assert.deepEqual(LOADOUT_JOBS.find(j=>j.id===id).modes.clear.cards.armor,[4419,4419],id);
  assert.deepEqual(LOADOUT_JOBS.find(j=>j.id==="creator").modes.clear.cards.armor,[4419,4047]);
  for(const job of nightmare) assert.deepEqual(job.modes.boss.cards.armor,["high_priest","high_wizard","professor","creator","soul_linker"].includes(job.id)?[4299,4419]:job.id==="lord_knight"?[4299,4419]:job.id==="paladin"?[4299,4216]:[4299,4166],job.id);
  for(const [mode,spec] of Object.entries(LOADOUT_JOBS.find(j=>j.id==="paladin").modes)){
    assert.deepEqual([spec.gear.acc1,spec.gear.acc2],[[mode==="boss"?2678:2679],[2679]]);
  }
  const targets={
  "lord_knight/boss": {
    "armor": 2367
  },
  "paladin/boss": {
    "armor": 2367,
    "garment": 2507,
    "acc1": 2678
  },
  "high_priest/boss": {
    "armor": 2367
  },
  "high_wizard/clear": {
    "head_mid": 2212
  },
  "high_priest/clear": {
    "head_mid": 2212
  },
  "soul_linker/clear": {
    "head_mid": 2212
  },
  "lord_knight/raid": {
    "shield": 2110
  },
  "paladin/raid": {
    "shield": 2110
  },
  "high_wizard/raid": {
    "shield": 2110
  },
  "professor/raid": {
    "shield": 2110
  },
  "gypsy/raid": {
    "shield": 2110
  },
  "high_priest/raid": {
    "shield": 2110
  },
  "champion/raid": {
    "shield": 2110
  },
  "stalker/raid": {
    "shield": 2110
  },
  "creator/raid": {
    "shield": 2110
  },
  "star_gladiator/raid": {
    "shield": 2110
  },
  "soul_linker/raid": {
    "shield": 2110
  }
};
  for(const [key,slots] of Object.entries(targets)){
    const [id,mode]=key.split("/");
    const gear=LOADOUT_JOBS.find(j=>j.id===id).modes[mode].gear;
    for(const [slot,item] of Object.entries(slots)) assert.deepEqual(gear[slot],[item],key+" "+slot);
  }
  const job=LOADOUT_JOBS.find(j=>j.id==="gypsy");
  for(const mode of ["clear","raid"]){
    assert.ok(job.trees[mode].nodes.some(([b,r,c,p])=>b===0&&r===2&&c===6&&p===5));
  }
});

test("reject mismatched catalog entries before touching character or stash",async()=>{
  const {validateRecommendation}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const job=LOADOUT_JOBS.find(j=>j.id==="gypsy"), hero={job:"bard",look:{gender:"f"},talents:{}};
  const ctx={inventorySkillsFor:()=>new Set(),skillRegistry:{},advancedTalentIdsFor:()=>[],
    promoted:c=>c,lineage:()=>["archer","bard"],itemsRegistry:{},cardsRegistry:{},talentsRegistry:{}};
  const problems=validateRecommendation(ctx,job,"clear",hero);
  for(const label of ["裝備","卡片","技能","天賦"]) assert.ok(problems.some(x=>x.startsWith(label)));
  const before=structuredClone(hero);
  assert.throws(()=>applyBuiltInLoadout(ctx,job,"clear",hero),/攻略資料不符/);
  assert.deepEqual(hero,before);
});


// The same release and supply helpers service both presets and guide builds.
for (const [name, loose, dust, kafra, crafted, shortage] of [
  ["stocked",2,200,2000,0,""],
  ["empty",0,200,2000,2,""],
  ["partial",0,130,1400,1,"補齊 1 顆還缺 70 粉塵、600 卡普拉點數"],
  ["dust",0,99,2000,0,"補齊 2 顆還缺 101 粉塵"],
  ["points",0,200,999,0,"補齊 2 顆還缺 1,001 卡普拉點數"],
  ["neither",0,0,0,0,"補齊 2 顆還缺 200 粉塵、2,000 卡普拉點數"],
  ["mixed quality",1,200,2000,1,""],
]) test("retired shield returns sockets before crafting: "+name,()=>{
  let weapon={uid:"w",itemId:1477,cards:[],jewels:[]};
  let shield={uid:"s",itemId:2115,cards:[4138],jewels:["r.pierce.1","r.pierce.2"]};
  let acc={uid:"a",itemId:2679,cards:[],jewels:[]};
  const hero={id:"k",job:"knight",inventory:[weapon,shield,acc],equipped:{shield:"s"},cards:{},talents:{}};
  let account={dust,kafra,jewels:{[name==="mixed quality"?"y.pierce.haste.1":"y.pierce.haste.4"]:loose}};
  const ctx={isOwner:true,craftDust:100,craftKafra:1000,loadoutJeweler,jewelHoles:()=>2,
    readAccount:()=>account,saveCharacterWithStash:(_,next)=>{account=next},
    unequipHolder:()=>null,equipItem:(h,id,slot)=>{h.equipped[slot]=id},
    unsocketCard(h,id,i){assert.equal(id,"s");const it=h.inventory.find(x=>x.uid===id);h.cards[it.cards[i]]=1;it.cards[i]=null},
    talentSelection:()=>[],activeAdvancedTalents:()=>new Set(),validateTalents:()=>({}),storage:{}};
  const preset={equipped:{weapon,acc1:acc},jewels:{w:["r.pierce.1","r.pierce.2"],a:["y.pierce.haste.4","y.pierce.haste.4"]}};
  if(loose+crafted<2){
    const before=structuredClone(hero),stock=structuredClone(account);
    assert.throws(()=>applyCustomLoadout(ctx,LOADOUT_JOBS[0],preset,hero),/y.pierce.haste.4/);
    assert.deepEqual(hero,before);assert.deepEqual(account,stock);return;
  }
  for(let i=0;i<2;i++){
    const result=applyCustomLoadout(ctx,LOADOUT_JOBS[0],preset,hero);
    weapon=hero.inventory.find(x=>x.uid==="w");shield=hero.inventory.find(x=>x.uid==="s");acc=hero.inventory.find(x=>x.uid==="a");
    assert.equal(result.materialShortage,"");
    assert.deepEqual(shield.cards,[null]);
    assert.deepEqual(shield.jewels,[null,null]);
    assert.deepEqual(hero.cards,{4138:1});
    assert.deepEqual([...weapon.jewels].sort(),["r.pierce.1","r.pierce.2"]);
    assert.equal(acc.jewels.filter(Boolean).length,loose+crafted);
    assert.equal(account.dust,dust-(name==="mixed quality"?2:crafted)*100);
    assert.equal(account.kafra,kafra-(name==="mixed quality"?2:crafted)*1000);
    assert.equal(hero.inventory.length,3);
  }
});

import {createSkillJewelCatalog} from "../ro-survivors-frontend-2026-12-02/standalone-skill-jewels.js";
import {trackAbyssWarning,z9 as moveGun,z7 as pickGun} from "../ro-survivors-frontend-2026-12-02/ui-session.js";

test("Gunslinger jewels use native aspects and are job restricted",()=>{
  const skill=aspects=>({create:()=>({aspects:()=>aspects})});
  const skills={tracking:skill(["cd","dmg"]),desperado:skill(["area","dmg","cd"])};
  const catalog=createSkillJewelCatalog({firstJobs:{},secondJobs:[],talents:{},skills,jobLine:id=>[id]});
  const hero={job:"gunslinger"};
  for(const what of Object.keys(skills)){
    assert.ok(catalog.canCraft(hero,{color:"r",what}));
    assert.ok(catalog.canUse(hero,{color:"y",what,util:"haste"}));
    assert.ok(!catalog.canUse({job:"ninja"},{color:"r",what}));
    assert.equal(catalog.canCraft(hero,{color:"y",what,util:"area"}),what==="desperado");
    assert.equal(catalog.official.canCraft(hero,{color:"r",what}),false);
  }
  const spec=LOADOUT_JOBS.find(j=>j.id==="gunslinger").modes.raid;
  for(const slot of ["weapon","acc1","acc2"])
    assert.deepEqual(recommendedJewelsForSlot(spec,"raid",slot,catalog),["g.dex.4","g.dex.4"]);
  assert.deepEqual(spec.cards.weapon,[4147,4305,4626,4137]);
  for (const slot of ["armor","garment","shoes"])
    assert.deepEqual(recommendedJewelsForSlot(spec,"raid",slot,catalog),["b.dr.4","b.hp.4"]);
  assert.deepEqual(recommendedJewelsForSlot(spec,"raid","head_mid",catalog),["o.critDmg.4","o.critDmg.4"]);
});
test("Gunslinger raid resolves equally refined duplicate gear to Tracking without requiring it",()=>{
  const job=LOADOUT_JOBS.find(j=>j.id==="gunslinger");
  for(const both of [true,false]){
    const {inventory,itemsRegistry}=matchingGear(job,"raid");
    const backup=structuredClone(inventory[0]);
    backup.uid="backup";backup.affixes[0].skill="desperado";
    if(!both)inventory.shift();
    inventory.unshift(backup);
    const hero={id:"gun",job:"gunslinger",inventory,cards:{},talents:{},level:99,jobLevel:100,equipped:{}};
    const ctx={hero,itemsRegistry,cardsRegistry:raidAccessoryFixture(job,inventory),talentsRegistry:{},lineage:()=>[job.baseJob],
      specializationLimit:()=>2,talentSelection:()=>[],activeAdvancedTalents:()=>new Set(),
      validateTalents:()=>({}),unequipHolder:()=>null,equipItem:(h,k,s)=>h.equipped[s]=k,
      readAccount:()=>({jewels:{}}),saveCharacterWithStash(){},jewelHoles:()=>0,cardName:String};
    applyBuiltInLoadout(ctx,job,"raid",hero);
    assert.equal(hero.equipped.weapon,both?"valid-weapon":"backup");
  }
});
test("Tracking stays primary and ranged follow-up never changes the saved plan",()=>{
  const skills=Object.freeze(["tracking","desperado","spread_attack","triple_action","ground_drift"]);
  const plan=Object.freeze({focus:"tracking",strategy:"boss",skills});
  const g={_m7Q:{plan},slots:skills,maxSkills:5,perksLeft:{reroll:0,focus:0},raid:{state:{floor:2}}};
  const rows=skills.map(id=>({id}));
  assert.equal(pickGun(g,rows).id,"tracking");
  assert.equal(pickGun(g,rows.slice(1)).id,"triple_action");
  delete g.raid;
  assert.equal(pickGun(g,rows.slice(1)).id,"desperado");
});
test("Detardeurus gunner steps out of a visible lane until it expires",()=>{
  const boss={x:250,y:0,hp:400,def:{id:"detale",boss:"mvp"}};
  const game={time:1,player:{x:0,y:0},hp:100,stats:{maxHp:100},soloSquad:{members:[{hp:100}]},
    _m7Q:{plan:{strategy:"boss",focus:"tracking"}},raid:{boss,state:{floor:2,time:1,shield:0,stun:0}}};
  trackAbyssWarning(game,boss,{width:45},1,(shape,x,y)=>Math.abs(y)<shape.width);
  assert.ok(Math.abs(moveGun(game)[1])>.5);
  game.time=2.1;
  assert.ok(Math.abs(moveGun(game)[1])<.01);
});

test("guide exclusions stay out of affixes without removing Leiji buffs", () => {
  const spec = LOADOUT_JOBS.find(j => j.id === "clown").modes.boss;
  assert.equal(spec.skillIds[3], "drum_battlefield");
  assert.ok(!spec.gearSkills.includes("drum_battlefield"));
  assert.ok(spec.gearSkills.includes("arrow_vulcan"));
});

test("extended job recommendations retain craftable attack and utility recipes", () => {
  const jobs = ["ninja", "gunslinger", "star_gladiator"];
  const ids = ["huuma","kunai","shuriken","lightning_strike","tracking","desperado",
    "spread_attack","triple_action","tornado_kick","heel_drop"];
  const attack = {create: () => ({aspects: () => ["dmg","cd"]})};
  const catalog = createSkillJewelCatalog({
    firstJobs:{},secondJobs:[],talents:{},skills:Object.fromEntries(ids.map(id => [id,attack])),
    jobLine: job => job === "star_gladiator" ? ["taekwon",job] : [job],
  });
  for (const entry of LOADOUT_JOBS.filter(j => jobs.includes(j.id))) {
    for (const spec of Object.values(entry.modes)) {
      for (const what of spec.gearSkills) {
        // Five-shot has a legal gear affix but no red/yellow recipe in this catalog.
        if (entry.id === "gunslinger" && what === "rapid_shower") {
          assert.equal(spec,entry.modes.boss);
          for (const slot of ["weapon","acc1","acc2"]) {
            assert.deepEqual(recommendedJewelsForSlot(spec,"boss",slot,catalog,what),["g.dex.4","g.dex.4"]);
          }
          continue;
        }
        if (entry.id === "star_gladiator" && ["warmth_sun","solar_burst","falling_star"].includes(what)) continue;
        const hero = {job:entry.baseJob};
        assert.ok(catalog.canCraft(hero,{color:"r",what}),what);
        assert.ok(catalog.canCraft(hero,{color:"y",what,util:"haste"}),what);
        assert.ok(!catalog.canCraft({job:"mage"},{color:"r",what}),what);
      }
    }
  }
});

test("T4 recommendations keep weapon alternatives separate from armor and active slots", () => {
  const modes = job => LOADOUT_JOBS.find(j => j.id === job).modes;
  assert.deepEqual(modes("gunslinger").boss.weaponSkills, ["rapid_shower","tracking","triple_action","spread_attack"]);
  assert.deepEqual(modes("gunslinger").boss.gearSkills, ["rapid_shower","tracking"]);
  assert.deepEqual(modes("ninja").raid.weaponSkills, ["lightning_strike"]);
  assert.deepEqual(modes("ninja").raid.gearSkills, ["lightning_strike"]);
  for(const [id,order] of [["gunslinger",["spread_attack","tracking","desperado"]],["soul_linker",["estin","esma","estun"]]]){
    assert.deepEqual(modes(id).raid.gearSkills,order);
    assert.deepEqual(modes(id).raid.weaponSkills,order);
  }
  assert.deepEqual(modes("creator").clear.weaponSkills, ["acid_terror"]);
  assert.deepEqual(modes("high_wizard").raid.gearSkills, ["meteor_storm","storm_gust"]);
  const smith = modes("whitesmith").clear;
  assert.deepEqual(smith.gearSkills, ["basic","axe_tornado"]);
  assert.ok(smith.skillIds.includes("axe_tornado"));
  assert.deepEqual(recommendedJewelsForSlot(smith,"clear","weapon",{lookup:id=>({dmg:id==="advanced_cart_termination"})}),
    ["r.advanced_cart_termination.4","r.advanced_cart_termination.4"]);
});

test("Managed flow recommendations never craft the ten custom-only skill recipes", () => {
  const custom = new Set(["huuma","kunai","shuriken","lightning_strike","tracking",
    "desperado","spread_attack","triple_action","tornado_kick","heel_drop"]);
  const catalog = {lookup: () => ({dmg:true,utils:["haste","area"]})};
  let count = 0;
  for (const job of LOADOUT_JOBS) for (const [mode,spec] of Object.entries(job.modes)) {
    count++;
    for (const [slot,cards] of Object.entries(spec.cards)) {
      if (!cards.length) continue;
      const choices = slot==="weapon" ? spec.weaponSkills : spec.gearSkills;
      for (const affix of [undefined, ...choices]) {
        const pair = recommendedJewelsForSlot(spec,mode,slot,catalog,affix);
        assert.equal(pair.length,2,job.id+"/"+mode+"/"+slot);
        for (const key of pair) {
          assert.ok(!custom.has(key.split(".")[1]));
          if(/^[ry]\./.test(key))assert.equal(key.split(".")[1],spec.skill);
        }
      }
    }
  }
  assert.equal(count,51);
});

test("wizard weapons follow the skill and raid presets",()=>{
  const modes=LOADOUT_JOBS.find(j=>j.id==="high_wizard").modes;
  assert.deepEqual(modes.clear.cards.weapon,[4147,4147,4147,4625]);
  assert.deepEqual(modes.raid.cards.weapon,[4147,4147,4147,4625]);
});

test("card update compatibility across the staged builds",async()=>{
  const {indexCardUpdates}=await import(process.env.RO_STAGED_GAME
    ? pathToFileURL(process.env.RO_STAGED_GAME+"/standalone-loadout-manager.js").href
    : "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const card=(id,compound,group)=>({id,compound,bonuses:[{group:{id:group,value:.03}}]});
  const data=[card(999001,"headgear",1),card(999002,"headgear",42),card(999003,"accessory",7),
    card(999004,"headgear",999),{...card(999005,"shoes",1),uniquePerCharacter:true},card(4225,"accessory",1)];
  const scan=indexCardUpdates(Object.fromEntries(data.map(c=>[c.id,c])),LOADOUT_JOBS);
  assert.equal(scan.profiles.size,51);
  assert.deepEqual(scan.review,[999002,999004,999005]);
  for(const slots of scan.profiles.values()){
    for(const key of ["head_top","head_mid","head_low"])assert.deepEqual(slots[key],[999001]);
    assert(slots.acc1.includes(999003)&&slots.acc1.includes(4225));
    assert(!slots.shoes.includes(999005));
  }
});

test("screen upstream core card definitions against every staged loadout",async t=>{
  const root=process.env.RO_STAGED_GAME||"ro-survivors-frontend-2026-12-02";
  const {indexCardUpdates}=await import(pathToFileURL(root+"/standalone-loadout-manager.js").href);
  const entry=fs.readFileSync(root+"/guide.html","utf8").match(/import\("\.\/(build\/main-[^"]+\.js)"\)/)?.[1];
  assert(entry,"Guide bundle missing");
  const core=fs.readFileSync(root+"/"+entry,"utf8").match(/from "\.\/(soul_linker-[^"]+\.js)"/)?.[1];
  const data=fs.readFileSync(root+"/build/"+core,"utf8");
  // Only parse literal numeric bonuses. Never run upstream bundle code in the deploy job.
  const ids={damageMult:1,haste:2,speedMult:3,maxHp:4,armor:5,damageReduction:6,critChance:7,
    critMult:9,flee:10,areaMult:11,regen:16,bossUndeadMult:18,bossEliteMult:19,str:35,agi:36,vit:37,int:38,dex:39,luk:40};
  const effects=new Map();
  for(const [,fn,,stat] of data.matchAll(/([\w$]+)=\w+\(\((\w+),\w+\)=>\2\.(\w+)\+=/g)){
    if(ids[stat])effects.set(fn,ids[stat]);
  }
  const registry={};
  for(const [,id,slot,body] of data.matchAll(/\b[\w$]+\(\s*(\d+),\s*"[^"]+",\s*"(weapon|shield|headgear|armor|garment|shoes|accessory)",\s*\d+,\s*\[([^\[\]]{1,350})\]\s*\)/g)){
    const bonuses=body.split(",").map(part=>{
      const m=part.trim().match(/^([\w$]+)\((-?[.\d]+)\)$/);
      return {group:{id:effects.get(m?.[1]),value:Number(m?.[2])}};
    });
    if(bonuses.every(x=>x.group.id))registry[id]={id:Number(id),compound:slot,bonuses};
  }
  const scan=indexCardUpdates(registry,LOADOUT_JOBS);
  assert.equal(scan.profiles.size,51);
  for(const job of LOADOUT_JOBS)for(const mode of Object.keys(job.modes)){
    const profile=scan.profiles.get(job.id+"/"+mode);
    assert(profile);
    if(Object.values(profile).some(ids=>ids.length))t.diagnostic(job.id+"/"+mode+" "+JSON.stringify(profile));
  }
  t.diagnostic(Object.keys(registry).length+" literal cards screened. Full registry including event cards evaluated in game.");
});

test("MVP merchant override and awakened talent allocations",()=>{
  const tree=(id,k)=>LOADOUT_JOBS.find(j=>j.id===id).trees[k];
  const points=(id,k,b,r,c)=>tree(id,k).nodes.find(a=>a[0]===b&&a[1]===r&&a[2]===c)?.[3]||0;
  assert.equal(tree("whitesmith","boss_first").nodes.reduce((a,n)=>a+n[3],0),50);
  assert.equal(points("whitesmith","boss_first",0,1,4),1);
  assert.equal(points("whitesmith","boss_first",2,1,2),5);
  assert.equal(points("whitesmith","boss_first",2,1,3),0);
  assert.equal(points("ninja","clear",1,1,2),5);
  assert.equal(points("ninja","clear",1,1,3),3);
  assert.equal(points("ninja","clear",1,2,2),2);
  assert.equal(points("ninja","clear",1,2,3),1);
  assert.equal(points("ninja","clear",1,3,3),0);
  assert.equal(points("gunslinger","clear",2,1,2),4);
  assert.equal(points("gunslinger","clear",2,2,3),3);
  assert.equal(points("gunslinger","clear",2,4,4),0);
  assert.equal(points("gunslinger","clear",2,7,2),0);
  assert.equal(points("gunslinger","boss",0,1,3),3);
  assert.equal(points("gunslinger","boss",0,2,3),2);
  assert.equal(points("gunslinger","boss",1,3,3),1);
  assert.equal(points("gunslinger","boss",1,4,3),0);
  assert.equal(points("gunslinger","boss",1,7,2),0);
});

test("Star Gladiator first trees match their selected skills",()=>{
  for(const [id,key,b,r,c,rank] of [["star_gladiator","boss_first",1,1,3,0],["star_gladiator","boss_first",1,2,3,3],["star_gladiator","clear_first",1,1,2,0],["star_gladiator","clear_first",1,2,3,3],["star_gladiator","clear_first",1,3,3,1]]){
    const tree=LOADOUT_JOBS.find(j=>j.id===id).trees[key];
    assert.equal(tree.nodes.find(n=>n[0]===b&&n[1]===r&&n[2]===c)?.[3]??0,rank);
    assert.equal(tree.nodes.reduce((n,v)=>n+v[3],0),50);
  }
});

test("Leiji five-slot skills, focus and Lv20 deity match the selected flow", () => {
  for (const [job, mode, ids, focus] of [
  [
    "star_gladiator",
    "clear",
    [
      "warmth_sun",
      "solar_burst",
      "falling_star",
      "union",
      "sprint"
    ],
    "warmth_sun"
  ],
  [
    "star_gladiator",
    "boss",
    [
      "falling_star",
      "union",
      "heel_drop",
      "solar_burst",
      "counter_kick"
    ],
    "falling_star"
  ],
  [
    "soul_linker",
    "clear",
    [
      "estin",
      "esma",
      "estun",
      "sprint",
      "kaizel"
    ],
    "estin"
  ],
  [
    "soul_linker",
    "boss",
    [
      "esma",
      "estin",
      "estun",
      "tornado_kick",
      "counter_kick"
    ],
    "esma"
  ],
  [
    "gunslinger",
    "clear",
    [
      "desperado",
      "spread_attack",
      "triple_action",
      "tracking",
      "ground_drift"
    ],
    "desperado"
  ],
  [
    "stalker",
    "clear",
    [
      "raid",
      "advanced_preserve",
      "advanced_full_strip",
      "advanced_reject_sword",
      "hiding"
    ],
    "raid"
  ],
  [
    "stalker",
    "boss",
    [
      "back_stab",
      "advanced_strip_armor",
      "advanced_reject_sword",
      "advanced_chase_walk",
      "advanced_close_confine"
    ],
    "back_stab"
  ],
  [
    "champion",
    "boss",
    [
      "advanced_investigate",
      "advanced_palm_strike",
      "asura_strike",
      "fury",
      "advanced_zen"
    ],
    "asura_strike"
  ],
  [
    "star_gladiator",
    "raid",
    [
      "warmth_sun",
      "solar_burst",
      "falling_star",
      "union",
      "sprint"
    ],
    "warmth_sun"
  ]
]) {
    const preset = LOADOUT_JOBS.find(j => j.id === job).modes[mode];
    assert.deepEqual(preset.skillIds, ids);
    assert.equal(preset.skill, focus);
    assert.equal(preset.deity, focus);
  }
});

test("autoSwitchRecommendedPet switches to top owned mode pet, falls back to budget, and preserves current when unowned", async () => {
  const { autoSwitchRecommendedPet } = await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const job = LOADOUT_JOBS.find(j => j.id === "champion") || LOADOUT_JOBS[0];
  const petCatalog = [
    { id: "garm_baby" },
    { id: "goblin_leader" },
    { id: "maya" },
    { id: "poporing" },
    { id: "drops" },
  ];
  const names = { garm_baby: "卡崙寶寶", goblin_leader: "哥布靈首領", maya: "瑪雅", poporing: "波波利", drops: "土波利" };
  const effects = {
    garm_baby: ["+4% 移速", "+3 冷卻"],
    goblin_leader: ["+7.5% 全傷害"],
    maya: ["+3 護甲", "+8% 最大HP"],
    poporing: ["-4.5% 減傷"],
    drops: ["+6% 傷害"],
  };
  const makeCtx = (owned) => ({
    petCatalog,
    readPets: () => ({ pets: owned }),
    petName: id => names[id] || id,
    petEffects: id => effects[id] || [],
    petScore: () => 10,
    applyPet: (t, id) => { t.pet = id; return true; },
  });

  // 1. Owns clear pet -> switches automatically
  const hero1 = { id: "h1", pet: "maya" };
  const r1 = autoSwitchRecommendedPet(makeCtx({ garm_baby: { owned: true }, maya: { owned: true } }), job, "clear", hero1);
  assert.equal(r1.switched, true);
  assert.equal(hero1.pet, "garm_baby");
  assert.equal(r1.previousPet, "maya");

  // 2. Already equipped -> no redundant switch
  const r2 = autoSwitchRecommendedPet(makeCtx({ garm_baby: { owned: true } }), job, "clear", hero1);
  assert.equal(r2.switched, false);
  assert.equal(r2.already, true);

  // 3. Owns none of the recommended pets -> keeps current pet safely
  const hero3 = { id: "h3", pet: "custom_pet" };
  const r3 = autoSwitchRecommendedPet(makeCtx({}), job, "boss", hero3);
  assert.equal(r3.switched, false);
  assert.equal(r3.reason, "unowned");
  assert.equal(hero3.pet, "custom_pet");
});

test("T4 priorities keep raid independent and preserve fallback order", () => {
  for (const [id, mode, order] of [
    ["whitesmith","clear",["basic","axe_tornado"]],
    ["whitesmith","raid",["basic","axe_tornado"]],
    ["soul_linker","clear",["estin","esma"]],
    ["star_gladiator","raid",["falling_star","warmth_sun"]]
  ]) {
    const spec = LOADOUT_JOBS.find(j => j.id === id).modes[mode];
    assert.deepEqual(spec.weaponSkills, order);
    assert.deepEqual(spec.gearSkills, order);
    assert.equal(spec.gearSkill, order[0]);
  }
});

// Simulated histories only. No combat or live account access.
test("51 flows calibrate with matching history only and deliver each missing recommendation once", async () => {
  const {learnFlow,supplyGear}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  let checked=0;
  for(const job of LOADOUT_JOBS)for(const [mode,spec] of Object.entries(job.modes)){
    const history={n:5,key:JSON.stringify(["sample","普通",1])};
    const next=spec.skillIds.find(x=>x!==spec.skill);
    const row={job:job.id,mode,auto:true,stage:"sample",cardDifficulty:"普通",squad:1,total:100,sums:[[next,65],[spec.skill,10]]};
    const ctx={flowSkills:()=>new Map(spec.skillIds.map(id=>[id,{deity:true}])),
      skillJewels:{lookup:()=>({dmg:true,utils:["haste"]})},gearRules:{pool:()=>[...spec.skillIds,...spec.gearSkills,...spec.weaponSkills]},
      makeOwnerItem:(hero,itemId)=>({itemId}),itemsRegistry:{}};
    for(const [slot,ids] of Object.entries(spec.gear))for(const id of ids)ctx.itemsRegistry[id]={slot:slot.startsWith("acc")?"acc":slot};
    const hero={inventory:[],job:job.baseJob},account={};
    assert.equal(supplyGear(ctx,hero,spec,account).length,0);
    assert.equal(learnFlow(ctx,hero,job,mode,history,Array(5).fill({...row,squad:2})),spec);
    const locked=job.id==="assassin_cross"&&["clear"].includes(mode);
    if(locked)row.vk=1;else if(job.id==="assassin_cross"&&mode==="raid")row.vk=0;
    const learned=learnFlow(ctx,hero,job,mode,history,Array(5).fill(row));
    const expected=locked||mode==="raid"&&job.id==="soul_linker"||mode==="raid"&&!["advanced_cultivation","advanced_tarot","desperado","solar_burst","advanced_gravity","meteor_storm","advanced_marionette","advanced_cart_termination","esma","advanced_sharpshot","flaming_petals"].includes(next)?spec.skill:next;assert.equal(learned.skill,expected);assert.equal(learned.deity,expected);
    if(locked)assert.deepEqual(learned.skillIds,spec.skillIds);
    assert.equal(new Set(learned.skillIds).size,learned.skillIds.length);assert.ok(learned.skillIds.length<=5);
    ctx.isOwner=true;
    assert.ok(supplyGear(ctx,hero,learned,account).length>0);
    assert.equal(supplyGear(ctx,hero,learned,account).length,0);
    for(const item of hero.inventory){
      assert.equal(item.tier,4);assert.equal(item.quality,5);
      assert.ok(item.affixes.some(a=>a.stat==="cd"&&a.value===.04));
      assert.equal(item.affixes.at(-1).value,.2);
    }
    checked++;
  }
  assert.equal(checked,51);
});

test("Assassin Cross presets: clear uses Blood and Long-Handle Daggers + Venom Knife, Katar modes stay capped",()=>{
  const ac=LOADOUT_JOBS.find(j=>j.id==="assassin_cross");
  const clear=ac.modes.clear;
  assert.equal(clear.twoHand,false);
  assert.deepEqual(clear.gear.weapon,[1219]);
  assert.deepEqual(clear.gear.shield,[1219]);
  assert.equal(clear.cards.weapon.length,4);
  assert.equal(clear.cards.shield.length,4);
  assert.equal(clear.skill,"venom_knife");
  assert.equal(clear.deity,"venom_knife");
  assert.deepEqual(clear.cards.acc1,[4144,4331]);
  assert.deepEqual(clear.cards.acc2,[4331,4331]);
  assert.ok(ac.trees.clear_first && ac.trees.clear_first.nodes.reduce((s, n) => s + n[3], 0) === 50);
  for(const mode of ["boss","raid"]){
    const spec=ac.modes[mode];
    assert.deepEqual(spec.cards.acc1,[4144,mode==="raid"?4384:4175],mode);
    assert.deepEqual(spec.cards.acc2,mode==="raid"?[4297,4297]:[4225,4175],mode);
    for(const slot of ["head_top","head_mid","head_low"]){
      assert.deepEqual(recommendedJewelsForSlot(spec,mode,slot,{}),[mode==="raid"||slot!=="head_low"?"o.critDmg.4":"o.cd.4","o.critDmg.4"],mode+" "+slot);
    }
  }
});

test("applyBuiltInLoadout prefers non-discovery gear over higher-refine discovery gear", () => {
  const job = LOADOUT_JOBS.find(j => j.id === "assassin_cross");
  const fixture = matchingGear(job, "clear");
  const cleanShoe = fixture.inventory.find(x => x.uid === "valid-shoes");
  cleanShoe.refine = 0;
  cleanShoe.affixes = [
    { stat: "str", value: 4 }, { stat: "luk", value: 4 },
    { stat: "cd", value: 0.04 }, { stat: "armor", value: 1.6 },
    { stat: "skill", skill: "venom_knife", value: 0.2 },
  ];
  const discoveryShoe = {
    ...cleanShoe,
    uid: "old-discovery-shoes",
    refine: 10,
    cards: [null, null],
    affixes: [
      { stat: "str", value: 4 }, { stat: "luk", value: 4 },
      { stat: "cd", value: 0.04 }, { stat: "discovery", value: 0.04 },
      { stat: "skill", skill: "venom_knife", value: 0.2 },
    ],
  };
  fixture.inventory.unshift(discoveryShoe);
  const hero = { id: "sinx-disc", job: "assassin", inventory: fixture.inventory, equipped: { shoes: discoveryShoe.uid }, cards: {}, talents: {}, level: 99, jobLevel: 100 };
  const store = new Map();
  const ctx = {
    storage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
    hero, isOwner: true, itemsRegistry: fixture.itemsRegistry, cardsRegistry: {},
    talentsRegistry: {}, lineage: () => ["thief", "assassin"], specializationLimit: () => 2, talentSelection: () => [],
    activeAdvancedTalents: () => new Set(), validateTalents: () => ({}), unequipHolder: () => null,
    equipItem: (h, k, s) => { h.equipped[s] = k; }, loadoutJeweler,
    readAccount: () => ({ jewels: {}, dust: 100, kafra: 1000 }), saveCharacterWithStash() {},
    jewelHoles: () => 2, skillJewels: { lookup: () => null }, cardName: String,
  };
  applyBuiltInLoadout(ctx, job, "clear", hero);
  assert.equal(hero.equipped.shoes, cleanShoe.uid);
});
test("Scenario multipliers only order closely matched observed attacks after five samples",async()=>{
  const {flowFactor,learnFlow}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  assert.equal(flowFactor("advanced_sharpshot","boss"),1.505);
  assert.equal(flowFactor("advanced_sharpshot","clear"),5.6474);
  assert.ok(Math.abs(flowFactor("advanced_chain_crush","boss")-(5+1.8*5.9208)/6.8)<1e-9);
  assert.equal(flowFactor("basic","clear"),1);
  const job=LOADOUT_JOBS.find(j=>j.id==="professor"),mode="clear",base=job.modes[mode];
  const ctx={flowSkills:()=>new Map(base.skillIds.map(id=>[id,{deity:true}]))};
  const row={job:job.id,auto:true,stage:"map",mode,cardDifficulty:"普通",total:1000,sums:[["advanced_soul_burn",401],["heavens_drive",400]]};
  const history={key:JSON.stringify(["map","普通",1]),n:5};
  const run=n=>learnFlow(ctx,{},job,mode,history,Array(n).fill(row));
  assert.equal(run(4),base);
  assert.equal(run(5).calibration.top,"heavens_drive");
  assert.equal(run(5).calibration.share,.4);
  row.sums[0][1]=510;
  assert.equal(run(5).calibration.top,"advanced_soul_burn");
  assert.equal(run(5).deity,"advanced_soul_burn");
});
test("Phase one focus, deity and Professor boss socket presets",()=>{
  for(const [id,mode,skill] of [["paladin","clear","grand_cross"],["professor","clear","heavens_drive"],["professor","boss","advanced_soul_burn"]]){
    const spec=LOADOUT_JOBS.find(j=>j.id===id).modes[mode];
    assert.deepEqual([spec.skill,spec.deity],[skill,skill]);
    if(mode==="boss")for(const slot of ["weapon","shield","acc1","acc2"])
      assert.deepEqual(spec.testedJewels[slot],Array(2).fill(slot.startsWith("acc")?"y.advanced_soul_burn.haste.4":"r.advanced_soul_burn.4"));
  }
});

test("Stalker MVP reserves Osiris and defaults to three Heater cards",()=>{
  const {acc1,acc2}=LOADOUT_JOBS.find(j=>j.id==="stalker").modes.boss.cards;
  assert.deepEqual(acc1,[4144,4331]);
  assert.deepEqual(acc2,[4331,4331]);
});

test("applyBuiltInLoadout sockets physical wave weapon cards into dual-wield offhand dagger", () => {
  const job = LOADOUT_JOBS.find(j => j.id === "assassin_cross");
  const spec = job.modes.clear;
  assert.deepEqual(spec.cards.shield, [4305, 4626, 4137, 4137]);
  const fixture = matchingGear(job, "clear");
  fixture.itemsRegistry[1219] = { id: 1219, slot: "weapon", slots: 4, weaponType: "dagger", twoHanded: false };
  const daggers = fixture.inventory.filter(i=>i.itemId===1219);
  const [mainDagger, offDagger] = daggers;
  mainDagger.cards = [4147, 4305, 4318, 4115];
  offDagger.cards = [4305, 4305, 4140, null];
  const hero = {
    id: "h-sinx-dual",
    job: "assassin_cross",
    advancedJob: "assassin_cross",
    jobLevel: 100,
    stats: { str: 99, agi: 60, vit: 60, int: 1, dex: 1, luk: 60 },
    inventory: fixture.inventory,
    equipped: { weapon: mainDagger.uid, shield: offDagger.uid },
    cards: { 4147: 5, 4305: 5, 4140: 5, 4318: 5, 4115: 5, 4626: 5, 4137: 5 },
    talents: {},
  };
  const cardsRegistry = {
    4147: { id: 4147, compound: "weapon", uniquePerCharacter: false },
    4305: { id: 4305, compound: "weapon", uniquePerCharacter: false },
    4137: { id: 4137, compound: "weapon", uniquePerCharacter: false },
    4626: { id: 4626, compound: "weapon", uniquePerCharacter: false },
    4140: { id: 4140, compound: "weapon", uniquePerCharacter: false },
    4318: { id: 4318, compound: "weapon", uniquePerCharacter: true },
    4115: { id: 4115, compound: "weapon", uniquePerCharacter: false },
  };
  const ctx = {
    hero,
    isOwner: false,
    itemsRegistry: fixture.itemsRegistry,
    cardsRegistry,
    talentsRegistry: {},
    lineage: () => ["thief", "assassin", "assassin_cross"],
    specializationLimit: () => 2,
    talentSelection: () => [],
    activeAdvancedTalents: () => new Set(),
    validateTalents: () => ({}),
    unequipHolder: () => null,
    equipItem: (h, k, s) => { h.equipped[s] = k; },
    unsocketCard: (h, uid, idx) => {
      const it = h.inventory.find(x => x.uid === uid);
      if (it?.cards?.[idx]) { h.cards[it.cards[idx]] = (h.cards[it.cards[idx]] || 0) + 1; it.cards[idx] = null; }
    },
    socketCard: (h, uid, idx, cid) => {
      const it = h.inventory.find(x => x.uid === uid);
      if (!it || !(h.cards[cid] > 0)) return "no card";
      h.cards[cid]--;
      it.cards[idx] = cid;
      return null;
    },
    readAccount: () => ({ jewels: {}, dust: 100, kafra: 1000 }),
    saveCharacterWithStash() {},
    jewelHoles: () => 0,
    cardName: String,
  };
  applyBuiltInLoadout(ctx, job, "clear", hero);
  assert.deepEqual(hero.inventory.find(x=>x.uid===offDagger.uid).cards, [4305, 4626, 4137, 4137]);
  assert.ok(hero.inventory.find(x=>x.uid===mainDagger.uid).cards.includes(4147));
});

test("Venom Knife excludes old Katar history, preserves buffs and recommends haste in both accessories",async()=>{
 const {learnFlow,recommendedJewelsForSlot}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const job=LOADOUT_JOBS.find(j=>j.id==="assassin_cross"),base=job.modes.clear;
 const row={job:job.id,mode:"clear",stage:"ice",auto:true,cardDifficulty:"普通",total:100,sums:[["grimtooth",89],["venom_knife",10],["hiding",1]]};
 const run=rows=>learnFlow({flowSkills:()=>new Map([["grimtooth",{deity:true}]])},{},job,"clear",{n:5,key:JSON.stringify(["ice","普通",1])},rows);
 const recent={...row,vk:1};
 for(const old of [row,{...row,vk:0},{...row,activeSkills:["grimtooth","advanced_katar_mastery"]}]){
   assert.equal(run([...Array(4).fill(recent),...Array(5).fill(old)]),base);
 }
 const learned=run([...Array(5).fill(recent),...Array(5).fill(row)]);
 assert.equal(learned.calibration.samples,5);
 assert.deepEqual(learned.skillIds,base.skillIds);
 assert.equal(learned.skill,"venom_knife");assert.equal(learned.deity,"venom_knife");
 for(const slot of ["acc1","acc2"])assert.deepEqual(recommendedJewelsForSlot(learned,"clear",slot,{lookup:()=>({utils:["haste"]})}),Array(2).fill("y.venom_knife.haste.4"));
});
test("Venom orange choices cap crit, honor limited stocks and account for splash",async()=>{
 const {venomOrange}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const stock={"o.area.4":3,"o.crit.4":3,"o.critDmg.4":3};
 const pick=(critChance,critMult,items=stock)=>venomOrange({critChance,critMult,areaMult:1},items,3,false).map(g=>g.key);
 assert.deepEqual(pick(1,2),Array(3).fill("o.critDmg.4"));
 assert.deepEqual(pick(.05,3),Array(3).fill("o.crit.4"));
 assert.deepEqual(pick(.01,1.1),Array(3).fill("o.area.4"));
 assert.equal(pick(.2,1.7,{"o.area.4":1}).length,1);
});

test("Assassin raid alternate keep venom talents and independent samples",async()=>{
 const {raidChoice,raidVariant,learnFlow,recommendedJewelsForSlot}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const j=LOADOUT_JOBS.find(j=>j.id==="assassin_cross"),alt=raidVariant(j,1),h=j.raidDual.spec;
 assert.deepEqual(h.skillIds,["venom_knife","advanced_deadly_poison","enchant_poison","cloaking","hiding"]);
 assert.deepEqual(j.raidDual.tree.specs,j.trees.clear.specs);assert.deepEqual(j.raidDual.tree,j.trees.clear);
 assert.deepEqual(alt.trees.raid_first,j.trees.clear_first);
 assert.deepEqual(alt.modes.raid.cards.acc1,[4144,4384]);
 assert.equal(h.cards.weapon.concat(h.cards.shield).filter(id=>id===4626).length,1);assert.ok(h.cards.shield.includes(4137));
 assert.ok(h.cards.weapon.includes(4147));
 for(const slot of ["acc1","acc2"])assert.deepEqual(recommendedJewelsForSlot(h,"raid",slot,{}),Array(2).fill("y.venom_knife.haste.4"));
 const key=JSON.stringify(["abyss","普通",1]);
 const batch=(vk,deaths,win)=>Array.from({length:3},()=>({auto:true,job:j.id,mode:"raid",stage:"abyss",cardDifficulty:"普通",vk,deaths,win,total:100,sums:[["venom_knife",90]]}));
 const k=batch(0,1,false),v=batch(1,0,true),fail=batch(1,0,false);
 assert.equal(raidChoice(k.slice(1),key),0);assert.equal(raidChoice(k,key),1);
 assert.equal(raidChoice([...v,...k],key),1);assert.equal(raidChoice([...fail,...k],key),1);
 assert.equal(raidChoice(fail,key),0);assert.equal(raidChoice([...fail,...batch(0,0,true)],key),0);
 assert.equal(raidChoice(k,JSON.stringify(["abyss","普通",2])),1);
 assert.equal(raidChoice([],key),1);
 const {pickRaid}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const hero={id:"new"};assert.equal(pickRaid(hero,key,{storage:{getItem:()=>null}}),1);
 assert.equal(pickRaid(hero,key,{raidWeapon:"katar"}),0);assert.equal(pickRaid(hero,key,{raidWeapon:"dual"}),1);
 assert.equal(raidChoice(k.map(r=>({...r,deaths:0,revives:1})),key),1);
 assert.equal(learnFlow({}, {},alt,"raid",{n:6,key},[...v,...k]),alt.modes.raid);
 assert.equal(learnFlow({}, {},alt,"raid",{n:6,key},[...v,...v,...k]).calibration.samples,6);
});

test("51 plans score solo and active parties; MVP ignores all virtual teammates",async()=>{
 const {scoringProfile,flowFactor}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const members=["tank","heal","aid","strike"].map((role,i)=>({role,job:"j"+i,stance:!i}));
 let n=0;
 for(const job of LOADOUT_JOBS)for(const mode of Object.keys(job.modes)){
   const base=scoringProfile(mode,null);
   assert.equal(base.boss,{clear:0,boss:1,raid:.12}[mode]);
   for(let count=1;count<=5;count++){
     const config={enabled:true,count,members},score=scoringProfile(mode,config);
     if(mode==="boss"||count===1)assert.deepEqual(score,base);
     else{
       assert.equal(score.party.members.length,count-1);
       assert.ok(score.life<base.life);
       assert.ok(scoringProfile(mode,{...config,stance:true}).life>score.life);
       assert.ok(scoringProfile(mode,config,{style:"防禦",n:4,deaths:3}).life>base.life);
     }
     n++;
   }
 }
 assert.equal(n,255);
 assert.ok(scoringProfile("raid").magic>scoringProfile("clear").magic);
});
test("Learning uses exact active team, jobs and stance, keeps legacy solo and excludes unclassified parties",async()=>{
 const {scoreParty}=await import("../ro-survivors-frontend-2026-12-02/play-tools.js");
 const {cardHistory}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const party={enabled:true,count:3,members:[{job:"knight",role:"tank",stance:true},{job:"priest",role:"heal"}]};
 const key=scoreParty(party).key;
 assert.equal(key,scoreParty({...party,members:party.members.slice().reverse()}).key);
 const prev=globalThis.localStorage;
 const row={auto:true,job:"sniper",mode:"raid",stage:"abyss",cardDifficulty:"普通",squad:3,win:true,deaths:0};
 const rows=[{...row,party:key},row,{...row,squad:1},{...row,party:key,mode:"hybrid"},{...row,party:key,mode:"boss"}];
 globalThis.localStorage={getItem:k=>k.endsWith("combat.t")?JSON.stringify(rows):null};
 try{
   const events=(scoringParty,mode="raid")=>cardHistory({scoringParty},{id:"t"},"sniper",mode);
   assert.equal(events(party)[0].n,1);
   assert.equal(events(null)[0].n,1);
   for(const change of [{job:"monk"},{role:"aid"},{stance:true}]){
     assert.equal(events({...party,members:[party.members[0],{...party.members[1],...change}]}).length,0);
   }
   assert.equal(events({...party,stance:true}).length,0);
   assert.equal(events(party,"boss").length,0);
 }finally{if(prev===undefined)delete globalThis.localStorage;else globalThis.localStorage=prev}
});

test("MVP middle is fixed for all jobs and head swaps retain sockets at effective caps",async()=>{
  const {adaptHeads,headValue,scoringProfile}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  for(const j of LOADOUT_JOBS)assert.deepEqual(j.modes.boss.gear.head_mid,[5090]);
  const job=LOADOUT_JOBS.find(j=>j.id==="paladin"),spec=job.modes.boss;
  const profile=scoringProfile("boss",null),hero=matchingGear(job,"boss");
  hero.job=job.baseJob;
  hero.equipped={head_low:"valid-head_low",head_mid:"valid-head_mid"};
  const low=hero.inventory.find(x=>x.uid===hero.equipped.head_low);
  assert.equal(low.itemId,2288);
  const mid=hero.inventory.find(x=>x.uid===hero.equipped.head_mid);
  hero.inventory.push({...mid,uid:"bossMask"},{...low,uid:"steel",itemId:2292});
  mid.itemId=5089;
  low.cards=[4148,4148];low.jewels=["o.cd.4","o.cd.4"];
  const stats={critChance:1,critMult:2,damageMult:1,damageReduction:0,haste:.8};
  const ctx={gearRules:{pool:()=>[spec.gearSkill]},unequipHolder:()=>null,equipItem:(h,u,s)=>{h.equipped[s]=u},
    stats:h=>({...stats,damageMult:h.equipped.head_low==='steel'?1.01:1,critChance:stats.critChance+(h.equipped.head_low==="steel"?0:.04),damageReduction:h.equipped.head_low==="steel"?.04:0})};
  const run=()=>adaptHeads(ctx,hero,job.id,"boss",spec,profile);
  run();
  assert.equal(hero.equipped.head_mid,"bossMask");
  assert.equal(hero.equipped.head_low,"steel"); // At cap a 1% damage bonus wins. Defence alone must not change the score.
  stats.critChance=.3;run();
  assert.equal(hero.equipped.head_low,low.uid);
  assert.deepEqual(hero.inventory.find(x=>x.uid===low.uid).cards,[4148,4148]);
  assert.deepEqual(hero.inventory.find(x=>x.uid===low.uid).jewels,["o.cd.4","o.cd.4"]);
  assert.equal(run(),"");
  const value=patch=>headValue({...stats,...patch},profile,false);
  assert.equal(value({damageReduction:0}),value({damageReduction:.6}));
  assert.equal(value({damageReduction:.6}),value({damageReduction:.7}));
  assert.equal(value({critChance:1}),value({critChance:1.1}));
  assert.ok(value({haste:.84})>value({}));
  assert.ok(value({critMult:2.12})>value({}));
});

test("Adaptive gear protects both hands, respects caps, support, deaths and available stock",async()=>{
  const {adaptOutfit,scoringProfile}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const j=LOADOUT_JOBS.find(x=>x.id==="lord_knight"),spec=j.modes.clear;
  const h=matchingGear(j,"clear");
  h.job=j.baseJob;
  h.equipped=Object.fromEntries(h.inventory.map(it=>[it.uid.slice(6),it.uid]));
  const get=(hero,slot)=>hero.inventory.find(x=>x.uid===hero.equipped[slot]);
  const add=(slot,id)=>h.inventory.push({...structuredClone(get(h,slot)),uid:"alt"+id,itemId:id});
  add("shield",2115);add("shoes",2419);add("armor",2367);add("acc2",2678);add("garment",2527);
  const hands=h.equipped.weapon;
  get(h,"shield").cards=[4138,4138];get(h,"shield").jewels=["b.hp.4","b.hp.4"];
  let cap=true,blocked=true;
  const ctx={gearRules:{pool:()=>[spec.gearSkill]},unequipHolder:(hero,id)=>blocked&&id==="alt2678",
    equipItem:(hero,id,s)=>{hero.equipped[s]=id;},
    stats:hero=>{
      const has=(slot,id)=>get(hero,slot).itemId===id;
      return {maxHp:1000,armor:has("shield",2115)?1.6:0,
        damageReduction:cap?.6:(has("shield",2110)?.04:0)+(has("garment",2527)?.04:0),
        critChance:has("armor",2367)?.5:.2,critMult:2,haste:has("acc2",2679)?.04:0,
        damageMult:has("acc2",2678)?1.2:1,speedMult:has("shoes",2419)?1.1:1};
    }};
  const run=(team,history)=>adaptOutfit(ctx,h,j.id,"clear",spec,scoringProfile("clear",team,history),history);
  const team={enabled:true,count:3,members:[{role:"tank"},{role:"heal"}]};
  h.inventory.find(x=>x.uid==="alt2419").locked=true;
  run();
  assert.equal(get(h,"shield").itemId,2115);
  assert.equal(get(h,"armor").itemId,2353);
  assert.equal(get(h,"acc2").itemId,2679);
  assert.equal(get(h,"shoes").itemId,2418);
  h.inventory.find(x=>x.uid==="alt2419").locked=false;
  cap=false;blocked=false;
  run(team);
  assert.equal(get(h,"armor").itemId,2367);
  assert.equal(get(h,"shoes").itemId,2419);
  assert.equal(get(h,"acc2").itemId,2678);
  assert.equal(get(h,"shield").itemId,2110);
  assert.deepEqual(get(h,"shield").cards,[4138,4138]);
  assert.deepEqual(get(h,"shield").jewels,["b.hp.4","b.hp.4"]);
  assert.equal(h.equipped.weapon,hands);
  assert.equal(get(h,"garment").itemId,2527);
  assert.equal(run(team),"");
  cap=true;
  run(team,{style:"防禦",n:5,deaths:6});
  assert.equal(get(h,"shield").itemId,2115);
  const rogue=LOADOUT_JOBS.find(x=>x.id==="assassin_cross").modes.clear;
  const before=h.equipped.shield;
  adaptOutfit(ctx,h,"assassin_cross","clear",rogue,scoringProfile("clear",null));
  assert.equal(h.equipped.shield,before);
});

test("Time Holder and Golden Thief Bug presets preserve the other sockets and dual daggers",()=>{
  let time=0,gold=0;
  for(const j of LOADOUT_JOBS)for(const [mode,spec] of Object.entries(j.modes)){
    const w=spec.cards.weapon.filter(id=>id===4625).length;
    const g=(spec.cards.shield||[]).filter(id=>id===4128).length;
    assert.equal(w,Number(["high_wizard","professor","high_priest","soul_linker","creator"].includes(j.id)||["clown","gypsy","ninja"].includes(j.id)&&mode==="raid"));
    if(g){
      assert.ok(["clear","raid"].includes(mode));
      assert.equal(g,1);
      assert.ok([4138,4066].includes(spec.cards.shield[1]));
      assert.equal(spec.gear.shield[0],2110);
    }
    time+=w;gold+=g;
  }
  assert.deepEqual([time,gold],[18,22]);
});

test("Leiji scores shield exposure before reallocating capped blue and orange sockets",async()=>{
  const {adjustTrainingSockets}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const job=LOADOUT_JOBS.find(j=>j.id==="lord_knight"),spec=job.modes.clear;
  for(const dr of [.45,.60]){
    const hero={id:"cardTrial",job:"knight",advancedJob:job.id,stats:{str:85,vit:80,luk:1},
      cards:{4128:1,4138:2},equipped:{shield:"s",head_top:"h",armor:"a"},
      inventory:[{uid:"s",itemId:2110,cards:[4138,4138],jewels:[]},
        {uid:"h",itemId:spec.gear.head_top[0],cards:[],jewels:["o.crit.4"]},
        {uid:"a",itemId:2367,cards:[],jewels:["b.dr.4"]}].map(x=>({...x,tier:4,quality:5,affixes:[]}))};
    let stash={jewels:{"b.hp.4":1,"o.critDmg.4":1}};
    const ctx={storage:{getItem:()=>JSON.stringify({jobId:job.id,mode:"clear",gearSkill:spec.gearSkill})},
      readAccount:()=>stash,saveCharacterWithStash:(h,a)=>{stash=a},jewelHoles:()=>1,
      cardsRegistry:{4128:{compound:"shield"},4138:{compound:"shield"}},
      socketCard:(h,u,i,id)=>{const it=h.inventory.find(x=>x.uid===u);h.cards[it.cards[i]]++;it.cards[i]=id;h.cards[id]--;},
      stats:h=>{
        const ids=h.inventory[0].cards;
        return {powerMelee:100,damageMult:1,areaMult:1,speedMult:1,maxHp:1000,critChance:1,critMult:2,
          haste:0,flee:0,damageReduction:Math.min(.6,dr+(ids.includes(4128)?.15:0)),
          ext:{physicalResist:.1*ids.filter(x=>x===4138).length}};
      }};
    assert.ok(adjustTrainingSockets(ctx,hero,"prt_castle",{}));
    assert.deepEqual(hero.inventory[0].cards,[dr===.6?4138:4128,4138]);
    assert.equal(hero.inventory[1].jewels[0],"o.critDmg.4");
    assert.equal(hero.inventory[2].jewels[0],"b.hp.4");
    assert.equal(stash.jewels["b.dr.4"],1);
    assert.equal(stash.jewels["o.crit.4"],1);
  }
});

test("Raid roster weights only known large monsters and keeps unknown sizes unscored",async()=>{
  const {raidLargeShare}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const ctx={stageCatalog:[{id:"raid",monsters:["a","b"],minis:[{id:"c"}],mvp:{id:"d"}}],
    mobTraits:{a:{size:"small"},b:{size:"large"},c:{size:"large"},d:{size:"large"}}};
  assert.ok(Math.abs(raidLargeShare(ctx,"raid",.3)-.65)<1e-9);
  assert.equal(raidLargeShare(ctx,"other",.3),null);
  delete ctx.mobTraits.c;
  assert.equal(raidLargeShare(ctx,"raid",.3),null);
});
test("Raid presets reserve Baphomet coverage, MVP accessories keep revival, and caster heads retain six sockets",()=>{
  for(const j of LOADOUT_JOBS){
    const w=j.modes.raid.cards.weapon;
    assert.equal(w.length,4);
    assert.ok(w.includes(4147));
    assert.ok(w.some(id=>id===4305||id===4147));
    if(["high_wizard","professor","high_priest","soul_linker"].includes(j.id)){
      for(const {cards:c} of Object.values(j.modes)){
        const head=[...c.head_top,...c.head_mid,...c.head_low];
        assert.equal(head.length,6);
        assert.ok(!head.includes(4148));
      }
    }
    if(["high_wizard","professor","soul_linker","lord_knight","whitesmith","star_gladiator"].includes(j.id)){
      const c=j.modes.boss.cards;
      assert.deepEqual([...c.acc1,...c.acc2],[4144,...Array(3).fill(["high_wizard","professor","soul_linker"].includes(j.id)?4145:4331)]);
    }
  }
});

test("Full-set gem pass returns removed gems, respects DR and repeats without cost",()=>{
  const spec=LOADOUT_JOBS.find(j=>j.id==="ninja").modes.boss;
  const hero={equipped:{weapon:"w",armor:"a",head_top:"h"},inventory:[
    {uid:"w",jewels:["g.luk.4","g.luk.4"]},{uid:"a",jewels:["b.dr.4","b.hp.4"]},
    {uid:"h",jewels:["o.crit.4","o.cd.4"]}]};
  const stock={"g.dex.4":2,"b.hp.4":1,"o.critDmg.4":1};
  const ctx={skillJewels:{},stats:h=>{
    const gems=h.inventory.flatMap(x=>x.jewels);
    return {powerRanged:100+gems.filter(x=>x==="g.dex.4").length*5,maxHp:100+gems.filter(x=>x==="b.hp.4").length,
      critChance:1,critMult:gems.includes("o.critDmg.4")?2.15:2,damageReduction:.6,damageMult:1,haste:gems.includes("o.cd.4")?.06:0};
  }};
  const run=()=>refineGemSet(ctx,hero,"ninja","boss",spec,{life:.1,boss:1,cycle:1,move:0,area:0},null,stock);
  assert.ok(run());
  assert.equal(stock["g.luk.4"],2);assert.equal(stock["b.dr.4"],1);assert.equal(stock["o.crit.4"],1);
  const prior=JSON.stringify({hero,stock});assert.equal(run(),"");assert.equal(JSON.stringify({hero,stock}),prior);
  ctx.stats=()=>({maxHp:120,damageReduction:.59,critChance:1,critMult:2,damageMult:1,haste:0});
  hero.inventory[1].jewels[0]="b.dr.4";stock["b.hp.4"]=1;
  run();assert.equal(hero.inventory[1].jewels[0],"b.dr.4");
});

test("Wave pressure uses comparable runs and excludes MVP",async()=>{
  const {wavePressure}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const rows=[60,70,90,100,100,100].map(kills=>({kills,seconds:60}));
  assert.equal(wavePressure(rows,{crowd:.8}),true);
  assert.equal(wavePressure(rows.slice(1),{crowd:1}),false);
  assert.equal(wavePressure(rows,{crowd:0},{style:"防禦"}),false);
});
test("Raid keeps area damage and coverage even when single target damage leads",async()=>{
 const {learnFlow}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const job=LOADOUT_JOBS.find(j=>j.id==="champion"),base=job.modes.raid;
 const ctx={flowSkills:()=>new Map(base.skillIds.map(id=>[id,{deity:true}])),skillJewels:{lookup:id=>({dmg:true,utils:id==="advanced_palm_strike"?["haste","area"]:["haste"]})}};
 const rows=[60,60,60,100,100,100].map(kills=>({job:job.id,auto:true,stage:"map",mode:"raid",cardDifficulty:"普通",total:1000,kills,seconds:60,sums:[["advanced_investigate",500],["advanced_palm_strike",350],["asura_strike",150]]}));
 const spec=learnFlow(ctx,{},job,"raid",{key:JSON.stringify(["map","普通",1]),n:6},rows);
 for(const [slot,key] of [["weapon","r.advanced_palm_strike.4"],["shield","r.advanced_palm_strike.4"],["acc2","y.advanced_palm_strike.area.4"]]){
   assert.deepEqual(recommendedJewelsForSlot(spec,"raid",slot,ctx.skillJewels),[key,key]);
 }
});
test("Second phase MVP orange presets keep one rate gem only on Gunslinger",()=>{
 for(const id of ["paladin","high_priest","champion","whitesmith","creator","gunslinger"]){
   const spec=LOADOUT_JOBS.find(j=>j.id===id).modes.boss;
   const gems=["head_top","head_mid","head_low"].flatMap(slot=>recommendedJewelsForSlot(spec,"boss",slot,{}));
   assert.equal(gems.filter(x=>x==="o.critDmg.4").length,id==="gunslinger"?5:6);
 }
});
test("13 talent presets retain full budgets and weapon-aware passives",()=>{
 const job=id=>LOADOUT_JOBS.find(j=>j.id===id);
 for(const mode of ["clear","boss","raid"]){
   for(const [id,b,r,c] of [["lord_knight",2,1,3],["paladin",0,6,3],["high_priest",1,3,3]]){
     const tree=job(id).trees[mode];
     assert.equal(tree.nodes.reduce((n,x)=>n+x[3],0),100);
     assert.ok(!tree.nodes.some(([a,y,x])=>a===b&&y===r&&x===c));
   }
 }
 for(const id of ["lord_knight","champion"])assert.equal(job(id).trees.boss_first.nodes.reduce((n,x)=>n+x[3],0),50);
});
test("Talent adjustment skips progression, unrelated presets and insufficient history",async()=>{
 const {tuneFlowTalents}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 for(const [id,mode,level,n] of [["champion","raid",100,10],["paladin","clear",41,10],["high_priest","boss",100,4]]){
   const hero={id:"a",jobLevel:level,talents:{manual:2}};
   assert.equal(tuneFlowTalents({stats(){throw Error("should not score")}},hero,{id},mode,{calibration:{}},{key:"a",n},{}),"");
   assert.deepEqual(hero.talents,{manual:2});
 }
});

test("Reviewed skill presets protect the five slots and adapt to danger and clearing",async()=>{
 const {learnFlow}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 for(const [id,mode,skill] of [
  ...["clear","boss","raid"].map(mode=>["paladin",mode,"spear_quicken"]),
  ["champion","boss","advanced_zen"],["professor","raid","heavens_drive"],["high_wizard","raid","storm_gust"],
  ["lord_knight","raid","auto_counter"]]){
  const job=LOADOUT_JOBS.find(j=>j.id===id),base=job.modes[mode];
  assert.ok(base.skillIds.includes(skill));
  if(!["champion","paladin"].includes(id)){assert.equal(base.skill,skill);assert.equal(base.deity,skill)}
  const def=id==="champion"?"advanced_steel_body":"advanced_defender";
  const available=new Map([...base.skillIds,def].map(k=>[k,{deity:true}]));
  const ctx={flowSkills:()=>available},h={n:6,key:JSON.stringify(["sample","普通",1]),deaths:3,style:"防禦"};
  const rows=Array(6).fill({job:id,mode,auto:true,stage:"sample",cardDifficulty:"普通",squad:1,total:100,sums:id==="lord_knight"?[["bowling_bash",45],[skill,39]]:[[base.skill,50]]});
  const run=()=>learnFlow(ctx,{inventory:[]},job,mode,h,rows);
  const result=run();
  assert.equal(result.skill,result.deity);assert.ok(result.skillIds.includes(result.skill));assert.equal(new Set(result.skillIds).size,5);
  if(mode==="boss"){assert.ok(result.skillIds.includes(def));available.delete(def);assert.ok(run().skillIds.includes(skill))}
  if(id==="lord_knight"){assert.equal(result.skill,"auto_counter");rows[0].sums=[[skill,80],["bowling_bash",10]];assert.equal(run().skill,skill)}
 }
});

test("Upstream pulse and talent review: 4 presets and 5 encounter-specific switches",async()=>{
  const {learnFlow}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const job=id=>LOADOUT_JOBS.find(j=>j.id===id);
  for(const [id,mode,b,r,c,points] of [["high_wizard","raid",0,10,2,1],["soul_linker","raid",1,10,2,1],["sniper","boss",0,5,5,3]]){
    const nodes=job(id).trees[mode].nodes;
    assert.equal(nodes.reduce((a,v)=>a+v[3],0),100);
    assert.ok(nodes.some(v=>v.join()===[b,r,c,points].join()));
  }
  function sample(id,mode,sums,pulseStats,pressure=true,n=6){
    const j=job(id),base=j.modes[mode],current=base.skillIds;
    const ctx={flowSkills:()=>new Map([...current,"warmth_sun","flaming_petals"].map(k=>[k,{deity:true}])),
      skillJewels:{lookup:()=>({dmg:true,utils:["haste","area"]})}};
    const rows=Array.from({length:n},(_,i)=>({auto:true,stage:"map",job:id,mode,cardDifficulty:"普通",squad:1,seconds:100,
      kills:pressure&&i<3?100:300,total:100,sums:Object.entries(sums),activeSkills:current,pulseStats}));
    return learnFlow(ctx,{talents:{"star_gladiator.0.s1bf":1}},j,mode,{n,key:JSON.stringify(["map","普通",1]),deaths:0},rows);
  }
  for(const [id,mode,k] of [["stalker","raid","back_stab"],["sniper","clear","detecting"]]){
    const args=[id,mode,{[k]:20}];
    const opportunities=sample(...args,{k:{[k]:10}}).calibration;
    assert.equal(opportunities.resetOpportunity,true);assert.equal(opportunities.useReset,false);
    const spent=sample(...args,{k:{[k]:10},r:{[k]:0}}).calibration;
    assert.equal(spent.resetOpportunity,false);assert.equal(spent.useReset,false);
    assert.equal(sample(...args,{k:{[k]:10}},true,4),job(id).modes[mode]);
  }
  const ninja=sample("ninja","raid",{lightning_strike:2},{});
  assert.ok(ninja.skillIds.includes("flaming_petals"));assert.equal(ninja.skill,"lightning_strike");assert.ok(ninja.skillIds.includes(ninja.skill));
  assert.ok(sample("star_gladiator","boss",{counter_kick:2},{}).skillIds.includes("warmth_sun"));
  const fire=sample("star_gladiator","boss",{warmth_sun:12},{b:{warmth_sun:6}});
  assert.equal(fire.calibration.shares.warmth_sun,.12);
  assert.match(fire.calibration.skillReason,/6.0%/);
});

test("Audited accessory defaults cover relevant profiles and keep revival and raid ward",()=>{
  let profiles=0,sockets=0;
  for(const j of LOADOUT_JOBS)for(const [mode,s] of Object.entries(j.modes)){
    const magic=["high_wizard","professor","high_priest","soul_linker"].includes(j.id)||
      j.id==="paladin"&&mode!=="boss"||j.id==="ninja"&&mode==="raid";
    const napalm=j.id==="high_wizard"&&mode==="boss";
    const ids=[...s.cards.acc1,...s.cards.acc2];
    const count=ids.filter(id=>id===4145).length;
    assert.equal(count,j.id==="paladin"&&mode==="clear"?0:j.id==="champion"&&mode==="boss"?2:magic?(mode==="raid"?2:3):0,j.id+"/"+mode);
    assert.equal(ids.filter(id=>id===4144).length,1);
    if(mode==="raid")assert.equal(ids.filter(id=>id===4384).length,1);
    if(napalm)assert.deepEqual(s.cards.head_mid,[4438,4438]);
    if(count)profiles++;
    sockets+=count;
  }
  assert.equal(profiles,15);
  assert.equal(sockets,38);
  assert.deepEqual(LOADOUT_JOBS.find(j=>j.id==="assassin_cross").modes.boss.cards.weapon,[4137,4121,4121,4121]);
});
test("New Beelzebub and Necromancer signatures are measurable; old/future revisions require review",async()=>{
  const {indexCardUpdates,waveWeaponPlans}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const make=(id,compound,pairs)=>({id,compound,bonuses:pairs.map(([id,value])=>({group:{id,value}}))});
  const registry={4145:make(4145,"accessory",[[41,.15],[2,.05],[103,.05]]),4440:make(4440,"weapon",[[38,4],[103,.05]])};
  const scan=indexCardUpdates(registry);
  assert.deepEqual(scan.review,[]);
  for(const slots of scan.profiles.values()){
    assert(slots.acc1.includes(4145));assert(slots.acc2.includes(4145));assert(slots.weapon.includes(4440));
  }
  const old=indexCardUpdates({4145:make(4145,"accessory",[[41,.15],[103,.05]]),4440:make(4440,"weapon",[[38,1],[103,.05]])});
  assert.deepEqual(old.review,[4145,4440]);
  const wave={physicalShare:0,ranged:false,raid:true,pressure:false,slow:false};
  assert(waveWeaponPlans(4,{...wave,necromancer:true}).some(row=>row.filter(id=>id===4440).length===3&&row.includes(4147)));
  assert(waveWeaponPlans(4,wave).every(row=>!row.includes(4440)));
});
test("Abbey decisions separate cast, spell tags, race, control, recovery and party",async()=>{
  const {abbeyContext,scoringProfile}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const skill="advanced_napalm_vulcan";
  const ctx={skillRegistry:{[skill]:{tags:["magic"],create:()=>({castTime:4,cdBase:8,castKind:"area"})}},
    stageCatalog:[{id:"test",monsters:["human"],mvp:{id:"dragon"}}],mobTraits:{human:{race:"demihuman"},dragon:{race:"dragon"}}};
  const h={stage:"test",n:4,seconds:100,kills:300,control:12,meat:400,damage:new Map([[skill,60],["attack",40]]),style:"防禦"};
  const spec={skill,skillIds:[skill]};
  const get=(mode,party)=>abbeyContext(ctx,spec,mode,h,scoringProfile(mode,party,h));
  const c=get("clear"),b=get("boss"),s={dex:30,maxHp:1000};
  assert.equal(c.soul,.6);assert.equal(c.magic,.6);
  assert.ok(c.human>0);assert.equal(b.human,0);
  assert.ok(c.score({...s,castHaste:.15})>0);
  assert.equal(c.score({...s,dex:150,castHaste:.15}),0);
  for(const ext of [{magicDamage:.05},{soulDamage:.15},{humanDamage:.05},{controlResist:.3},{killHeal:3}])assert.ok(c.score({...s,ext})>0);
  assert.equal(b.score({...s,ext:{killHeal:3},potionMult:1.2}),0);
  const heal=get("clear",{enabled:true,count:2,members:[{role:"heal"}]});
  assert.ok(c.score({...s,potionMult:1.2})>heal.score({...s,potionMult:1.2}));
});

test("Abbey: weapon and shared offensive head defaults, no armor override",()=>{
 const targets={clear:["paladin","high_wizard","professor","sniper","stalker","star_gladiator","gunslinger"]};
 for(const j of LOADOUT_JOBS)for(const [mode,s] of Object.entries(j.modes)){
   assert.equal(s.gear.weapon[0]===1219,j.id==="stalker"||j.id==="assassin_cross"&&["clear"].includes(mode));
   assert.equal(s.gear.head_top[0]===5013,!!targets[mode==="raid"?"clear":mode]?.includes(j.id));
   assert.notEqual(s.gear.armor[0],2311);
 }
});
test("Abbey: dual-wield Assassin Cross uses legal Long-Handle Dagger (#1219) pair in v2.16.0",async()=>{
 const {adaptOutfit,scoringProfile,raidHands}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const spec=LOADOUT_JOBS.find(j=>j.id==="assassin_cross").modes.clear;
 const make=(uid,itemId,card)=>({uid,itemId,tier:4,quality:5,refine:10,affixes:[{stat:"skill",skill:"venom_knife",value:.2},{stat:"cd",value:.04}],cards:[card,null,null,null],jewels:[card?"g.dex.4":null]});
 const hero={equipped:{weapon:"a",shield:"b"},inventory:[make("a",1219,4147),make("b",1219,4305)]};
 const ctx={gearRules:{pool:()=>["venom_knife"]},unequipHolder:()=>false,equipItem(h,id,k){h.equipped[k]=id;return true;},
 stats(){return {critChance:0,critMult:1.5,damageMult:2,damageReduction:0,haste:0}}};
 assert.equal(raidHands(hero),1);
 assert.equal(adaptOutfit(ctx,hero,"assassin_cross","clear",spec,scoringProfile("clear")),"");
 assert.equal(raidHands({equipped:{weapon:"x",shield:"y"},inventory:[make("x",1265,4147),make("y",1219,4305)]}),null);
});
test("Abbey: fur is conditional for three clear profiles, no raid damage trade, not overflow reduction",async()=>{
 const {adaptOutfit,scoringProfile,slotSkills}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 let switches=0;
 for(const j of LOADOUT_JOBS)for(const [mode,spec] of Object.entries(j.modes)){
   const skill=slotSkills(spec,"armor")[0];
   const make=(uid,itemId)=>({uid,itemId,quality:5,tier:4,cards:[null,null],affixes:[{stat:"cd",value:.04},skill==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill,value:.2}]});
   const hero={equipped:{armor:"old"},inventory:[make("old",spec.gear.armor[0]),make("fur",2311)]};
   let capped=true;
   const ctx={gearRules:{pool:()=>[skill]},unequipHolder:()=>false,equipItem(h,id,k){h.equipped[k]=id;return true;},stats(h){return {maxHp:2000,armor:h.equipped.armor==="old"?1:0,damageReduction:(capped?.6:.2)+(h.equipped.armor==="fur"?.068:0),critChance:.3,critMult:1.5,haste:0,damageMult:1}}};
   const history={style:"防禦",n:5,deaths:4};
   const swap=()=>adaptOutfit(ctx,hero,j.id,mode,spec,scoringProfile(mode,null,history),history);
   assert.equal(swap(),"");
   capped=false;
   if(swap())switches++;
   assert.equal(hero.equipped.armor==="fur",["lord_knight","paladin","high_priest"].includes(j.id)&&mode==="clear");
 }
 assert.equal(switches,3);
});
test("Abbey: measured area damage and density adjust coverage while single-target MVP ignores it",async()=>{
 const {abbeyHeadProfile,scoringProfile}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const ctx={skillRegistry:{a:{tags:["area"]},b:{tags:["melee"]}}},spec={skillIds:["a","b"],skill:"a"};
 const area=(mode,a,kills)=>abbeyHeadProfile(ctx,spec,scoringProfile(mode),{n:4,seconds:100,kills,damage:new Map([["a",a],["b",100-a]])}).area;
 assert.ok(area("clear",90,5000)>area("clear",90,500));
 assert.ok(area("clear",90,500)>area("clear",10,500));
 assert.equal(area("boss",90,5000),0);
});

test("MVP automatic focus uses full-kit paired evidence; legacy manual choices remain stable",async()=>{
  const {bossFocusIds,rankedFlow}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const ctx={flowSkills:()=>new Map([['sprint',{}]]),skillRegistry:{},skillChoices:{}};
  for(const job of LOADOUT_JOBS){
    const ids=bossFocusIds(job.id),key=job.id+"/boss",measured=globalThis.RO_VERIFIED_LOADOUTS[key];
    ctx.flowSkills=()=>new Map((measured?.skills||["sprint"]).map(id=>[id,{deity:true}]));
    assert.equal(new Set(ids).size,ids.length);
    assert.ok(ids.length>=2);
    const get=()=>rankedFlow(ctx,{},job,"boss",ctx.skillChoices[key]||!measured?job.modes.boss:{...job.modes.boss,gear:Object.fromEntries(Object.entries(measured.gear).map(([slot,g])=>[slot,[g.id]])),twoHand:!measured.gear.shield,verifiedGear:measured.gear});
    for(const [i,pick] of ["","ai2","ai3"].entries()){
      ctx.skillChoices[key]=pick;
      if(!ids[i]){assert.throws(get,/單王傷害紀錄/);continue;}
      const spec=get(),focus=i===0&&measured?measured.focus:ids[i];
      assert.equal(spec.skill,focus);assert.equal(spec.deity,focus);
      assert.equal(spec.skillIds[0],focus);
      assert.equal(new Set(spec.skillIds).size,spec.skillIds.length);assert.ok(spec.skillIds.length>=1&&spec.skillIds.length<=5);
      assert.equal(spec.cooldownOnly,true);
      if(!i&&measured)assert.deepEqual(spec.skillIds,measured.skills);
    }
    ctx.skillChoices[key]="custom";
    const skills=get().skillIds.slice(),focus=ids.at(-1);
    if(!skills.includes(focus))skills[0]=focus;
    ctx.raidCustom={[key]:{focus,skills}};
    assert.equal(get().deity,focus);
    ctx.raidCustom[key].focus="not_a_benchmark";
    assert.throws(get,/單王傷害紀錄/);
  }
  // The original explicit ai2/ai3 indices remain unchanged.
  assert.equal(bossFocusIds("creator")[0],"advanced_acid_bomb");
  assert.equal(bossFocusIds("professor")[0],"advanced_soul_burn");
  assert.equal(globalThis.RO_VERIFIED_LOADOUTS["lord_knight/boss"].focus,"pierce");
  assert.equal(globalThis.RO_VERIFIED_LOADOUTS["professor/boss"].focus,"advanced_soul_burn");
});
test("Raid keeps clear offensive gear with dedicated weapons and spell protection",()=>{
 for(const {id,modes:{clear,raid}} of LOADOUT_JOBS){
  for(const key of ["weapon","head_top","head_mid","head_low","garment"]){
   if(id==="assassin_cross"&&key==="weapon")continue;
   assert.equal(raid.gear[key][0],clear.gear[key][0],id+" "+key);
  }
  assert.equal(raid.cards.armor[0],4386);
 }
});

test("Wave head presets cover 34 builds, dual daggers and both raid maps",async()=>{
 const {stageBuild,raidVariant}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 for(const job of LOADOUT_JOBS)for(const mode of ["clear","raid"]){
  const slots=["head_top","head_mid","head_low"];
  for(const stage of ["abyss_03","abbey_03"]){
   const s=stageBuild(job,mode,stage).modes[mode];
   if(mode==="raid")assert.equal(s.cards.armor[0],4386);
   for(const slot of slots){
    assert.equal(s.cards[slot].length,2);
    assert.ok(s.cards[slot].every(id=>Number.isInteger(id)&&id>0));
    const gems=recommendedJewelsForSlot(s,mode,slot,{});
    assert.equal(gems.length,2);
    assert.ok(gems.every(k=>/^o\.(critDmg|crit|area|cd)\.4$/.test(k)));
    if(job.id==="assassin_cross"&&mode==="raid"){
      const dual=raidVariant(job,1).modes.raid;
      assert.deepEqual(dual.cards[slot],job.modes.clear.cards[slot]);
      assert.deepEqual(dual.testedJewels[slot],gems);
    }
   }
  }
 }
});
test("Wave scoring separates nightmare, slower clears, revives and MVP",async()=>{
 const {waveHeadProfile,scoringProfile}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const spec=LOADOUT_JOBS[0].modes.raid;
 const p=scoringProfile("raid",null);
 const normal=waveHeadProfile({raidTier:1},"raid",spec,p);
 const night=waveHeadProfile({raidTier:3},"raid",spec,p);
 const slow=waveHeadProfile({raidTier:3},"raid",spec,p,{waveSlow:true,n:6,revives:4});
 assert.ok(night.cycle>normal.cycle&&night.area>normal.area);
 assert.ok(slow.area>night.area&&slow.life>night.life);
 assert.equal(waveHeadProfile({raidTier:3},"boss",spec,p),p);
});

test("All wave presets protect resurrection and ward and keep yellow gems on actual focus",()=>{
  const official=JSON.parse(fs.readFileSync(new URL("../scripts/upstream-gem-recipes.json",import.meta.url),"utf8")).jobs;
  for(const j of LOADOUT_JOBS)for(const mode of ["clear","raid"]){
    const s=j.modes[mode],cards=s.cards,recipe=official[j.id][s.skill];
    assert.equal(cards.acc1[0],4144);
    if(mode==="raid")assert.equal(cards.acc1[1],4384);
    assert.equal(cards.acc1.length+cards.acc2.length,4);
    for(const slot of ["acc1","acc2"]){
      const pair=recommendedJewelsForSlot(s,mode,slot,{});
      assert.equal(pair.length,2);
      if(!recipe?.utils.length){assert.ok(pair.every(k=>k.startsWith("g.")&&s.primaryStats.includes(k.split(".")[1])));continue;}
      for(const k of pair){const [color,id,util]=k.split(".");assert.equal(color,"y");assert.equal(id,s.skill);assert.ok(recipe.utils.includes(util));}
    }
  }
});
test("Wave accessory effects follow damage tags, legal recipes and same-stage pressure",async()=>{
 const {waveRanged,waveYellow}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 assert.equal(waveRanged("raid",["physical","area"]),true);
 for(const tag of ["melee","magic","hybrid"])assert.equal(waveRanged("skill",["physical",tag]),false);
 assert.equal(waveRanged("counter_kick",["physical"]),false);
 const ctx={skillJewels:{lookup:()=>({utils:["haste","area"]})},stats:()=>({areaMult:2,haste:.5})};
 const s={skill:"heavens_drive",skillIds:["heavens_drive"],primaryStats:["int"],gear:{acc1:[1],acc2:[2]}},h={n:6,style:"攻擊"};
 const get=x=>waveYellow(ctx,{},s,"clear",x).testedJewels.acc2[0];
 assert.equal(get(h),"y.heavens_drive.haste.4");
 assert.equal(get({...h,waveSlow:true}),"y.heavens_drive.area.4");
 assert.equal(get({...h,revives:2}),"y.heavens_drive.area.4");
 assert.equal(waveYellow(ctx,{},s,"boss",h).testedJewels.acc2[0],"y.heavens_drive.haste.4");
 ctx.skillJewels.canUse=()=>false;
 assert.deepEqual(waveYellow(ctx,{},s,"raid",h).testedJewels.acc2,["g.int.4","g.int.4"]);
});

test("Wave weapon plans score both hands and reserve boss variants for raids",async()=>{
 const {waveWeaponPlans}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const p={physicalShare:1,ranged:false,raid:true,pressure:true,slow:false};
 const both=waveWeaponPlans(7,p); // eighth slot retains Hunter Fly
 assert.ok(both.some(row=>row.filter(id=>id===4140).length===2));
 assert.ok(both.every(row=>row.length===7&&row.includes(4147)));
 assert.ok([4155,4246,4305,4121].every(id=>both.some(row=>row.includes(id))));
 for(const profile of [{...p,raid:false},{...p,slow:true},{...p,physicalShare:0}]){
   assert.ok(waveWeaponPlans(7,profile).every(row=>!row.includes(4140)&&!row.includes(4126)));
 }
 assert.ok(waveWeaponPlans(3,{...p,physicalShare:0}).every(row=>!row.includes(4305)));
});
test("Red gems follow only legal wave attacks, including dual hands and COPY",async()=>{
 const {waveRed}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const spec={skill:"venom_knife",skillIds:["venom_knife"],primaryStats:["str"],gear:{weapon:[1265],shield:[1219]}};
 const ctx={skillJewels:{lookup:()=>({dmg:true}),canUse:()=>true,canCraft:()=>true}};
 for(const mode of ["clear","raid"]){
   const gems=waveRed(ctx,{},spec,mode).testedJewels;
   assert.deepEqual(gems.weapon.concat(gems.shield),Array(4).fill("r.venom_knife.4"));
   assert.equal(waveRed(ctx,{},{...spec,twoHand:true},mode).testedJewels.shield,undefined);
 }
 assert.equal(waveRed(ctx,{},spec,"boss"),spec);
 ctx.skillJewels.canUse=()=>false;
 assert.deepEqual(waveRed(ctx,{},spec,"raid").testedJewels.weapon,["g.str.4","g.str.4"]);
});

test("all Loadout NPC skill IDs map to Traditional Chinese names without raw English fallbacks",async()=>{
  const {readFileSync}=await import("node:fs");
  const src=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js",import.meta.url),"utf8");
  const zhMatch=src.match(/const SKILL_ZH = \{[\s\S]*?\};/);
  assert.ok(zhMatch);
  const zh=new Function(`return ${zhMatch[0].slice(zhMatch[0].indexOf("{"))}`)();
  const ids=new Set();
  for(const j of LOADOUT_JOBS){
    for(const m of Object.values(j.modes||{})){
      for(const k of ["skill","deity","gearSkill","weaponSkill"])if(m[k])ids.add(m[k]);
      for(const id of m.skillIds||[])ids.add(id);
    }
  }
  const classMatch=src.match(/const classSkills=\{[\s\S]*?\};/);
  assert.ok(classMatch);
  for(const m of classMatch[0].matchAll(/"([a-z0-9_]+)"/g))ids.add(m[1]);
  const missing=[...ids].filter(id=>id!=="basic"&&(!zh[id]||/^[a-z0-9_]+$/i.test(zh[id])));
  assert.deepEqual(missing,[]);
  assert.equal(zh.advanced_create_poison,"毒液製作");
});

test("Wave body policy respects encounter, team, risks and MVP isolation",async()=>{
 const {waveBodyPolicy:p}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const h={n:6,revives:3,stage:"abyss_03"};
 assert.equal(p("raid","champion",h,"abyss_03").guard,4099);
 assert.equal(p("raid","champion",h,"abbey_03").guard,0);
 assert.equal(p("raid","champion",{n:4,deaths:3},"abbey_03").guard,4299);
 assert.equal(p("boss","champion",h),null);
 assert.equal(p("clear","paladin",h),null);
 assert.ok(p("clear","champion",{n:5,deaths:0},"", {members:[{role:"heal"}]}).life<p("clear","champion",{n:5,deaths:0}).life);
});
test("34 wave body presets use compatible two-hole recommendations",()=>{
 for(const j of LOADOUT_JOBS)for(const mode of ["clear","raid"]){
   const s=j.modes[mode],pal=j.id==="paladin",magic=["high_wizard","professor","creator","high_priest","soul_linker"].includes(j.id),str=j.primaryStats.includes("str");
   assert.equal(s.cards.shoes.length,2);
   assert.equal(s.cards.garment.length,2);
   assert.equal(s.cards.armor.length,2);
   assert.ok(!s.cards.armor.includes(4008),j.id+"/"+mode+" old small chicken placeholder");
   if(mode==="raid")assert.equal(s.cards.armor[0],4386);
   if(mode==="clear"&&j.id==="assassin_cross")assert.deepEqual(s.cards.armor,[4001,4001]);
 }
});

test("Wave stat selection follows active skill, not stored default or boss class",async()=>{
 const {waveAttributes}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const ctx={skillRegistry:{spell:{tags:["magic","area"]},arrow:{tags:["physical","projectile"]},acid_terror:{tags:["physical","melee"]},advanced_acid_bomb:{tags:["hybrid"]}}};
 for(const id of ["ninja","clown","gypsy","creator"]){
  const j=LOADOUT_JOBS.find(j=>j.id===id);
  for(const [skill,attrs] of [["spell",["int"]],["arrow",["dex"]],["acid_terror",["str"]],["advanced_acid_bomb",["dex","int"]]]){
   for(const mode of ["clear","raid","boss"]){
    const s=waveAttributes(ctx,id,mode,{...j.modes[mode],skill});
    assert.deepEqual(s.waveGreen,attrs);
    assert.deepEqual(s.primaryStats,attrs);
   }
  }
 }
});

import {waveTalentReview} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
test("wave talents protect paths, skill unlocks and emergency plans, leave MVP untouched",()=>{
  const reg={};
  for(const [id,skill] of [["unused","old"],["locked","other"],["path","old"],["main","wave"],["thief.2.ambush"],["thief.0.toxicology"]])
    reg[id]={id,name:id,job:"thief",maxRank:1,mod:skill?{skill,per:{area:.2}}:null};
  reg.locked.learn=true;reg.path.path="old.a";
  const ctx={talentsRegistry:reg,lineage:()=>["thief"],stats:()=>({critChance:.9,areaMult:1.5,poisonIntX:2}),
    canRankTalent:()=>true,talentSelection:()=>[],validateTalents:p=>Object.fromEntries(p),
    flowSkills:()=>new Map([["wave",{deity:true}],["venom_knife",{}]])};
  const c={job:"thief",jobLevel:100,talents:{locked:1,path:1,unused:1}},p={focus:"wave",deity:"wave",skills:["wave"]};
  for(const mode of ["clear","raid"]){
    assert.equal(waveTalentReview(ctx,c,mode,p,{n:4,revives:3}),"");
    assert.equal(waveTalentReview(ctx,c,mode,p,null),"");
    assert.equal(waveTalentReview({...ctx,validateTalents:()=>({})},c,mode,p,{n:4}),"");
    assert.equal(waveTalentReview({...ctx,flowSkills:()=>new Map()},c,mode,p,{n:4}),"");
  }
  assert.equal(waveTalentReview(ctx,c,"boss",p,{n:6},true),"");
  const low={...ctx,stats:()=>({critChance:.1,poisonIntX:2})};
  assert.match(waveTalentReview(low,{...c},"clear",p,null,true),/→ main/);
  assert.match(waveTalentReview(low,{...c},"raid",{...p,skills:["wave","venom_knife"]},{n:5}),/toxicology/);
  assert.match(waveTalentReview(ctx,c,"raid",p,{n:4}),/ambush/);
  assert.deepEqual(c.talents,{locked:1,path:1,"thief.2.ambush":1});
});

test("full-card audit uses all 219 ordinary upstream cards and legal socket types in 52 presets",()=>{
  const game=new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url);
  const manager=fs.readFileSync(new URL("standalone-loadout-manager.js",game),"utf8");
  const match=manager.match(/const auditedCardEffects=Object\.freeze\((\{.*?\})\);/);
  assert.ok(match);
  const signatures=JSON.parse(match[1]);
  const upstream=JSON.parse(fs.readFileSync(new URL("standalone-guild-war-cards.json",game),"utf8")).cards;
  assert.equal(Object.keys(signatures).length,219);
  assert.deepEqual(Object.keys(signatures).sort(),Object.keys(upstream).sort());
  assert.ok(!signatures[94147]&&!signatures[94148]);
  const presets=LOADOUT_JOBS.flatMap(j=>Object.entries(j.modes).map(([mode,spec])=>({job:j.id,mode,spec})));
  const assassin=LOADOUT_JOBS.find(j=>j.id==="assassin_cross");
  presets.push({job:assassin.id,mode:"raid",spec:assassin.raidDual.spec});
  for(const {job,mode,spec} of presets){
    const all=Object.values(spec.cards).flat();
    assert.equal(all.filter(id=>id===4144).length,1,job+"/"+mode);
    if(mode==="raid"){assert.equal(spec.cards.armor[0],4386);assert.equal(all.filter(id=>id===4384).length,1)}
    if(mode!=="boss")assert.ok(spec.cards.weapon.includes(4147));
    for(const [slot,ids] of Object.entries(spec.cards)){
      const compound=slot.startsWith("head")?"headgear":slot.startsWith("acc")?"accessory":slot==="shield"&&ids.length===4?"weapon":slot;
      for(const id of ids){
        assert.ok(signatures[id],job+"/"+mode+" missing audited card "+id);
        assert.equal(upstream[id].slot,compound,job+"/"+mode+" wrong socket "+id);
        if(signatures[id].split("|")[1]==="true")assert.equal(all.filter(x=>x===id).length,1);
      }
    }
  }
  assert.equal(presets.length,52);
  assert.deepEqual(assassin.modes.clear.cards.armor,[4001,4001]);
  assert.equal(assassin.modes.clear.skill,"venom_knife");
  assert.ok(assassin.modes.clear.cards.shield.includes(4626));
  assert.ok(!assassin.modes.clear.cards.acc1.concat(assassin.modes.clear.cards.acc2).includes(4190));
});

test("Use all five skill timings and require a balanced instant cooldown gain",async()=>{
  const {accessoryTiming,balancedCooldown}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const ctx={skillRegistry:{instant:{create:()=>({cdBase:5})},spell:{create:()=>({castTime:.35})}}};
  assert.deepEqual(accessoryTiming(ctx,{skillIds:["instant"]}),{cast:false,cooldown:true});
  assert.deepEqual(accessoryTiming(ctx,{skillIds:["instant","spell"]}),{cast:true,cooldown:true});
  const base={haste:1,hit:100,output:200,life:100,value:1};
  const good={haste:1.05,hit:99,output:202.95,life:100,value:1.01};
  assert.ok(balancedCooldown(base,good));
  for(const change of [{haste:1},{hit:90},{life:90},{output:199},{value:.99}])
    assert.ok(!balancedCooldown(base,{...good,...change}));
});

test("Amatsu: 61 updated profiles including seven double-card kits, full +10 references and fixed protections",()=>{
  const rows={...globalThis.RO_VERIFIED_LOADOUTS,...globalThis.RO_VERIFIED_ALTERNATIVES};
  assert.equal(Object.keys(rows).length,85);
  const counts={};
  for(const [path,r] of Object.entries(rows)){
    const g=r.gear;
    assert.equal(g.acc1.cards[0],4144,path);
    if(path.includes("/raid/")){
      assert.equal(g.armor.cards[0],4386,path);
      for(const slot of ["acc1","acc2"])assert.deepEqual(g[slot].cards,rows[path.split("/")[0]+"/clear"].gear[slot].cards);
    }
    const year=Object.values(g).flatMap(it=>it.cards).filter(id=>[4175,4160].includes(id));
    const twice=/^(clown|gypsy)\/(clear|raid\/(abyss_03|abbey_03))$/.test(path)||path==="assassin_cross/boss";
    if(twice)assert.deepEqual(year,path==="assassin_cross/boss"?[4175,4175]:[4160,4160],path);else assert.ok(year.length<=1,path);
    if(year.length){
      assert.ok(r.summary.includes("換卡前"),path);
      counts[year[0]]=(counts[year[0]]||0)+1;
      assert.ok(year[0]===4160?g.shoes.cards.includes(4160):[...g.acc1.cards,...g.acc2.cards].includes(4175));
    }
  }
  assert.deepEqual(counts,{4175:41,4160:20});
});
test("Amatsu: attribute damage by native tags, observed shares and survival constraints",async()=>{
  const {amatsuPolicy}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const registry=Object.fromEntries(Object.entries({kick:["physical","melee"],shot:["physical"],mix:["physical","hybrid"],storm_gust:["magic"],tornado_kick:["physical"]}).map(([id,tags])=>[id,{tags,create:()=>({cdBase:1})}]));
  const safe={n:5,wins:5,deaths:0,revives:0},stats={ext:{},lifesteal:.02,regen:1,maxHp:2000,matk:120,atk:300};
  const policy=(f,h=safe,m="boss")=>amatsuPolicy(registry,f,[f],m,h,1);
  assert.equal(policy("tornado_kick").melee,1);
  assert.equal(policy("mix").melee,0);assert.equal(policy("mix").range,0);
  const p=policy("shot");assert.ok(p.can(4160,stats));assert.ok(!p.can(4175,stats));
  const ranged=n=>p.value({...stats,ext:{xmasRangedPhysicalDamage:n}});
  assert.ok(Math.abs(Math.exp(ranged(.34)-ranged(.24))-1.34/1.24)<1e-9);
  assert.ok(policy("storm_gust").can(4208,stats));
  assert.ok(!policy("storm_gust").can(4431,stats));
  assert.ok(p.can(4431,stats)&&p.can(4215,stats)&&p.can(4263,stats)&&p.can(4231,stats));
  assert.ok(!p.can(4263,{...stats,lifesteal:0}));
  const danger=policy("kick",{...safe,deaths:2,meat:12,seconds:600},"raid");
  assert.ok(!danger.can(4263,stats)&&danger.can(4286,stats)&&danger.can(4230,stats)&&danger.can(4282,stats));
  assert.ok(!p.can(4286,stats)&&!p.can(4282,stats));
  const mix=amatsuPolicy(registry,"shot",["kick","shot"],"clear",{...safe,damage:new Map([["kick",75],["shot",25]])},0);
  assert.equal(mix.melee,.75);assert.equal(mix.range,.25);
});
test("Phase two: melee hit sources, HP-scaled Martyr and single Firelock recovery",async()=>{
  const {amatsuShares,gunnerShoes,martyrBase,amatsuPolicy}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const reg={acid_terror:{tags:["melee","physical","projectile"]},call_homunculus:{tags:["orbit","melee","physical"]}};
  const history={n:5,wins:5,deaths:0,revives:0,shieldMiss:0,survivalEvidence:true,stableFive:true,damage:new Map([["acid_terror",100],["call_homunculus",300]])};
  for(const skill of Object.keys(reg))assert.equal(amatsuShares(reg,skill),"melee");
  assert.equal(amatsuShares({acid_terror:{tags:["magic"]}},"acid_terror"),null);
  assert.equal(amatsuPolicy(reg,"acid_terror",Object.keys(reg),"boss",history,1).melee,1);
  assert.equal(martyrBase("advanced_martyr",8000),878);
  assert.equal(martyrBase("grand_cross",8000),1);
  const hp=[4319,4319],attack=[4160,4319],stock={4319:1,4160:2};
  assert.deepEqual(gunnerShoes("clear",history,hp,stock,10,true),attack);
  for(const bad of [{wins:4},{n:4,wins:4},{deaths:1},{revives:1},{stableFive:false}]){
    assert.deepEqual(gunnerShoes("clear",{...history,...bad},attack,stock,10,true),hp);
  }
  assert.deepEqual(gunnerShoes("raid",history,hp,stock,10,true),hp);
  assert.deepEqual(gunnerShoes("clear",history,hp,{},10,true),hp);
  assert.deepEqual(gunnerShoes("clear",history,hp,stock,10,false),hp);
  assert.deepEqual(gunnerShoes("clear",history,hp,stock,8,true),hp);
  assert.deepEqual(gunnerShoes("clear",{...history,deaths:1},attack,{},10,true),attack);
  assert.deepEqual(gunnerShoes("clear",history,[300297,4319],stock,10,true),[300297,4319]);
});

test("Card balance: every 85 preset has at most one Angry Clock per weapon and one Detale per raid armor",()=>{
 const rows={...globalThis.RO_VERIFIED_LOADOUTS,...globalThis.RO_VERIFIED_ALTERNATIVES};
 assert.equal(Object.keys(rows).length,85);
 for(const [key,r] of Object.entries(rows)){
   for(const [slot,it] of Object.entries(r.gear))if(slot==="weapon"||slot==="shield"&&it.cards.length===4)
      assert.ok(it.cards.filter(id=>id===4626).length<=1,key+"/"+slot);
   if(key.includes("/raid/")){assert.equal(r.gear.armor.cards[0],4386,key);assert.notEqual(r.gear.armor.cards[1],4386,key);}
 }
 const d=rows["assassin_cross/raid/abbey_03/dual"].gear;
 assert.deepEqual(d.weapon.cards,[4626,4147,4305,4140]);
 assert.deepEqual(d.shield.cards,[4626,4147,4305,4137]);
 assert.deepEqual(d.armor.cards,[4386,4299]);
});
test("Card balance: dynamic recommendations use existing stock per hand, leave locked items alone and report shortage",async()=>{
 const {limitRecommendedCards,raidArmor}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const h={equipped:{weapon:"w",shield:"s",armor:"a"},inventory:[{uid:"w",itemId:1219,cards:[4626,4626,4147,4305]},{uid:"s",itemId:1219,cards:[4626,4626,4147,4305]},{uid:"a",itemId:2353,cards:[4386,4386]}],cards:{4305:1,4137:2,4299:1}};
 const ctx={itemsRegistry:{1219:{id:1219,slot:"weapon",weaponType:"dagger",wtype:"dagger"},2353:{id:2353,slot:"armor"}},cardsRegistry:Object.fromEntries([4626,4305,4147,4137,4386,4299].map(id=>[id,{compound:[4386,4299].includes(id)?"armor":"weapon"}]))};
 const plan=Object.fromEntries(Object.entries(h.equipped).map(([slot,uid])=>[slot,h.inventory.find(i=>i.uid===uid).cards.slice()]));
 const spec={cards:{weapon:[4626,4305,4147,4305],shield:[4626,4137,4147,4305],armor:[4386,4299]}};
 assert.ok(limitRecommendedCards(ctx,h,plan,spec,"raid"));
 assert.deepEqual(plan.weapon,[4626,4137,4147,4305]);assert.deepEqual(plan.shield,[4626,4137,4147,4305]);assert.deepEqual(plan.armor,[4386,4299]);
 assert.deepEqual(h.inventory[0].cards,[4626,4626,4147,4305]);assert.deepEqual(raidArmor([4386,4386]),[4386,4299]);
 const locked={weapon:[4626,4626,4147,4305]};h.inventory[0].locked=true;
 assert.ok(limitRecommendedCards(ctx,h,locked,spec,"raid"));assert.deepEqual(locked.weapon,[4626,4626,4147,4305]);
 h.inventory[0].locked=false;h.cards={};const shortage={weapon:[4626,4626,4147,4305]};
 assert.equal(limitRecommendedCards(ctx,h,shortage,spec,"raid"),false);
});

test("Card review requires five identical safe observations before any survival reduction",async()=>{
 const {stableCardHistory,safeCardTrial}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const safe={win:1,deaths:0,revives:0,shield:0},five=Array.from({length:5},()=>({...safe}));
 assert.equal(stableCardHistory(five.slice(1)),false);assert.equal(stableCardHistory(five),true);
 for(const k of ["deaths","revives","shield"])assert.equal(stableCardHistory([...five.slice(1),{...safe,[k]:1}]),false);
 assert.equal(stableCardHistory([...five.slice(1),{...safe,win:0}]),false);
 const old={hp:100,life:100};
 assert.equal(safeCardTrial(old,{hp:94,life:94},false),false);
 assert.equal(safeCardTrial(old,{hp:94,life:94},true),true);
 assert.equal(safeCardTrial(old,{hp:89,life:100},true),false);
 assert.equal(safeCardTrial(old,{hp:100,life:101},false),true);
});

test("Leiji local head card trial removes one White Snake only after five safe runs and keeps locks",async()=>{
 const {chooseLocalCardTrial}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const mk=(id,compound,bonus)=>({id,compound,bonuses:bonus.map(([id,value])=>({group:{id,value}}))});
 const h={equipped:{head_top:"head"},inventory:[{uid:"head",itemId:5013,cards:[4372,4372]}],cards:{4148:3},stats:{str:99}};
 const ctx={cardsRegistry:{4372:mk(4372,"headgear",[[27,.08],[16,1]]),4148:mk(4148,"headgear",[[39,3],[2,.06]])},
 itemsRegistry:{5013:{id:5013,slot:"head_top"}},skillRegistry:{venom_knife:{tags:["physical","melee"]}},session:{plan:{focus:"venom_knife",skills:["venom_knife"],stage:"ice_dun03"}},
 stats:c=>{const cards=c.inventory[0].cards,w=cards.filter(x=>x===4372).length,p=cards.filter(x=>x===4148).length;
 return {maxHp:1000*(1+.08*w),powerMelee:100,damageMult:1,haste:.06*p,critChance:0,critMult:1,areaMult:1,speedMult:1,regen:w,armor:0,damageReduction:0,flee:0,ext:{}}}};
 const flow={job:"assassin_cross",mode:"clear",spec:{skill:"venom_knife",skillIds:["venom_knife"],cards:{head_top:[4372,4372]}}};
 const rows=Array.from({length:5},()=>({win:1,deaths:0,revives:0,shield:0}));
 assert.equal(chooseLocalCardTrial(ctx,h,flow,rows.slice(1)),null);
 const p=chooseLocalCardTrial(ctx,h,flow,rows);assert.ok(p);assert.equal(p.a,4372);assert.equal(p.b,4148);assert.equal(p.slot,"head_top");assert.deepEqual(h.inventory[0].cards,[4372,4372]);
 h.inventory[0].locked=true;assert.equal(chooseLocalCardTrial(ctx,h,flow,rows),null);
});

test("Leiji bulk card optimizer cannot remove survival cards before local one-card validation",async()=>{
 const {protectSurvivalCardPlan}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const h={equipped:{head_top:"h",armor:"a",acc1:"1"},inventory:[{uid:"h",cards:[4372,4372]},{uid:"a",cards:[4386,4386]},{uid:"1",cards:[4144,4054]}]};
 const ctx={cardsRegistry:{4372:{bonuses:[{group:{id:27,value:.08}}]},4386:{bonuses:[{group:{id:93,value:.1}}]},4054:{bonuses:[{group:{id:4,value:60}}]}}};
 const p={head_top:[4148,4148],armor:[4386,4299],acc1:[4144,4331]};
 assert.deepEqual(protectSurvivalCardPlan(ctx,h,p,"raid"),{head_top:[4372,4372],armor:[4386,4299],acc1:[4144,4331]});
 const c={acc1:[4144,4331]};assert.deepEqual(protectSurvivalCardPlan(ctx,h,c,"clear"),{acc1:[4144,4054]});
});

test("Clock cap includes nested weapon presets and boss plans never target mobs",async()=>{
 const {limitRecommendedCards}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 function check(o,mode){
   if(!o||typeof o!=="object")return;
   if(Array.isArray(o))assert.ok(o.filter(i=>i===4626).length<=(mode==="boss"?0:1));
   for(const child of Object.values(o))check(child,mode);
 }
 for(const j of LOADOUT_JOBS)for(const [mode,spec] of Object.entries(j.modes))check(spec,mode);
 const ctx={itemsRegistry:{1219:{id:1219,slot:"weapon"}},cardsRegistry:Object.fromEntries([4626,4305,4140,4137].map(id=>[id,{compound:"weapon"}]))};
 const h={equipped:{weapon:"w"},inventory:[{uid:"w",itemId:1219,cards:[4626,4626,4305,4305]}],cards:{4137:2,4140:2}};
 for(const mode of ["clear","raid","boss"]){
   const plan={weapon:h.inventory[0].cards.slice()};
   assert.ok(limitRecommendedCards(ctx,h,plan,{},mode));
   assert.deepEqual(plan.weapon,mode==="boss"?[4140,4140,4305,4305]:[4626,4137,4305,4305]);
 }
 assert.deepEqual(h.cards,{4137:2,4140:2});
});

test("Card review covers exactly seven fixed and 24 conditional references and preserves locks",async()=>{
 const {reviewCardPlan}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const registry={};
 for(const [id,compound,group,value] of [[4160,"shoes",66,.08],[4175,"accessory",64,.08],[4319,"shoes",4,100],[4137,"weapon",19,.15]]){
   registry[id]={id,compound,bonuses:[{group:{id:group,value}}]};
 }
 registry[4137].bonuses.push({group:{id:1,value:.05}});
 const rows={...globalThis.RO_VERIFIED_LOADOUTS,...globalThis.RO_VERIFIED_ALTERNATIVES};
 let fixed=0,conditional=0;
 for(const [key,row] of Object.entries(rows)){
   const [job,mode,stage]=key.split("/");
   const h={inventory:[],equipped:{},cards:{4175:10,4160:10}};
   for(const [slot,it] of Object.entries(row.gear)){
     h.inventory.push({uid:slot,itemId:it.id,refine:10,cards:it.cards.slice()});h.equipped[slot]=slot;
   }
   const plan={},ctx={cardsRegistry:registry,raidStage:stage};
   const spec={skill:row.focus,skillIds:row.skills,deity:row.deity};
   reviewCardPlan(ctx,h,job,mode,spec,plan);
   if(!Object.keys(plan).length)continue;
   if((job==="clown"||job==="gypsy")&&mode!=="boss"||job==="assassin_cross"&&mode==="boss")fixed++;
   else conditional++;
   for(const [slot,ids] of Object.entries(plan))assert.deepEqual(ids,row.gear[slot].cards,key);
 }
 assert.deepEqual([fixed,conditional],[7,24]);
});
test("Firelock trial needs a matched safe cohort, enough ranged share and stock; unsafe trial rolls back",async()=>{
 const {reviewCardPlan}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const {buildSignature}=await import("../ro-survivors-frontend-2026-12-02/play-tools.js");
 const row=globalThis.RO_VERIFIED_LOADOUTS["sniper/clear"],slot=row.gear.shoes;
 const spec={skill:row.focus,skillIds:row.skills,deity:row.deity};
 const h={job:"hunter",inventory:[{uid:"s",refine:10,itemId:slot.id,cards:slot.cards.slice()}],equipped:{shoes:"s"},cards:{4160:1,300297:1}};
 const ctx={flowStage:"ice_dun03",skillRegistry:{[spec.skill]:{tags:["physical"]}},
   cardsRegistry:{4160:{id:4160,compound:"shoes",bonuses:[{group:{id:66,value:.08}}]},300297:{id:300297,compound:"shoes",bonuses:[{group:{id:1,value:.1}}]}},
   stats:c=>{const original=c.inventory[0].cards[1]===300297;return {damageMult:original?2.1:2,critChance:.5,critMult:2,ext:{xmasRangedPhysicalDamage:original?.1:.2}}}};
 const sample={stage:"ice_dun03",squad:1,mode:"clear",win:true,revives:0,deaths:0,build:buildSignature(h),activeSkills:row.skills,total:100,sums:[[row.focus,100]]};
 const run=(patch={},n=5)=>{const plan={};reviewCardPlan(ctx,h,"sniper","clear",spec,plan,{},Array(n).fill({...sample,...patch}));return plan.shoes};
 assert.deepEqual(run(),[4160,4160]);
 for(const p of [{deaths:1},{revives:1},{shieldMiss:1},{build:"other"},{stage:"other"},{activeSkills:[]},{sums:[[row.focus,20]]}])assert.deepEqual(run(p),slot.cards);
 assert.deepEqual(run({},4),slot.cards);
 h.cards[4160]=0;assert.deepEqual(run(),slot.cards);h.cards[4160]=1;
 h.inventory[0].locked=true;assert.deepEqual(run(),slot.cards);h.inventory[0].locked=false;
 h.inventory[0].cards=[4160,4160];assert.deepEqual(run({build:buildSignature(h),deaths:1}),slot.cards);
});
// Synthetic isolated exact-context evidence; legacy cloud rows cannot authorize swaps.
async function gemFixture(t,{job="wizard",focus="storm_gust",mode="raid",stage="abbey_03",slot="armor",jewels=["b.dr.4","b.dr.4"],stats,mods,recipe={dmg:true,utils:["haste","area"]},primary=["str"]}={}){
 const M=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const L=await import("../ro-survivors-frontend-2026-12-02/standalone-local-learning.js");
 const {buildSignature}=await import("../ro-survivors-frontend-2026-12-02/play-tools.js");
 const values=new Map(),storage={get length(){return values.size},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
 const hero={id:"gem-test",job,level:99,jobLevel:100,stats:{str:99,agi:50,vit:40,int:60,dex:20,luk:20},talents:{x:5},look:{gender:"m"},inventory:[{itemId:1,uid:"gem-item",tier:4,quality:5,refine:10,affixes:[{stat:"skill",skill:focus,value:.2}],cards:[4148],jewels:jewels.slice()}],equipped:{[slot]:"gem-item"},cards:{}};
 const spec={skill:focus,deity:focus,skillIds:[focus],primaryStats:primary,verifiedGear:{[slot]:{id:1,jewels:jewels.slice()}}};
 const config=L.localPartyConfigKey(null),ruleset="gem-v2-test",environment=JSON.stringify({artifact:null,perks:{},pet:null});
 const parse=k=>{const [color,what,util]=k.split(".");return {color,what,util,quality:4}};
 const native={lookup:id=>id===focus?recipe:null,canCraft:(_,g)=>g.what===focus&&(g.color==="r"&&recipe?.dmg||g.color==="y"&&recipe?.utils?.includes(g.util)),canUse:(_,g)=>native.canCraft(_,g)};
 const makeGame=({time=600,dps=100,kills=1200,shield=0,revives=0,win=true,share=100,difficulty=3}={})=>({stageId:stage,difficulty:{pace:2,...(mode==="raid"?{raid:difficulty}:{})},time:0,...(mode==="raid"?{raid:{teamShieldMiss:shield}}:{}),_m7Q:{round:1,plan:{stage,skills:[focus],focus,deity:focus,distance:"auto"}},player:{dead:!win},revivesUsed:revives,perksMax:{revive:0},perksLeft:{revive:0},kills,dmgLog:new Map([[focus,new Map([["physical",dps*time*share/100]])],["other",new Map([["physical",dps*time*(100-share)/100]])]])});
 const localBoss=stage.startsWith("local-mvp:")?stage.slice(10):null,protocol=localBoss?await import("../ro-survivors-frontend-2026-12-02/standalone-world-boss-protocol.js"):null;
 const plan={stage,skills:[focus],focus,deity:focus,distance:"auto"},balance={count:1,hp:15,attack:4.5,defense:2.5,baseExpCap:5000000};
 const bossContext=localBoss?L.localMvpGemContext({bossKey:localBoss,balance,plan,difficulty:{pace:2}},{environment,config,ruleset}):null;
 const context=localBoss?bossContext:L.gemEvidenceContext(makeGame(),{environment,config,ruleset});
 const ctx={raidStage:mode==="raid"?stage:undefined,flowStage:stage,learningStorage:storage,gemEvidenceContext:context,parseJewel:parse,skillJewels:{official:native,lookup:native.lookup},
   skillRegistry:{[focus]:{tags:["physical","melee",...(job==="wizard"?["magic"]:[]),"area"]}},
   stats:c=>({maxHp:1000,damageReduction:.5,regen:10,critChance:.5,critMult:2,haste:1,areaMult:1.4,powerMelee:100,powerMagic:100,powerRanged:100,damageMult:1,...stats?.(c)}),gemSkillStats:c=>mods?.(c)||{[focus]:{}},
   session:{plan:{stage,focus,deity:focus,skills:[focus]}}};
 let now=100000;t.mock.method(Date,"now",()=>++now);
 const record=(h=hero,p={})=>{const g=makeGame(p);if(localBoss){
   const opts={fixed:true,plan,environment,config,ruleset,storage},run={localMvp:true,mode:"dungeon",bossKey:localBoss,balance,over:()=>run.ended};
   Object.assign(g,{stageId:protocol.BOSSES[localBoss].stage,wbRun:run,slots:plan.skills.slice(),runItems:{skillDeity:()=>({item:focus,vals:[1]})}});delete g._m7Q;
   assert.equal(L.beginLocalMvpLearning(g,h,opts),context);g.time=p.time??600;run.ended=p.win===false?"dead":"defeated";run.victoryGameSeconds=g.time;
   L.recordLocalMvpDamage(g,{bossKey:localBoss,damage:(p.dps??100)*g.time,source:focus});L.settleLocalMvpLearning(g,h,p.win!==false,{...opts,environment:p.gemEnvironment??environment});return;
 }L.beginLocalLearning(g,h,{job,mode},{storage,build:buildSignature(h),environment:"legacy",gemEnvironment:environment,config,ruleset});g.time=p.time??600;L.settleLocalLearning(g,h,p.win!==false,{managed:()=>false},{storage,enabled:false,gemEnvironment:p.gemEnvironment??environment});};
 const check=(stock,c=hero,services=ctx,legacy=[])=>M.reviewGemPlan(services,c,mode,spec,{stage},stock,legacy);
 const proof=h=>L.localGemEvidence(h,{mode,stage,focus,deity:focus,context},storage)[0];
 const trial=(move)=>{const c=structuredClone(hero);c.inventory[0].jewels[move.i]=move.key;assert.equal(L.recordGemDecision(c,move,storage),true);return c};
 return {M,L,hero,spec,ctx,context,storage,record,check,proof,trial};
}
test("blue gem trial uses capped effective life, recovery, fresh local evidence and verified rollback",async t=>{
 const f=await gemFixture(t,{stats:c=>({maxHp:c.inventory[0].jewels.includes("b.hp.4")?1250:1000,damageReduction:c.inventory[0].jewels.every(x=>x==="b.dr.4")?.65:.59})});
 assert.equal(f.M.gemLife({maxHp:1000,damageReduction:.9,regen:10,regen5:20,regenPct5:.01}).ehp,2500);
 const legacy=Array.from({length:5},()=>({win:true,deaths:0,revives:0,shieldMiss:0}));assert.equal(f.check({"b.hp.4":1},f.hero,f.ctx,legacy),undefined);
 for(let i=0;i<4;i++)f.record();assert.equal(f.check({"b.hp.4":1}),undefined);f.record();assert.equal(f.proof(f.hero).samples.length,5);
 const move=f.check({"b.hp.4":1});assert.equal(move?.key,"b.hp.4");assert.equal(move.gemAction,"start");
 assert.deepEqual(f.M.recommendedJewelsForSlot({...f.spec,gemTrial:move},"raid","armor"),["b.hp.4","b.dr.4"]);
 assert.equal(f.check({},f.hero),undefined);assert.equal(f.check({"b.hp.4":1},f.hero,{...f.ctx,gemEvidenceContext:null}),undefined);
 const locked=structuredClone(f.hero);locked.inventory[0].jewelLocked=true;assert.equal(f.check({"b.hp.4":1},locked),undefined);
 const manual=structuredClone(f.hero);manual.inventory[0].jewels[0]=move.key;assert.equal(f.check({"b.dr.4":1},manual)?.key,move.key,"manual deviations never auto-revert");
 const trial=f.trial(move);assert.equal(f.check({"b.dr.4":1},trial,{...f.ctx,deferResolvedGemTrial:true})?.key,move.key);
 assert.equal(f.check({"b.dr.4":1},trial,{...f.ctx,gemEvidenceContext:"1".repeat(16)})?.gemAction,"rollback");
 for(let i=0;i<3;i++)f.record(trial,{dps:80,time:700,kills:900});const undo=f.check({"b.dr.4":1},trial);assert.equal(undo?.key,"b.dr.4");assert.equal(undo.gemAction,"rollback");assert.equal(f.check({},trial)?.key,move.key);
 trial.inventory[0].jewels[move.i]=undo.key;assert.equal(f.L.recordGemDecision(trial,undo,f.storage),true);assert.equal(f.check({"b.hp.4":1}),undefined,"known bad variants not started again");
});
test("blue to green uses actual damage family and share, and Martyr HP is not treated as ordinary green DPS",async t=>{
 const f=await gemFixture(t,{mode:"boss",stage:"world_boss",stats:c=>({powerMagic:c.inventory[0].jewels.includes("g.int.4")?110:100,powerMelee:c.inventory[0].jewels.includes("g.str.4")?130:100,damageReduction:c.inventory[0].jewels.includes("g.int.4")?.49:.5})});
 for(let i=0;i<5;i++)f.record();assert.equal(f.check({"g.str.4":1}),undefined);assert.equal(f.check({"g.int.4":1})?.key,"g.int.4");
 const m=await gemFixture(t,{job:"crusader",focus:"advanced_martyr",mode:"boss",stage:"world_boss",stats:c=>({maxHp:c.inventory[0].jewels.includes("b.hp.4")?1300:1000,powerMelee:c.inventory[0].jewels.includes("g.vit.4")?200:100})});
 for(let i=0;i<5;i++)m.record();assert.equal(m.check({"g.vit.4":1}),undefined);assert.equal(m.check({"b.hp.4":1})?.key,"b.hp.4");
});
test("five Abbey orange range trials require exact local coverage, preserve lock and rollback on slower clears",async t=>{
 for(const [job,focus] of [["monk","finger_offensive"],["monk","advanced_palm_strike"],["sage","heavens_drive"],["blacksmith","axe_tornado"],["gunslinger","ground_drift"]]){
  const f=await gemFixture(t,{job,focus,slot:"head_low",jewels:["o.area.4","o.area.4"],stats:c=>{const n=c.inventory[0].jewels.filter(x=>x==="o.critDmg.4").length;return {critMult:2+.2*n,areaMult:1.4-.07*n}}});
  for(let i=0;i<5;i++)f.record();assert.equal(f.check({"o.critDmg.4":1},f.hero,{...f.ctx,gemEvidenceContext:null}),undefined);
  const move=f.check({"o.critDmg.4":1});assert.equal(move?.key,"o.critDmg.4",focus);assert.equal(move.gemAction,"start");
  const trial=f.trial(move);for(let i=0;i<3;i++)f.record(trial,{time:650,dps:95,kills:1100});assert.equal(f.check({"o.area.4":1},trial)?.key,"o.area.4");
 }
});
test("orange katar and red/yellow trials use actual modifiers, not untyped old stats; recipes and share gate",async t=>{
 const o=await gemFixture(t,{job:"assassin",focus:"sonic_blow",mode:"boss",stage:"world_boss",slot:"head_mid",jewels:["o.crit.4","o.crit.4"],stats:c=>{const n=c.inventory[0].jewels.filter(x=>x==="o.critDmg.4").length;return {critChance:1.05-.06*n,critChanceScale:2,critMult:3+.15*n}}});
 for(let i=0;i<5;i++)o.record();assert.equal(o.check({"o.critDmg.4":1})?.key,"o.critDmg.4");
 const r=await gemFixture(t,{job:"hunter",focus:"beast_strafing",mode:"boss",stage:"world_boss",slot:"weapon",jewels:["g.dex.4","g.dex.4"],mods:c=>({beast_strafing:{dmg:c.inventory[0].jewels.includes("r.beast_strafing.4")?.24:0}})});
 for(let i=0;i<5;i++)r.record(undefined,{share:90});assert.equal(r.check({"r.beast_strafing.4":1})?.key,"r.beast_strafing.4");assert.equal(r.check({"r.other.4":1}),undefined);
 assert.equal(r.check({"r.beast_strafing.4":1},r.hero,{...r.ctx,gemSkillStats:undefined}),undefined);
 const y=await gemFixture(t,{job:"hunter",focus:"beast_strafing",mode:"clear",stage:"ice_dun03",slot:"acc1",jewels:["y.beast_strafing.haste.4","y.beast_strafing.haste.4"],mods:c=>({beast_strafing:{cd:c.inventory[0].jewels.includes("y.beast_strafing.area.4")?.12:.24,area:c.inventory[0].jewels.includes("y.beast_strafing.area.4")?.18:0}})});
 for(let i=0;i<5;i++)y.record(undefined,{kills:i<3?1200:600});assert.equal(y.check({"y.beast_strafing.area.4":1})?.key,"y.beast_strafing.area.4");
 const no=await gemFixture(t,{job:"ninja",focus:"kunai",slot:"weapon",jewels:["g.dex.4","g.dex.4"],recipe:null,mods:c=>({kunai:{dmg:.5}})});for(let i=0;i<5;i++)no.record();assert.equal(no.check({"r.kunai.4":1}),undefined);
});
test("resolved gem transaction writes one socket and stock only, stages its receipt, and restores on failed durable commit",async t=>{
 const M=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");const L=await import("../ro-survivors-frontend-2026-12-02/standalone-local-learning.js");
 const {buildSignature}=await import("../ro-survivors-frontend-2026-12-02/play-tools.js");const row=globalThis.RO_VERIFIED_LOADOUTS["sniper/boss"],focus=row.focus,stage="world_boss";
 const hero={id:"gem-native-draft",job:"hunter",advancedJob:"sniper",level:99,jobLevel:100,stats:structuredClone(row.attributes),talents:structuredClone(row.talents),look:{gender:"m"},cards:{},equipped:{},inventory:[]};
 for(const [slot,g] of Object.entries(row.gear)){const it={uid:"owned-"+slot,itemId:g.id,tier:4,quality:5,refine:10,affixes:[...g.roll.map(a=>({...a})),{stat:"skill",skill:g.affix,value:.2}],cards:g.cards.slice(),jewels:g.jewels.slice()};hero.inventory.push(it);hero.equipped[slot]=it.uid;}
 const m=new Map(),storage={get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};
 storage.setItem("leiji.loadout.v1."+hero.id,JSON.stringify({jobId:"sniper",mode:"boss",skills:row.skills,skill:focus,deity:focus}));
 const config=L.localPartyConfigKey(null),environment=JSON.stringify({artifact:null,perks:{},pet:null}),ruleset="exact-draft-test",plan={stage,skills:row.skills.slice(),focus,deity:row.deity,distance:"auto"};let now=200000;t.mock.method(Date,"now",()=>++now);
 const game=()=>({stageId:stage,difficulty:{pace:2},time:0,_m7Q:{round:1,plan},player:{dead:false},revivesUsed:0,perksMax:{revive:0},perksLeft:{revive:0},kills:0,dmgLog:new Map([[focus,new Map([["physical",60000]])]])});
 for(let i=0;i<5;i++){const g=game();L.beginLocalLearning(g,hero,{job:"sniper",mode:"boss"},{storage,build:buildSignature(hero),environment:"legacy",gemEnvironment:environment,config,ruleset});g.time=600;L.settleLocalLearning(g,hero,true,{managed:()=>false},{storage,enabled:false,gemEnvironment:environment});}
 const context=L.gemEvidenceContext(game(),{environment,config,ruleset}),parse=k=>{const [color,what,util]=k.split(".");return {color,what,util,quality:4}},native={lookup:id=>id===focus?{dmg:true,utils:["haste"]}:null,canCraft:(_,g)=>g.what===focus,canUse:(_,g)=>g.what===focus};
 let account={jewels:{"g.dex.4":1},kafra:123},reject=false,commits=0;
 const stats=c=>{const n=c.inventory.flatMap(it=>it.jewels).filter(k=>k==="g.dex.4").length;return {maxHp:1000,damageReduction:n?.49:.5,regen:10,critChance:.7,critMult:3,haste:1,damageMult:1,powerRanged:n?110:100,areaMult:1.4};};
 const ctx={session:{plan},storage,learningStorage:storage,gemEvidenceContext:context,stats,gemSkillStats:()=>({[focus]:{dmg:3,cd:.4}}),skillRegistry:{[focus]:{tags:["physical","projectile","single"]}},skillJewels:{official:native,lookup:native.lookup},parseJewel:parse,
   readAccount:()=>account,beginLoadout:()=>async(_,draft,stash)=>{commits++;if(reject)return false;account=structuredClone(stash);return true;}};
 const before=structuredClone(hero),beforeAccount=structuredClone(account),beforeProof=storage.getItem(L.LOCAL_LEARNING_KEY);
 reject=true;await assert.rejects(()=>M.adjustResolvedGem(ctx,hero,stage,{},false));assert.deepEqual(hero,before);assert.deepEqual(account,beforeAccount);assert.equal(storage.getItem(L.LOCAL_LEARNING_KEY),beforeProof);
 reject=false;assert.equal(await M.adjustResolvedGem(ctx,hero,stage,{},false),true);assert.equal(commits,2);
 const receipt=L.localGemTrial(hero,{focus,deity:row.deity},storage);assert.ok(receipt);assert.equal(receipt.key,"g.dex.4");
 const restored=structuredClone(hero),item=restored.inventory.find(it=>it.uid===restored.equipped[receipt.slot]);item.jewels[receipt.index]=receipt.base;assert.deepEqual(restored,before,"only one socket changes");
 assert.equal(account.jewels[receipt.base],1);assert.equal(account.jewels[receipt.key],undefined);assert.equal(account.kafra,beforeAccount.kafra);assert.deepEqual(plan,{stage,skills:row.skills,focus,deity:row.deity,distance:"auto"});
 assert.equal(await M.adjustResolvedGem({...ctx,rollbackOnly:true},hero,stage,{},false),true);assert.deepEqual(hero,before);assert.equal(account.jewels[receipt.key],1);assert.equal(account.jewels[receipt.base],undefined);assert.equal(L.localGemTrial(hero,{focus,deity:row.deity},storage),null);
});
test("manual focus alignment uses actual native recipe/fallback and never overwrites a locked socket",async()=>{
 const {alignFocusJewels,reconcileFocusSockets}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const hero={job:"wizard",equipped:{weapon:"weapon"},inventory:[{uid:"weapon",itemId:1,tier:4,quality:5,jewelLocked:true,jewels:["r.pierce.4","r.pierce.4"]}]};
 const spec={verifiedFocus:"pierce",verifiedGear:{weapon:{id:1,jewels:["r.pierce.4","r.pierce.4"]}},gear:{weapon:[1]},skill:"storm_gust",deity:"storm_gust",skillIds:["storm_gust"],primaryStats:["str"]};
 const ctx={skillRegistry:{storm_gust:{tags:["magic","area"]}},skillJewels:{lookup:()=>null,official:{lookup:()=>null,canCraft:()=>false,canUse:()=>false}},parseJewel:k=>({color:k[0],what:k.split(".")[1]}),jewelHoles:()=>2};
 const aligned=alignFocusJewels(ctx,hero,spec,"boss");assert.deepEqual(aligned.gemPrimaryStats,["int"]);assert.deepEqual(aligned.testedJewels.weapon,["g.int.4","g.int.4"]);
 assert.deepEqual(spec.verifiedGear.weapon.jewels,["r.pierce.4","r.pierce.4"]);const stock={"g.int.4":2};const before=structuredClone(hero);
 const result=reconcileFocusSockets(ctx,hero,aligned,"boss",stock,()=>{throw Error("locked gems must not be released")});assert.equal(result.changed,0);assert.equal(result.missing.length,2);assert.deepEqual(hero,before);assert.deepEqual(stock,{"g.int.4":2});
});
test("gem acceptance needs five token-bound candidate runs; defensive effective-life gain can retain neutral outcomes",async t=>{
 const f=await gemFixture(t,{stats:c=>({maxHp:c.inventory[0].jewels.includes("b.hp.4")?1250:1000,damageReduction:.5})});
 for(let i=0;i<5;i++)f.record();const move=f.check({"b.hp.4":1});assert.ok(move.defensiveBenefit>.01);
 const trial=f.trial(move);for(let i=0;i<4;i++)f.record(trial);assert.equal(f.check({"b.dr.4":1},trial).gemAction,undefined);
 f.record(trial);const accept=f.check({"b.dr.4":1},trial);assert.equal(accept?.gemAction,"accept");assert.equal(f.L.recordGemDecision(trial,accept,f.storage),true);
 assert.equal(f.L.localGemTrial(trial,{focus:f.spec.skill,deity:f.spec.deity},f.storage).status,"accepted");
 const contextSwitch=f.check({"b.dr.4":1},trial,{...f.ctx,gemEvidenceContext:"9".repeat(16)});assert.equal(contextSwitch.gemAction,"rollback");
});
test("owned gem receipts rollback on evicted or invalid evidence while waiting for first result holds",async t=>{
 const f=await gemFixture(t,{stats:c=>({maxHp:c.inventory[0].jewels.includes("b.hp.4")?1250:1000,damageReduction:.5})});
 for(let i=0;i<5;i++)f.record();const move=f.check({"b.hp.4":1}),trial=f.trial(move),baseStock={"b.dr.4":1};
 assert.equal(f.check(baseStock,trial)?.gemAction,undefined,"valid baseline awaits first candidate result");
 const saved=f.storage.getItem(f.L.LOCAL_LEARNING_KEY),data=JSON.parse(saved);data.gemGroups=[];
 f.storage.setItem(f.L.LOCAL_LEARNING_KEY,JSON.stringify(data));assert.equal(f.proof(f.hero),undefined);assert.equal(f.check(baseStock,trial)?.gemAction,"rollback");
 assert.equal(f.check({},trial)?.gemAction,undefined,"stock unavailable");
 const locked=structuredClone(trial);locked.inventory[0].jewelLocked=true;assert.equal(f.check(baseStock,locked)?.gemAction,undefined);
 delete data.gemTrials[trial.id];f.storage.setItem(f.L.LOCAL_LEARNING_KEY,JSON.stringify(data));assert.equal(f.check(baseStock,trial)?.gemAction,undefined,"no receipt means never undo manually changed sockets");
 f.storage.setItem(f.L.LOCAL_LEARNING_KEY,saved);f.record(trial,{gemEnvironment:"changed during combat"});assert.equal(f.proof(trial).invalid,true);assert.equal(f.proof(trial).samples.length,0);assert.equal(f.check(baseStock,trial)?.gemAction,"rollback");
});

test("local MVP optional gem review rejects nonowner/wrong boss stage and all modeled life loss",async t=>{
 const f=await gemFixture(t,{mode:"boss",stage:"local-mvp:maya",stats:c=>({powerMagic:c.inventory[0].jewels.includes("g.int.4")?120:100,damageReduction:c.inventory[0].jewels.includes("g.int.4")?.49:.5})});
 for(let i=0;i<5;i++)f.record();const local={...f.ctx,localMvp:true,isOwner:true};
 assert.equal(f.check({"g.int.4":1},f.hero,local),undefined,"local MVP must preserve both capped EHP and 30s recovery");
 assert.equal(f.check({"g.int.4":1},f.hero,f.ctx),undefined,"local boss evidence cannot enter ordinary training policy");
 const safe={...local,stats:c=>({...f.ctx.stats(c),damageReduction:.5})};
 assert.equal(f.check({"g.int.4":1},f.hero,safe)?.key,"g.int.4");
 assert.equal(f.check({"g.int.4":1},f.hero,{...safe,isOwner:false}),undefined);
 assert.equal(f.check({"g.int.4":1},f.hero,{...safe,flowStage:"local-mvp:phreeoni",session:{plan:{...safe.session.plan,stage:"local-mvp:phreeoni"}}}),undefined);
 assert.equal(f.check({"g.int.4":1},f.hero,{...safe,session:{plan:{...safe.session.plan,stage:"local-mvp:phreeoni"}}}),undefined);
});
test("local MVP boss plan requires actual applied matching verified row and native skill permissions",async()=>{
 const M=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js"),row=globalThis.RO_VERIFIED_LOADOUTS["sniper/boss"];
 const hero={id:"local-mvp-boss-plan",job:"hunter",advancedJob:"sniper",equipped:{},inventory:[]};
 for(const [slot,g] of Object.entries(row.gear)){hero.equipped[slot]="mvp-"+slot;hero.inventory.push({uid:"mvp-"+slot,itemId:g.id,jewels:g.jewels.slice()})}
 const rec={jobId:"sniper",mode:"boss",skills:row.skills,skill:row.focus,deity:row.deity},storage={getItem:()=>JSON.stringify(rec)};
 const flowSkills=()=>new Map(row.skills.map(id=>[id,{deity:id===row.deity,starting:false}]));
 const plan=M.localMvpBossPlan(hero,storage,flowSkills);assert.deepEqual(plan?.skills,row.skills);assert.equal(plan.focus,row.focus);assert.equal(plan.deity,row.deity);
 plan.skills.pop();assert.deepEqual(rec.skills,row.skills);
 assert.equal(M.localMvpBossPlan(hero,storage,()=>new Map()),null);
 assert.equal(M.localMvpBossPlan(hero,storage,()=>new Map([...flowSkills(),["mandatory_other",{starting:true}]])),null);
 const bad=structuredClone(hero);bad.inventory[0].itemId=-1;assert.equal(M.localMvpBossPlan(bad,storage,flowSkills),null);
 rec.mode="clear";assert.equal(M.localMvpBossPlan(hero,storage,flowSkills),null);rec.mode="boss";
 rec.skill="other";assert.equal(M.localMvpBossPlan(hero,storage,flowSkills),null);
});

test("optional local MVP preflight uses native boss proof and touches one owned gem only",async t=>{
 const M=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js"),L=await import("../ro-survivors-frontend-2026-12-02/standalone-local-learning.js"),P=await import("../ro-survivors-frontend-2026-12-02/standalone-world-boss-protocol.js");
 const row=globalThis.RO_VERIFIED_LOADOUTS["sniper/boss"],focus=row.focus,bossKey="maya",stage=L.localMvpEvidenceStage(bossKey);
 const hero={id:"mvp-gem-native-draft",job:"hunter",advancedJob:"sniper",level:99,jobLevel:100,stats:structuredClone(row.attributes),talents:structuredClone(row.talents),look:{gender:"m"},cards:{},equipped:{},inventory:[]};
 for(const [slot,g] of Object.entries(row.gear)){const it={uid:"mvp-owned-"+slot,itemId:g.id,tier:4,quality:5,refine:10,affixes:[...g.roll.map(a=>({...a})),{stat:"skill",skill:g.affix,value:.2}],cards:g.cards.slice(),jewels:g.jewels.slice()};hero.inventory.push(it);hero.equipped[slot]=it.uid;}
 const values=new Map(),storage={get length(){return values.size},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
 storage.setItem("leiji.loadout.v1."+hero.id,JSON.stringify({jobId:"sniper",mode:"boss",skills:row.skills,skill:focus,deity:row.deity}));
 const config=L.localPartyConfigKey(null),environment=JSON.stringify({artifact:null,perks:{},pet:null}),ruleset="mvp-evidence-test",plan={stage,skills:row.skills.slice(),focus,deity:row.deity,distance:"manual"},difficulty={pace:P.WORLD_BOSS_PACE},balance={count:1,hp:15,attack:4.5,defense:2.5,baseExpCap:5000000};let now=300000;t.mock.method(Date,"now",()=>++now);
 const context=L.localMvpGemContext({bossKey,balance,plan,difficulty},{environment,config,ruleset}),opts={fixed:true,plan,environment,config,ruleset,storage};
 function record(h,dps=100,dead=false){const run={localMvp:true,mode:"dungeon",bossKey,balance,over:()=>run.ended},g={wbRun:run,stageId:P.BOSSES[bossKey].stage,time:0,difficulty,slots:plan.skills.slice(),runItems:{skillDeity:()=>({item:plan.deity,vals:[1]})},player:{dead},revivesUsed:0};assert.equal(L.beginLocalMvpLearning(g,h,opts),context);g.time=600;run.ended=dead?"dead":"defeated";run.victoryGameSeconds=g.time;assert.equal(L.recordLocalMvpDamage(g,{bossKey,damage:dps*g.time,source:focus}),true);assert.ok(L.settleLocalMvpLearning(g,h,!dead,opts));}
 for(let i=0;i<5;i++)record(hero);
 const parse=k=>{const [color,what,util]=k.split(".");return {color,what,util,quality:4}},native={lookup:id=>id===focus?{dmg:true,utils:["haste"]}:null,canCraft:(_,g)=>g.what===focus,canUse:(_,g)=>g.what===focus};
 let account={jewels:{"g.dex.4":1},kafra:123},commits=0;
 const stats=c=>{const n=c.inventory.flatMap(it=>it.jewels).filter(k=>k==="g.dex.4").length;return {maxHp:1000,damageReduction:.5,regen:10,critChance:.7,critMult:3,haste:1,damageMult:1,powerRanged:n?110:100,areaMult:1.4};};
 const ctx={localMvp:true,isOwner:true,session:{plan},storage,learningStorage:storage,gemEvidenceContext:context,stats,gemSkillStats:()=>({[focus]:{dmg:3,cd:.4}}),skillRegistry:{[focus]:{tags:["physical","projectile","single"]}},skillJewels:{official:native,lookup:native.lookup},parseJewel:parse,flowSkills:()=>new Map(plan.skills.map(id=>[id,{deity:id===plan.deity,starting:false}])),readAccount:()=>account,beginLoadout:()=>async(_,draft,stash)=>{commits++;account=structuredClone(stash);return true;}};
 const before=structuredClone(hero),beforeAccount=structuredClone(account),beforePlan=structuredClone(plan);
 for(const bad of [{...ctx,isOwner:false},{...ctx,localMvp:false},{...ctx,flowSkills:()=>new Map()},{...ctx,gemEvidenceContext:null}])assert.equal(await M.adjustResolvedGem(bad,hero,stage,difficulty),false);
 assert.equal(commits,0);assert.deepEqual(hero,before);assert.deepEqual(account,beforeAccount);
 assert.equal(await M.adjustResolvedGem(ctx,hero,stage,difficulty),true);assert.equal(commits,1);
 const receipt=L.localGemTrial(hero,{focus,deity:plan.deity},storage);assert.ok(receipt);assert.equal(receipt.stage,stage);assert.equal(receipt.key,"g.dex.4");assert.deepEqual(plan,beforePlan);
 const restored=structuredClone(hero),item=restored.inventory.find(it=>it.uid===restored.equipped[receipt.slot]);item.jewels[receipt.index]=receipt.base;assert.deepEqual(restored,before);assert.equal(account.jewels[receipt.base],1);assert.equal(account.jewels[receipt.key],undefined);
 record(hero,90,true);assert.equal(await M.adjustResolvedGem(ctx,hero,stage,difficulty),true);assert.equal(commits,2);assert.deepEqual(hero,before);assert.deepEqual(account,beforeAccount);assert.deepEqual(plan,beforePlan);assert.equal(L.localGemTrial(hero,{focus,deity:plan.deity},storage),null);
});

test("all 51 NPC flows accept both resolved and callable learning rulesets without discarding evidence",async()=>{
  const {resolveLearningRuleset}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const key="7e733d390-equipment-focus-v2-shield-telemetry";
  let count=0;
  for(const job of LOADOUT_JOBS)for(const mode of Object.keys(job.modes)){
    const ctx={job:job.id,mode,learningRuleset:key};
    assert.equal(resolveLearningRuleset(ctx),key);assert.equal(resolveLearningRuleset({...ctx,learningRuleset:()=>key}),key);count++;
  }
  assert.equal(count,51);assert.equal(resolveLearningRuleset({}),"");assert.equal(resolveLearningRuleset({learningRuleset:null}),"");
  const source=fs.readFileSync(new URL("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js",import.meta.url),"utf8");
  assert(!source.includes("ctx.learningRuleset?.()"));assert(source.includes('ruleset:resolveLearningRuleset(ctx),difficulty'));
});
