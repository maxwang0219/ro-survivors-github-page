import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {LOADOUT_JOBS} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js";
import {alignFocusJewels,focusJewelsForSlot,recommendedJewelsForSlot,reconcileFocusSockets,raidVariant,stageBuild} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
const {jobs:recipes,revision}=JSON.parse(fs.readFileSync(new URL("../scripts/upstream-gem-recipes.json",import.meta.url),"utf8"));
const customIds=["tornado_kick","heel_drop","shuriken","kunai","huuma","lightning_strike","triple_action","spread_attack","desperado","tracking"];
const cat=(id,unlocked=true)=>{
 const native={lookup:k=>recipes[id]?.[k],canUse:()=>unlocked,canCraft:(_,g)=>unlocked&&!!recipes[id]?.[g.what]&&(g.color==="r"?recipes[id][g.what].dmg:recipes[id][g.what].utils.includes(g.util))};
 return {official:native,lookup:k=>native.lookup(k)||customIds.includes(k)&&{dmg:true,utils:["haste","area"]}};
};
const allSlots=["weapon","shield","acc1","acc2"];
test("all 70 guide/stage/dual profiles have two correctly targeted gems in every occupied slot",()=>{
 assert.match(revision,/^[a-f0-9]{40}$/);let profiles=0,holes=0;
 for(const original of LOADOUT_JOBS)for(const [mode,stage] of [["clear","ice_dun03"],["boss","world_boss"],["raid","abyss_03"],["raid","abbey_03"]])for(const dual of original.id==="assassin_cross"&&mode==="raid"?[false,true]:[false]){
  const j=stageBuild(dual?raidVariant(original,1):original,mode,stage),spec=j.modes[mode],catalog=cat(j.id);
  const aligned=alignFocusJewels({skillJewels:catalog},null,spec,mode);
  for(const [slot,ids] of Object.entries(spec.gear)){
   if(!ids.length||slot==="shield"&&spec.twoHand)continue;
   const pair=recommendedJewelsForSlot(aligned,mode,slot,catalog);
   assert.equal(pair.length,2,j.id+"/"+mode+"/"+slot);holes+=2;
   if(allSlots.includes(slot)){
    const red=["weapon","shield"].includes(slot),r=recipes[j.id][aligned.skill];
    for(const gem of pair){
     if(!r||(red?!r.dmg:!r.utils.length)){assert.ok(gem.startsWith("g.")&&aligned.primaryStats.includes(gem.split(".")[1]));continue}
     const [color,skill,util]=gem.split(".");assert.equal(color,red?"r":"y");assert.equal(skill,aligned.skill);
     if(!red)assert.ok(r.utils.includes(util));
    }
   }else if(slot.startsWith("head"))assert.ok(pair.every(x=>x.startsWith("o.")));
   else assert.ok(pair.every(x=>x.startsWith("b.")));
  }
  profiles++;
 }
 assert.equal(profiles,70);assert.equal(holes,1360);
});
test("a new focus replaces stale red/yellow advice, not a fallback affix",()=>{
 const spec=LOADOUT_JOBS.find(j=>j.id==="creator").modes.clear;
 const a=alignFocusJewels({skillJewels:cat("creator")},null,{...spec,gearSkill:"acid_terror",testedJewels:{weapon:["r.acid_terror.4","r.acid_terror.4"]}},"clear");
 assert.deepEqual(a.testedJewels.weapon,Array(2).fill("r.advanced_acid_bomb.4"));
 assert.deepEqual(recommendedJewelsForSlot(a,"clear","weapon",cat("creator"),"acid_terror"),a.testedJewels.weapon);
 assert.equal(a.testedJewels.acc1[0],"y.advanced_acid_bomb.haste.4");
});
test("custom-only gems are kept usable manually but the unavailable recipe falls back to the actual attack stat",()=>{
 const ninja=LOADOUT_JOBS.find(j=>j.id==="ninja").modes.boss;
 const s={...ninja,skill:"lightning_strike",skillIds:["lightning_strike"]};
 const ctx={skillJewels:cat("ninja"),skillRegistry:{lightning_strike:{tags:["magic","area"]}}};
 assert.deepEqual(alignFocusJewels(ctx,{},s,"boss").testedJewels.weapon,["g.int.4","g.int.4"]);
 const ac=LOADOUT_JOBS.find(j=>j.id==="assassin_cross").modes.boss;
 const fall=alignFocusJewels({skillJewels:cat("assassin_cross",false)}, {},ac,"boss");
 assert.deepEqual(fall.testedJewels.weapon,["g.dex.4","g.int.4"]);
});
test("correct grade-compatible gems survive; swapped gems and custom entries return to stock exactly once",()=>{
 const s={skill:"venom_knife",skillIds:["venom_knife"],primaryStats:["str"],gear:{weapon:[1],shield:[1],acc1:[2],acc2:[2]}};
 const catalog=cat("assassin_cross"),ctx={skillJewels:catalog,jewelHoles:()=>2,parseJewel:k=>!!k},
 h={equipped:{weapon:"w",shield:"s",acc1:"a",acc2:"b"},inventory:[
  {uid:"w",jewels:["r.bash.4","r.venom_knife.3"]},
  {uid:"s",jewels:["r.venom_knife.4","r.venom_knife.4"]},
  {uid:"a",jewels:["y.huuma.haste.4","y.venom_knife.haste.4"]},
  {uid:"b",jewels:["y.venom_knife.haste.4","y.venom_knife.haste.4"]}]};
 const stock={"r.venom_knife.4":1,"y.venom_knife.haste.4":1},take=k=>stock[k]>0?(stock[k]--,k):null;
 const a=alignFocusJewels(ctx,null,s,"clear"),res=reconcileFocusSockets(ctx,h,a,"clear",stock,take);
 assert.equal(res.changed,2);assert.deepEqual(res.missing,[]);assert.deepEqual(h.inventory[0].jewels,["r.venom_knife.4","r.venom_knife.3"]);
 assert.equal(stock["r.bash.4"],1);assert.equal(stock["y.huuma.haste.4"],1);
 const live={equipped:{weapon:"w"},inventory:[{uid:"w",jewels:["r.bash.4","r.bash.4"]}]},draft=structuredClone(live);
 const result=reconcileFocusSockets(ctx,draft,a,"clear",{},()=>null);
 assert.equal(result.missing.length,2);assert.deepEqual(live.inventory[0].jewels,["r.bash.4","r.bash.4"]);
});
