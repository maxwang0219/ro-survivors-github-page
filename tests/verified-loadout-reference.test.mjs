import assert from "node:assert/strict";
import test from "node:test";
import {LOADOUT_JOBS} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js";
import {rankedFlow,raidVariant,stageBuild,bossFocusIds,raidFocusIds,flowWeapons,slotSkills} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
const data=globalThis.RO_VERIFIED_LOADOUTS;
const spend=stats=>Object.values(stats).reduce((n,v)=>n+Array.from({length:v-1},(_,a)=>2+Math.floor(a/10)).reduce((a,b)=>a+b,0),0);
test("70 measured references cover all three flows, both raids and both Assassin layouts",()=>{
  const keys=[];
  for(const job of LOADOUT_JOBS){
    keys.push(job.id+"/clear",job.id+"/boss");
    for(const stage of ["abyss_03","abbey_03"]){
      keys.push(job.id+"/raid/"+stage);
      if(job.id==="assassin_cross")keys.push(job.id+"/raid/"+stage+"/dual");
    }
  }
  assert.deepEqual(Object.keys(data).sort(),keys.sort());
  assert.equal(keys.length,70);
  for(const [key,r] of Object.entries(data)){
    assert.equal(r.focus,r.deity,key);
    assert.ok(r.skills.length>=1&&r.skills.length<=5&&r.skills.includes(r.focus),key);
    assert.equal(new Set(r.skills).size,r.skills.length,key);
    assert.equal(r.direct,Object.values(r.gear).filter(x=>x.affix===r.focus).length,key);
    if(r.focus.startsWith("advanced_"))assert.equal(r.direct,0,key);
    else assert.ok(r.direct>0&&r.direct<=Object.keys(r.gear).length,key);
    assert.ok(spend(r.attributes)<=1273&&spend(r.attributes70)<=710,key);
    for(const it of Object.values(r.gear)){
      assert.equal(it.cards.length,it.cardNames.length,key);
      assert.equal(it.jewels.length,2,key);
      assert.ok(it.jewels.every(g=>g.endsWith(".4")),key);
      if(r.gear.weapon.roll){
        assert.equal(it.roll?.length,4,key+" #"+it.id);
        assert.equal(new Set(it.roll.map(a=>a.stat)).size,4,key+" duplicate affix");
        assert.ok(it.roll.slice(0,2).every(a=>["str","agi","vit","int","dex","luk"].includes(a.stat)&&a.value===4),key);
        assert.ok(["crit","cd","area","pierce"].includes(it.roll[2].stat)&&it.roll[2].value>0,key);
        assert.ok(["armor","hp","spd","flee","discovery"].includes(it.roll[3].stat)&&it.roll[3].value>0,key);
        assert.ok(Array.isArray(it.star),key);
        assert.ok(it.affix==="basic"||r.skills.includes(it.affix)||it.inactive,key);
      }
    }
    assert.ok(r.talentPositions.every(t=>r.talents[t.id]===t.rank),key);
    if(r.gear.weapon.roll){
      assert.ok(r.metrics.distinctFinalists>=2,key);
      assert.equal(r.metrics.runs,key.endsWith("/boss")?20:5,key);
      if(key.endsWith("/boss")) assert.equal(r.metrics.medians.length,4,key);
    }
  }
});
test("automatic preview uses the shared reference rather than legacy single-skill rankings",()=>{
  for(const [key,r] of Object.entries(data)){
    const [id,mode,stage,dual]=key.split("/"),job=LOADOUT_JOBS.find(j=>j.id===id);
    const selected=stageBuild(dual?raidVariant(job,1):job,mode,stage);
    const opts=new Map(r.skills.map(id=>[id,{deity:true}]));
    const ctx={flowSkills:()=>opts,skillRegistry:{},skillChoices:{},raidStage:stage,flowStage:stage};
    // Full-roll auto selections replace the legacy weapon layout before
    // ranking. The native browser test separately verifies those transitions,
    // including the actual socket/write path, for every profile.
    const base=r.gear.weapon.roll?{...selected.modes[mode],
      gear:Object.fromEntries(Object.entries(r.gear).map(([slot,it])=>[slot,[it.id]])),
      twoHand:!r.gear.shield,verifiedGear:r.gear,
      skill:r.focus,deity:r.deity,skillIds:r.skills}:selected.modes[mode];
    const spec=rankedFlow(ctx,{},selected,mode,base);
    assert.equal(spec.skill,r.focus,key);
    assert.equal(spec.deity,r.deity,key);
    assert.deepEqual(spec.skillIds,r.skills,key);
    assert.equal(spec.manualPick,false,key);
    if(mode==="raid")assert.ok(raidFocusIds(id).includes(r.focus),key);
    if(mode==="boss")assert.ok(bossFocusIds(id).includes(r.focus),key);
  }
});
test("fixed dual dagger plan never receives INT poison creation",()=>{
  for(const key of ["assassin_cross/clear","assassin_cross/raid/abyss_03/dual","assassin_cross/raid/abbey_03/dual"]){
    const r=data[key];assert.equal(r.focus,"venom_knife");assert.ok(!r.skills.includes("advanced_create_poison"));assert.ok(r.gear.shield);assert.equal(r.direct,10);
    for(const item of [r.gear.weapon,r.gear.shield]){
      assert.equal(item.id,1219);assert.equal(item.affix,"venom_knife");assert.equal(item.cards.length,4);
    }
  }
});

