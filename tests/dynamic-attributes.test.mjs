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
 assert.equal(spec.skill,"venom_knife");
 assert.equal(spec.deity,spec.skill);
 assert.deepEqual(spec.skillIds,["venom_knife","advanced_deadly_poison","enchant_poison","cloaking","hiding"]);
 const config={...ctx,session:{plan:{skills:base.modes.raid.skillIds}},skillRegistry:{advanced_soul_rend:{tags:["hybrid"]}},
   stats:h=>({...ctx.stats(h),powerHybrid:1000+h.stats.int*10})};
 const h={...hero,level:90,stats:{str:12,agi:49,vit:34,int:66,dex:77,luk:21}};
 const a=planDynamicStats(config,h,dual,"raid");
 assert.equal(a.power,"powerMelee");
 assert.equal(a.result.stats.dex,1);assert.ok(a.sec.includes("int"));
 const back=raidVariant(dual,0);
 assert.deepEqual(back.trees.raid.specs,[0,1]);
 assert.equal(back.modes.raid.skill,"advanced_create_poison");
 assert.equal(planDynamicStats(config,h,back,"raid").power,"powerRanged");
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
test("Lv90 poison field uses ranged DEX and invested INT, explicit limits still work",()=>{
 const entry=LOADOUT_JOBS.find(j=>j.id==="assassin_cross");
 const old={str:12,agi:49,vit:34,int:66,dex:77,luk:21};
 const config={...ctx,skillRegistry:{[entry.modes.raid.skill]:{tags:["hybrid","area"]}},stats:h=>({...ctx.stats(h),powerHybrid:1+100*h.stats.int+100*h.stats.dex})};
 const h={...hero,level:90,stats:old};
 for(const manual of [false,true]){
   const locks=manual?{int:{kind:"fixed",value:8},dex:{kind:"min",value:9}}:{};
   const {result:{stats:s}}=planDynamicStats(config,h,entry,"raid",locks);
   if(manual)assert.equal(s.int,8);assert.ok(s.dex>=Math.max(s.vit,s.agi,s.luk));assert.equal(s.str,1);
 }
 assert.equal(h.stats.int,66);
});
test("all 51 automatic allocations stay within the declared attributes, even with old points",()=>{
 let count=0;
 for(const j of LOADOUT_JOBS)for(const [mode,spec] of Object.entries(j.modes)){
   const h={...hero,level:90,stats:{str:12,agi:49,vit:34,int:66,dex:77,luk:21}};
   const {result:{stats:s},remaining}=planDynamicStats(ctx,h,j,mode);
   const actual=waveAttributes(ctx,j.id,mode,spec);const p=actual.primaryStats,r=actual.secondaryStats;
   assert.ok(Math.max(...p.map(k=>s[k]))>=Math.max(...r.map(k=>s[k])));
   for(const k of Object.keys(s))if(!p.includes(k)&&!r.includes(k))assert.equal(s[k],1,j.id+" "+mode+" "+k);
   assert.ok(remaining>=0);count++;
 }
 assert.equal(count,51);
});
// The published guide previously carried old Acid Terror STR examples even
// though Acid Demonstration was the default focus and prayer.
import {readFileSync} from "node:fs";
import {waveAttributes,rankedFlow} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
const creator=LOADOUT_JOBS.find(j=>j.id==="creator");
const creatorTags={call_homunculus:{tags:["orbit","melee","physical"]},advanced_acid_bomb:{tags:["hybrid","area","ground"]},advanced_cultivation:{tags:["magic","area"]},acid_terror:{tags:["physical","melee"]}};
const mainStat=v=>v<=50?v:50+20*(Math.sqrt(1+(v-50)/10)-1);
// Use the upstream ranged ATK + MATK relationship; other derived values are
// deliberately fixtures, so this is a stat/skill-path test, not a DPS claim.
const creatorContext={...ctx,skillRegistry:creatorTags,stats:h=>({...ctx.stats(h),
  powerHybrid:100+mainStat(h.stats.str)+3*mainStat(h.stats.dex)+3*mainStat(h.stats.int)})};
