import test from "node:test";
import assert from "node:assert/strict";
import {compareFlowMainStats,compareFlowRefine,waveAttributes,npcPrimaryOrder,cachedNpcPrimaryOrder,compareFlowSecondaryStats} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
import "../ro-survivors-frontend-2026-12-02/standalone-verified-loadouts.js";
const rows={...globalThis.RO_VERIFIED_LOADOUTS,...globalThis.RO_VERIFIED_ALTERNATIVES,...globalThis.RO_KNIGHT_VARIANTS};
const attrs=["str","agi","vit","int","dex","luk"];
let n=0;
for(const [id,row] of Object.entries(rows))for(const [slot,gear] of Object.entries(row.gear)){
 const wrong=attrs.filter(x=>!row.primary.includes(x)).slice(0,2),correct=[...row.primary,...row.secondary].slice(0,2);
 const make=stat=>({itemId:gear.id,refine:10,tier:4,quality:5,affixes:[...stat.map(stat=>({stat,value:4})),{stat:"cd",value:.04},{stat:"skill",skill:gear.affix,value:.2}]});
 test(id+"/"+slot+" eligible actual primary ranks ahead of worn off-main",()=>{assert(compareFlowMainStats(make(wrong),make(correct),{primaryStats:row.primary})>0);assert.equal(compareFlowMainStats(make(correct),make(correct),{primaryStats:row.primary}),0)});
 test(id+"/"+slot+" owner preparation prioritizes correct +0 vs wrong +10 and keeps equivalent correct +10",()=>{const ctx={isOwner:true,preparePrimaryItem:()=>({ok:true})},a=make(wrong),b={...make(correct),refine:0},c=make(correct),spec={primaryStats:row.primary};assert(npcPrimaryOrder(ctx,b,a,spec)<0);assert(npcPrimaryOrder(ctx,c,b,spec)<0);assert(npcPrimaryOrder({},b,a,spec)>0)});n++;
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

test("explicit NPC order: main, secondary, exact refine, native GS with fixed legal candidates",()=>{
 const ctx={isOwner:true,preparePrimaryItem:()=>({ok:true}),itemGearScore:(_,i)=>i.gs},spec={primaryStats:["str"],secondaryStats:["agi","vit","str"]};
 const item=(refine,gs,rolls)=>({refine,gs,affixes:rolls.map(([stat,value])=>({stat,value}))});
 const main=item(0,1,[["str",4]]),wrong=item(10,999,[["vit",8],["int",4]]),secondary=item(0,1,[["str",4],["agi",4]]);
 assert(npcPrimaryOrder(ctx,main,wrong,spec,{})<0);assert(compareFlowSecondaryStats(secondary,main,spec)<0);
 assert(npcPrimaryOrder(ctx,secondary,{...main,refine:10,gs:999},spec,{})<0);assert(npcPrimaryOrder(ctx,{...secondary,refine:8,gs:1},{...secondary,refine:7,gs:999},spec,{})<0);assert(npcPrimaryOrder(ctx,{...secondary,refine:8,gs:999},{...secondary,refine:8,gs:1},spec,{})<0);
});

test("large NPC inventory: cached native GS preserves order and is computed once per candidate per pass",()=>{
 const spec={primaryStats:["str"],secondaryStats:["agi","vit"]},hero={id:"fixture"};
 const items=Array.from({length:1200},(_,i)=>({uid:"item"+i,refine:i%11,gs:(i*137)%103,affixes:[{stat:i%3?"str":"int",value:4},{stat:i%2?"agi":"vit",value:4}]}));
 let calls=0;
 const ctx={isOwner:true,preparePrimaryItem:()=>({ok:true}),itemGearScore:(h,i)=>{assert.equal(h,hero);calls++;return i.gs}};
 const expected=[...items].sort((a,b)=>npcPrimaryOrder(ctx,a,b,spec,hero)).map(x=>x.uid);
 assert(calls>items.length);calls=0;
 const rank=cachedNpcPrimaryOrder(ctx,hero);
 assert.deepEqual([...items].sort((a,b)=>rank(a,b,spec)).map(x=>x.uid),expected);
 assert(calls<=items.length);
 const item=items[1],other={...item,gs:item.gs+1};
 assert(rank(other,item,spec)<0);item.gs=other.gs+1;
 assert(cachedNpcPrimaryOrder(ctx,hero)(other,item,spec)>0);
});