test("all four no-affix advanced alternatives share the original kit and only replace skill jewels",()=>{
  const options=globalThis.RO_VERIFIED_ALTERNATIVES;
  const shared=Object.entries(options).filter(([,r])=>r.metrics?.sharedGear);
  assert.deepEqual(shared.map(([k])=>k).sort(),[
    "champion/boss/investigate","champion/raid/abbey_03/tiger","champion/raid/abyss_03/tiger","sniper/raid/abbey_03/clear-kit"
  ].sort());
  for(const [key,row] of shared){
    const main=data[key.slice(0,key.lastIndexOf("/"))];
    assert.equal(row.direct,0,key);assert.equal(row.focus,row.deity,key);
    assert.deepEqual(new Set(row.skills),new Set(main.skills),key);
    assert.deepEqual(row.talents,main.talents,key);assert.deepEqual(row.attributes,main.attributes,key);
    for(const [slot,g] of Object.entries(row.gear)){
      for(const f of ["id","affix","roll","cards","star"])assert.deepEqual(g[f],main.gear[slot][f],key+" "+slot+" "+f);
      assert.ok(g.jewels.every(j=>!/^([ry])\./.test(j)||j.split(".")[1]===row.focus),key+" "+slot);
    }
  }
});

test("every built-in reference fixes Osiris in accessory1 socket1",()=>{
  for(const [key,row] of Object.entries({...data,...globalThis.RO_VERIFIED_ALTERNATIVES})){
    assert.equal(row.gear.acc1.cards[0],4144,key);
    assert.equal([...row.gear.acc1.cards,...row.gear.acc2.cards].filter(id=>id===4144).length,1,key);
    if(key.includes("/raid/"))assert.equal(row.gear.armor.cards[0],4386,key);
  }
});

test("Instant kits never pre-bind Beelzebub in any default or alternative",()=>{
  // Native v2.16.0 skill factories with positive castTime, including advanced variants.
  const spells=new Set(["firebolt","coldbolt","lightning","soul_strike","napalm","fire_wall","frost_diver","thunderstorm","arrow_repel","holy_light","decrease_agi","signum_crucis","aqua_benedicta","huuma","flaming_petals","lightning_strike","ground_drift","tracking","grand_cross","meteor_storm","fire_pillar","frost_nova","storm_gust","jupitel_thunder","lord_of_vermilion","volcano","deluge","earth_spike","heavens_drive","benedictio","magnus_exorcismus","asura_strike","esma","estin","estun","advanced_spiral","advanced_gravity","advanced_soul_rend","advanced_acid_bomb","advanced_magic_crasher","advanced_ganbantein","advanced_pressure"]);
  for(const [key,row] of Object.entries({...globalThis.RO_VERIFIED_LOADOUTS,...globalThis.RO_VERIFIED_ALTERNATIVES})){
    if(!row.skills.some(k=>spells.has(k)))
      assert.ok(![...row.gear.acc1.cards,...row.gear.acc2.cards].includes(4145),key);
  }
});

test("Creator uses the clear hammer and shield in both raids",()=>{
  for(const stage of ["abyss_03","abbey_03"]){
    const row=data["creator/raid/"+stage];
    for(const slot of ["weapon","shield"])assert.deepEqual(row.gear[slot],data["creator/clear"].gear[slot]);
    assert.equal(row.direct,10);
    assert.equal(row.gear.armor.cards[0],4386);
  }
});

