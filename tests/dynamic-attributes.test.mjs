import test from "node:test";
import assert from "node:assert/strict";
import {planDynamicStats,raidVariant} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
test("Assassin Cross raid swaps both trees, focus, prayer and stat scoring with the weapon",()=>{
 const base=LOADOUT_JOBS.find(j=>j.id==="assassin_cross");
 const dual=raidVariant(base,1);
 assert.deepEqual(dual.trees.raid.specs,[1,2]);
 assert.equal(dual.trees.raid,base.raidDual.tree);
 assert.equal(dual.trees.raid_first,base.trees.clear_first);
 const spec=dual.modes.raid;
 assert.equal(spec.skill,"advanced_create_poison");
 assert.equal(spec.deity,spec.skill);
 assert.deepEqual(spec.skillIds,["advanced_create_poison","venom_knife","advanced_deadly_poison","enchant_poison","cloaking"]);
 const config={...ctx,session:{plan:{skills:base.modes.raid.skillIds}},skillRegistry:{advanced_soul_rend:{tags:["hybrid"]}},
   stats:h=>({...ctx.stats(h),powerHybrid:1000+h.stats.int*10})};
 const h={...hero,level:90,stats:{str:12,agi:49,vit:34,int:66,dex:77,luk:21}};
 const a=planDynamicStats(config,h,dual,"raid");
 assert.equal(a.power,"powerMelee");
 assert.equal(a.result.stats.int,1);assert.equal(a.result.stats.dex,1);
 const back=raidVariant(dual,0);
 assert.deepEqual(back.trees.raid.specs,[0,1]);
 assert.equal(back.modes.raid.skill,"advanced_create_poison");
 assert.equal(planDynamicStats(config,h,back,"raid").power,"powerMelee");
});
const empty=()=>({str:1,agi:1,vit:1,int:1,dex:1,luk:1});
const cost=n=>Array.from({length:n-1},(_,i)=>2+Math.floor(i/10)).reduce((a,b)=>a+b,0);
const left=(level,v)=>48+Array.from({length:level-1},(_,i)=>3+Math.floor((i+1)/5)).reduce((a,b)=>a+b,0)
  -Object.values(v).reduce((a,b)=>a+cost(b),0);
const rules={empty,min:1,max:99,left,can:(level,v,k)=>v[k]<99&&left(level,{...v,[k]:v[k]+1})>=0,
  cooldown:h=>1/(1+Math.max(0,h)),cast:(k,s)=>Math.max(0,1-s.dex/(k==="single"?100:150))};
const ctx={statRules:rules,scoringParty:{},stats:({stats:v,pet})=>({
  powerMagic:100+v.int*3,powerMelee:100+v.str*3,powerRanged:100+v.dex*3,
  haste:v.agi*.005,damageReduction:.2,maxHp:1000+v.vit*25,armor:15,dex:v.dex,
  critChance:(pet==="crit"?1:.05)+v.luk/100,critMult:1.8,damageMult:1
})};
const job={id:"mage",primaryStats:["int"],secondaryStats:["agi","vit"],modes:{raid:{},clear:{},boss:{},hybrid:{}}};
const hero={level:99,stats:empty(),equipped:{weapon:"owned"},pet:"crit"};
test("base points respect per-level budgets, locks and effective caps without touching the original",()=>{
 const old=structuredClone(hero);
 for(const level of [1,50,70,80,90,99])for(const mode of Object.keys(job.modes)){
  const {result,remaining}=planDynamicStats(ctx,{...hero,level},job,mode,{vit:{kind:"min",value:4},str:{kind:"fixed",value:2}});
  assert.equal(remaining,left(level,result.stats));
  assert.ok(remaining>=0 && result.stats.vit>=4 && Object.values(result.stats).every(n=>n>=1&&n<=99));
  assert.equal(result.stats.str,2);assert.equal(result.crit,1);
 }
 assert.deepEqual(hero,old);
});
test("over-budget and invalid locks are refused before applying; fixed builds may retain points",()=>{
 for(const value of [0,1.5,NaN,100,99])assert.throws(()=>planDynamicStats(ctx,{...hero,level:1},job,"clear",{str:{kind:"min",value}}));
 const locks=Object.fromEntries(Object.keys(hero.stats).map(k=>[k,{kind:"fixed",value:1}]));
 const p=planDynamicStats(ctx,hero,job,"clear",locks);
 assert.deepEqual(p.result.stats,hero.stats);assert.ok(p.remaining>0);
});
test("offence and raid weights differ and only owned pets can be selected",()=>{
 const boss=planDynamicStats(ctx,hero,job,"boss");
 const raid=planDynamicStats(ctx,hero,job,"raid");
 assert.ok(raid.result.stats.vit>boss.result.stats.vit);
 assert.ok(boss.result.stats.int>boss.result.stats.str);
 const noPets=planDynamicStats({...ctx,applyPet(){throw Error("no mutation")},readPets:()=>({pets:{}}),petCatalog:[]},hero,job,"boss");
 assert.equal(noPets.pet,hero.pet);
});

import {LOADOUT_JOBS} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js";
test("Lv90 hybrid score cannot restore INT/DEX on Assassin Cross, explicit limits still work",()=>{
 const entry=LOADOUT_JOBS.find(j=>j.id==="assassin_cross");
 const old={str:12,agi:49,vit:34,int:66,dex:77,luk:21};
 const config={...ctx,skillRegistry:{[entry.modes.raid.skill]:{tags:["hybrid","area"]}},stats:h=>({...ctx.stats(h),powerHybrid:1+100*h.stats.int+100*h.stats.dex})};
 const h={...hero,level:90,stats:old};
 for(const manual of [false,true]){
   const locks=manual?{int:{kind:"fixed",value:8},dex:{kind:"min",value:9}}:{};
   const {result:{stats:s}}=planDynamicStats(config,h,entry,"raid",locks);
   assert.equal(s.int,manual?8:1);assert.equal(s.dex,manual?9:1);
   assert.ok(s.str>=Math.max(s.vit,s.agi,s.luk));
 }
 assert.equal(h.stats.int,66);
});
test("all 51 automatic allocations stay within the declared attributes, even with old points",()=>{
 let count=0;
 for(const j of LOADOUT_JOBS)for(const [mode,spec] of Object.entries(j.modes)){
   const h={...hero,level:90,stats:{str:12,agi:49,vit:34,int:66,dex:77,luk:21}};
   const {result:{stats:s},remaining}=planDynamicStats(ctx,h,j,mode);
   const p=spec.primaryStats,r=spec.secondaryStats;
   assert.ok(Math.max(...p.map(k=>s[k]))>=Math.max(...r.map(k=>s[k])));
   for(const k of Object.keys(s))if(!p.includes(k)&&!r.includes(k))assert.equal(s[k],1,j.id+" "+mode+" "+k);
   assert.ok(remaining>=0);count++;
 }
 assert.equal(count,51);
});