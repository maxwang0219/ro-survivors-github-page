import test from "node:test";
import assert from "node:assert/strict";
import {compareFlowMainStats,compareFlowRefine,waveAttributes} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
import "../ro-survivors-frontend-2026-12-02/standalone-verified-loadouts.js";
const rows={...globalThis.RO_VERIFIED_LOADOUTS,...globalThis.RO_VERIFIED_ALTERNATIVES,...globalThis.RO_KNIGHT_VARIANTS};
const attrs=["str","agi","vit","int","dex","luk"];
let n=0;
for(const [id,row] of Object.entries(rows))for(const [slot,gear] of Object.entries(row.gear)){
 const wrong=attrs.filter(x=>!row.primary.includes(x)).slice(0,2),correct=[...row.primary,...row.secondary].slice(0,2);
 const make=stat=>({itemId:gear.id,refine:10,tier:4,quality:5,affixes:[...stat.map(stat=>({stat,value:4})),{stat:"cd",value:.04},{stat:"skill",skill:gear.affix,value:.2}]});
 test(id+"/"+slot+" eligible actual primary ranks ahead of worn off-main",()=>{assert(compareFlowMainStats(make(wrong),make(correct),{primaryStats:row.primary})>0);assert.equal(compareFlowMainStats(make(correct),make(correct),{primaryStats:row.primary}),0)});
 n++;
}
test("hybrid coverage, kick max, Martyr HP and physical Acid Terror use actual family",()=>{
 const item=(rolls)=>({affixes:rolls.map(([stat,value])=>({stat,value}))});
 assert(compareFlowMainStats(item([["dex",8]]),item([["dex",4],["int",4]]),{primaryStats:["dex","int"],wavePower:"powerHybrid"})>0);
 assert(compareFlowMainStats(item([["str",4],["int",4]]),item([["str",8]]),{primaryStats:["str","int"],wavePower:"powerKick"})>0);
 const ctx={skillRegistry:{acid_terror:{tags:["physical","melee"]},advanced_martyr:{tags:["physical"]}}};
 assert.deepEqual(waveAttributes(ctx,"creator","raid",{skill:"acid_terror",primaryStats:["int"],skillIds:["acid_terror"],secondaryStats:[]}).primaryStats,["str"]);
 assert.deepEqual(waveAttributes(ctx,"paladin","boss",{skill:"advanced_martyr",primaryStats:["str"],skillIds:["advanced_martyr"],secondaryStats:[]}).primaryStats,["vit"]);
});
test("verified full matrix covers 89 profiles and every gear slot including all weapon/offhand rows",()=>{assert.equal(Object.keys(rows).length,89);assert(n>800);assert(Object.values(rows).every(row=>row.gear.weapon))});
test("a lower-refined correct main does not blindly displace an existing +10 until native preparation",()=>{
 const old={refine:10,affixes:[{stat:"int",value:4}]},next={refine:8,affixes:[{stat:"str",value:4}]},spec={primaryStats:["str"]};
 assert(compareFlowMainStats(next,old,spec)<0);assert(compareFlowRefine(next,old)>0);
 assert.equal(compareFlowRefine({...next,refine:10},old),0);
});