test("Lord Knight swords use 1138 and boss variants use two-handed 1477",()=>{
  for(const [key,row] of Object.entries({...data,...globalThis.RO_VERIFIED_ALTERNATIVES})){
    if(key.startsWith("lord_knight/"))assert.equal(row.gear.weapon.id,key.includes("/boss")?1477:1138,key);
    if(key.startsWith("lord_knight/boss")){assert.ok(!row.gear.shield);assert.equal(row.direct,9);}
  }
});

test("all 48 raid defaults and alternatives exactly copy both clear accessory card sockets", async()=>{
  const {copyClearRaidAccessories,canCopyRaidAccessories,hasCopiedRaidAccessories}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const all={...data,...globalThis.RO_VERIFIED_ALTERNATIVES};
  const raids=Object.entries(all).filter(([key])=>key.includes("/raid/"));
  assert.equal(raids.length,48);
  for(const [key,row] of raids){
    const job={id:key.split("/")[0]},clear=data[job.id+"/clear"].gear;
    const prior={acc1:[4144,4384],acc2:[4225,4225],armor:[4386,4419]};
    const expected=copyClearRaidAccessories(job,"raid",prior);
    for(const slot of ["acc1","acc2"]){
      assert.deepEqual(row.gear[slot].cards,clear[slot].cards,key);
      assert.deepEqual(row.gear[slot].cardNames,clear[slot].cardNames,key);
      assert.deepEqual(expected[slot],clear[slot].cards,key);
      assert.notEqual(expected[slot],clear[slot].cards,key);
    }
    assert.deepEqual(expected.armor,prior.armor);
    assert.equal(copyClearRaidAccessories(job,"boss",prior),prior);
    const inv=[{uid:"one",cards:[null,null]},{uid:"two",cards:[null,null]}],hero={inventory:inv,equipped:{acc1:"one",acc2:"two"},cards:{}};
    const registry={};for(const id of [...expected.acc1,...expected.acc2]){registry[id]={compound:"accessory"};hero.cards[id]=(hero.cards[id]||0)+1;}
    const ctx={cardsRegistry:registry};
    assert.equal(canCopyRaidAccessories(ctx,hero,expected),true,key);
    hero.cards[expected.acc1[0]]--;
    assert.equal(canCopyRaidAccessories(ctx,hero,expected),false,key+" missing stock");
    hero.cards[expected.acc1[0]]++;
    inv[0].locked=true;
    assert.equal(canCopyRaidAccessories(ctx,hero,expected),false,key+" lock");
    delete inv[0].locked;
    inv[0].cards=expected.acc1.slice();inv[1].cards=expected.acc2.slice();hero.cards={};
    assert.equal(canCopyRaidAccessories(ctx,hero,expected),true,key+" reuse existing");
    assert.equal(hasCopiedRaidAccessories(hero,job),true,key);
    inv[1].cards[0]=null;
    assert.equal(hasCopiedRaidAccessories(hero,job),false,key);
  }
});

// The full verified row is the single source for each slot, even when
// rankedFlow is reached directly without fullVerifiedEntry having seeded it.
test("all 89 verified ranking paths replace obsolete weapon/body/slot affixes",()=>{
  const all={...data,...globalThis.RO_VERIFIED_ALTERNATIVES,...globalThis.RO_KNIGHT_VARIANTS};
  assert.equal(Object.keys(all).length,89);
  for(const [key,row] of Object.entries(all)){
    const parts=key.split("/"),[id,mode]=parts,stage=mode==="raid"?parts[2]:undefined;
    const isDual=mode==="raid"&&parts[3]==="dual",isDefault=Object.hasOwn(data,key);
    const option=isDefault?null:parts.at(-1);
    const selected=stageBuild(isDual?raidVariant(LOADOUT_JOBS.find(j=>j.id===id),1):LOADOUT_JOBS.find(j=>j.id===id),mode,stage);
    const opts=new Map(row.skills.map(skill=>[skill,{deity:true}]));
    const ctx={flowSkills:()=>opts,skillRegistry:{},skillChoices:option?{[id+"/"+mode]:option}:{},raidStage:stage};
    // Deliberately retain stale legacy fields, not the pre-baked affixes.
    const base={...selected.modes[mode],gear:Object.fromEntries(Object.entries(row.gear).map(([slot,g])=>[slot,[g.id]])),
      twoHand:!row.gear.shield,verifiedGear:row.gear};
    for(const actual of [false,true]){
      const ranked=rankedFlow(ctx,{},selected,mode,base,actual);
      assert.deepEqual(ranked.skillIds,row.skills,key);
      assert.equal(ranked.skill,row.focus,key);
      assert.equal(ranked.deity,row.deity,key);
      assert.deepEqual(ranked.verifiedBalanceRevision,row.balanceRevision,key);
      if(row.balanceRevision)assert.match(ranked.calibration.skillReason,/v2\.18.*歷史參考/);
      const expected=Object.fromEntries(Object.entries(row.gear).map(([slot,g])=>[slot,[g.affix]]));
      assert.deepEqual(ranked.slotAffixes,expected,key);
      assert.deepEqual(ranked.weaponSkills,expected.weapon,key);
      assert.deepEqual(ranked.gearSkills,expected.armor,key);
      assert.equal(ranked.gearSkill,expected.weapon[0],key);
      for(const [slot,ids] of Object.entries(expected))assert.deepEqual(slotSkills(ranked,slot),ids,key+" "+slot);
      assert.deepEqual(ranked.inactiveAffixes,Object.entries(row.gear).filter(([,g])=>g.inactive).map(([slot])=>slot),key);
    }
  }
});