test("Creator clear guide, examples, NPC and green jewels agree on hybrid DEX/INT",()=>{
 const html=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/builds.html",import.meta.url),"utf8");
 const raw=JSON.parse(html.match(/const JOBS = (\[.*?\]);/)[1]).find(j=>j.id==="creator").clear;
 const spec=creator.modes.clear;
 assert.equal(spec.skill,"advanced_acid_bomb");assert.equal(spec.deity,spec.skill);
 assert.deepEqual(spec.primaryStats,["dex","int"]);assert.deepEqual(spec.secondaryStats,["agi","vit"]);
 assert.deepEqual(spec.waveGreen,["dex","int"]);assert.deepEqual(raw.stats.green,spec.waveGreen);
 for(const level of [70,99]){
  const v=raw.stats.example["lv"+level];
  assert.equal(left(level,v),0);assert.equal(v.str,1);assert.equal(v.luk,1);
  assert.ok(Math.min(v.int,v.dex)>Math.max(v.agi,v.vit));
  const prior=level===70?{str:80,agi:45,vit:36,int:1,dex:1,luk:1}:{str:99,agi:74,vit:60,int:2,dex:2,luk:1};
  assert.ok(creatorContext.stats({stats:v}).powerHybrid>creatorContext.stats({stats:prior}).powerHybrid);
 }
});
test("Creator measured default and every legacy AI choice bind current focus/prayer to appropriate damage family",()=>{
 const spec=creator.modes.clear,reference=globalThis.RO_VERIFIED_LOADOUTS["creator/clear"];
 const choices=new Map([...new Set([...spec.skillIds,...reference.skills,...Object.keys(creatorTags)])].map(id=>[id,{deity:true}]));
 const c={...hero,job:"alchemist",advancedJob:"creator"};
 const base={...creatorContext,flowSkills:()=>choices,gearRules:{},skillChoices:{}};
 const measured={...spec,gear:Object.fromEntries(Object.entries(reference.gear).map(([slot,g])=>[slot,[g.id]])),twoHand:!reference.gear.shield,verifiedGear:reference.gear};
 const primary=rankedFlow(base,c,creator,"clear",measured,true);
 assert.equal(primary.skill,"acid_terror");assert.equal(primary.deity,primary.skill);
 assert.deepEqual(primary.skillIds,reference.skills);
 assert.deepEqual(primary.primaryStats,["str"]);
 const legacy=rankedFlow({...base,legacyRanking:true},c,creator,"clear",spec,true);
 assert.equal(legacy.skill,"advanced_acid_bomb");assert.equal(legacy.alternatives.length,3);
 for(let i=0;i<3;i++){
   const selected=rankedFlow({...base,skillChoices:{"creator/clear":"ai"+(i+1)}},c,creator,"clear",spec,true);
   assert.equal(selected.skill,legacy.alternatives[i]);assert.equal(selected.deity,selected.skill);
   const a=waveAttributes(base,"creator","clear",selected);
   assert.deepEqual(a.primaryStats,selected.skill==="advanced_acid_bomb"?["dex","int"]:selected.skill==="advanced_cultivation"?["int"]:["str"]);
 }
});
test("Creator Acid Demonstration never retains STR99, even before registry loads; manual locks remain respected",()=>{
 const stale={...creator.modes.clear,primaryStats:["str"],secondaryStats:["str","agi","vit","dex","int"],waveGreen:["str"]};
 const j={...creator,modes:{...creator.modes,clear:stale}};
 const before={...hero,level:99,stats:{str:99,agi:74,vit:60,int:2,dex:2,luk:1}};
 const backup=structuredClone(before);
 for(const skillRegistry of [creatorTags,{},undefined]){
   const config={...creatorContext,skillRegistry};
   const a=planDynamicStats(config,before,j,"clear");
   assert.equal(a.power,"powerHybrid");
   assert.deepEqual(a.pri,["dex","int"]);
   assert.equal(a.result.stats.str,1);assert.equal(a.result.stats.luk,1);
   assert.ok(a.result.stats.int>10&&a.result.stats.dex>10);assert.ok(a.remaining>=0);
   assert.ok(a.result.power>a.origin.power);
   const locked=planDynamicStats(config,before,j,"clear",{str:{kind:"fixed",value:12},vit:{kind:"min",value:40}});
   assert.equal(locked.result.stats.str,12);assert.ok(locked.result.stats.vit>=40);
 }
 assert.deepEqual(before,backup);
});

