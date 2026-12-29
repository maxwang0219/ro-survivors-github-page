import test from "node:test";
import assert from "node:assert/strict";
import {planDynamicStats} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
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
const job={id:"mage",primaryStats:["int"],secondaryStats:["agi"],modes:{raid:{},clear:{},boss:{},hybrid:{}}};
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