test("same-family fixed weapon stays selected while skill, deity and verified slot affixes remain consistent",()=>{
  const row=data["sniper/clear"],job=LOADOUT_JOBS.find(j=>j.id==="sniper"),hero={id:"isolated",job:job.baseJob};
  const fixedId=1722; // existing alternate bow; mock pool isolates the selection contract
  const base={...job.modes.clear,gear:Object.fromEntries(Object.entries(row.gear).map(([slot,g])=>[slot,[g.id]])),
    twoHand:!row.gear.shield,verifiedGear:row.gear,skill:row.focus,deity:row.deity,skillIds:row.skills,
    slotAffixes:Object.fromEntries(Object.entries(row.gear).map(([slot,g])=>[slot,[g.affix]]))};
  // Bows are enforced by the real selector; use the native bow/weapon family label.
  const def={id:row.gear.weapon.id,slot:"weapon",wtype:"활"};
  const key="ro-survivors.weapon.v1.isolated.sniper.clear";
  const ctx={flowSkills:()=>new Map(row.skills.map(id=>[id,{deity:true}])),skillRegistry:{},skillChoices:{},
    weaponCatalog:()=>[row.gear.weapon.id,fixedId],itemsRegistry:{[row.gear.weapon.id]:def,[fixedId]:{...def,id:fixedId}},
    canUseWeapon:()=>true,twoHand:()=>true,gearRules:{pool:()=>[row.gear.weapon.affix]},pendingWeapons:{[key]:String(fixedId)}};
  const selected=flowWeapons(ctx,hero,"sniper","clear",base);
  assert.equal(selected.choice?.id,fixedId);
  const ranked=rankedFlow(ctx,hero,job,"clear",selected.spec,true);
  assert.equal(ranked.gear.weapon[0],fixedId);
  assert.equal(ranked.verifiedGear.weapon.id,row.gear.weapon.id,"must not relabel original evidence");
  assert.equal(ranked.gearSkill,row.gear.weapon.affix);
  assert.deepEqual(ranked.skillIds,row.skills);
  assert.equal(ranked.skill,row.focus);assert.equal(ranked.deity,row.deity);
  ctx.pendingWeapons[key]="999999";
  const invalid=flowWeapons(ctx,hero,"sniper","clear",base);
  assert.equal(invalid.choice,null);assert.equal(invalid.invalidChoice,"999999");
});


test("v2.18 balance changes mark exactly six prior PvE rows historical, without treating PvP Blizzard as a PvE change",()=>{
  const all={...data,...globalThis.RO_VERIFIED_ALTERNATIVES,...globalThis.RO_KNIGHT_VARIANTS};
  const marked=Object.keys(all).filter(key=>all[key].balanceRevision).sort();
  assert.deepEqual(marked,["champion/boss","champion/boss/investigate","high_priest/boss","high_priest/clear","high_priest/raid/abbey_03","high_priest/raid/abyss_03"]);
  for(const key of marked){
    const row=all[key];
    assert.equal(row.balanceRevision.version,"2.18.0",key);
    assert.deepEqual(row.balanceRevision.skills,row.skills.filter(id=>["asura_strike","magnus_exorcismus"].includes(id)),key);
    assert.match(row.summary,/改版前歷史成績.*重新實戰驗證/,key);
    assert.ok(row.metrics.runs>0,key+" preserves historical measurements");
  }
});