import {adjustTrainingSockets,syncTraining} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
test("Leiji saves a Creator stat-only review and respects later manual stats and opt-in",()=>{
 const spec=creator.modes.clear;
 const old={str:99,agi:74,vit:60,int:2,dex:2,luk:1};
 const h={...hero,id:"creator-review",job:"alchemist",advancedJob:"creator",level:99,jobLevel:99,
   inventory:[],equipped:{},cards:{},talents:{},stats:{...old}};
 const key="leiji.loadout.v1."+h.id;
 const rows=Array.from({length:3},()=>({auto:true,job:"creator",mode:"clear",stage:"prt_castle",cardDifficulty:"普通",squad:1,deaths:0,win:true}));
 const store=new Map([["ro.custom.tools.v1.combat."+h.id,JSON.stringify(rows)]]);
 const st={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
 const previous=globalThis.localStorage;globalThis.localStorage=st;
 let saves=0;
 const base={...creatorContext,storage:st,readAccount:()=>({jewels:{}}),jewelHoles:()=>0,
   saveCharacterWithStash:()=>{saves++},stats:c=>({...creatorContext.stats(c),areaMult:1,speedMult:1,flee:0,ext:{}})};
 const rec={jobId:"creator",mode:"clear",gearSkill:spec.gearSkill,skills:spec.skillIds,skill:spec.skill,deity:spec.deity};
 try {
   // No opt-in: never modify the player.
   st.setItem(key,JSON.stringify(rec));
   assert.equal(adjustTrainingSockets(base,h,"prt_castle",{}),false);assert.deepEqual(h.stats,old);assert.equal(saves,0);
   // The old marker may match; the revision must still permit exactly one review.
   const oldMark=JSON.stringify([JSON.stringify(["prt_castle","普通",1]),99,spec.skill,null,"攻擊",null,false]);
   st.setItem(key,JSON.stringify({...rec,autoStats:{limits:{},last:old,mark:oldMark}}));
   const planKey="leiji.plan.v1."+h.id;
   st.setItem(planKey,JSON.stringify({runs:50,stage:"prt_castle",profiles:{prt_castle:{runs:50}}}));
   syncTraining(st,h.id,{skills:spec.skillIds,focus:spec.skill,deity:spec.deity,strategy:"crowd"});
   const plan=JSON.parse(st.getItem(planKey));
   assert.equal(plan.runs,50);assert.equal(plan.profiles.prt_castle.runs,50);
   assert.equal(plan.focus,"advanced_acid_bomb");assert.equal(plan.deity,plan.focus);assert.deepEqual(plan.skills,spec.skillIds);
   const session={plan};
   const ai={...base,session,flowSkills:()=>new Map(spec.skillIds.map(k=>[k,{deity:true}]))};
   assert.equal(adjustTrainingSockets(ai,h,"prt_castle",{}),true);
   assert.equal(session.plan.focus,"advanced_acid_bomb");assert.equal(session.plan.deity,session.plan.focus);
   assert.equal(h.stats.str,1);assert.ok(h.stats.int>10&&h.stats.dex>10);assert.equal(saves,1);
   const saved=JSON.parse(st.getItem(key));assert.deepEqual(saved.autoStats.last,h.stats);assert.match(saved.autoStats.mark,/creator-hybrid-v1/);
   assert.equal(adjustTrainingSockets(base,h,"prt_castle",{}),false);assert.equal(saves,1);
   // A later manual edit must not be overwritten, including an old auto marker.
   h.stats={...old,str:98};st.setItem(key,JSON.stringify({...rec,autoStats:{limits:{},last:old,mark:oldMark}}));
   assert.equal(adjustTrainingSockets(base,h,"prt_castle",{}),false);assert.equal(h.stats.str,98);assert.equal(saves,1);
 } finally {if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
