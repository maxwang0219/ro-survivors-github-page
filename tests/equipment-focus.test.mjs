import test from "node:test";
import assert from "node:assert/strict";
import {equipmentFocusValue,reviewManagedEquipment,scoringProfile} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
const stats={maxHp:1000,armor:10,regen:1,flee:.05,damageReduction:.3,critChance:.3,critMult:2,haste:1,damageMult:1,areaMult:1,speedMult:1,powerMelee:100,powerMagic:100,powerRanged:100,powerHybrid:100,ext:{}};
const skills={bash:{tags:["physical","melee"],type:"attack"},storm_gust:{tags:["magic","area"],type:"attack"}};
const specFor=k=>({skill:k,deity:k,skillIds:[k],gear:{head_low:[1]},gearSkill:k,slotAffixes:{head_low:[k]}});
const p=scoringProfile("clear");
test("equipment score follows actual focus damage family rather than class or gear affix",()=>{
  const ctx={skillRegistry:skills};
  const physical=specFor("bash"),magic=specFor("storm_gust");
  const base=equipmentFocusValue(ctx,stats,physical,"clear",p,"lord_knight");
  assert.equal(equipmentFocusValue(ctx,{...stats,powerMagic:200},physical,"clear",p,"lord_knight").value,base.value);
  assert.ok(equipmentFocusValue(ctx,{...stats,powerMelee:120},physical,"clear",p,"lord_knight").value>base.value);
  assert.ok(equipmentFocusValue(ctx,{...stats,powerMagic:120},magic,"clear",p,"high_wizard").value>equipmentFocusValue(ctx,stats,magic,"clear",p,"high_wizard").value);
});
function fixture(lock=false){
 const item=(uid,itemId,filled=false)=>({uid,itemId,tier:4,quality:5,refine:10,cards:[filled?1:null,filled?2:null],jewels:[filled?"o.crit.4":null,filled?"o.cd.4":null],affixes:[{stat:"cd",value:.04},{stat:"skill",skill:"bash",value:.2}]});
 const h={id:"demo",job:"knight",equipped:{head_low:"old"},inventory:[{...item("old",1,true),locked:lock},item("good",2),item("bad",3),item("illegal",4)]};
 const ctx={skillRegistry:skills,itemsRegistry:Object.fromEntries([1,2,3,4].map(id=>[id,{id,slot:"head_low"}])),equipmentCatalog:()=>[1,2,3],
  stats:h=>({...stats,powerMelee:h.equipped.head_low==="bad"?300:h.equipped.head_low==="good"?120:100,maxHp:h.equipped.head_low==="bad"?900:1000}),
  gearRules:{pool:()=>["bash"]},flowSkills:()=>new Map([["bash",{deity:true}]]),equipItem:(h,uid,slot)=>(h.equipped[slot]=uid,true),unequipHolder:()=>false,
  storage:{getItem:()=>null},canUseWeapon:()=>true};
 return {h,ctx};
}
test("all-slot gear review compares owned alternatives, transfers sockets and protects survival",()=>{
 const {h,ctx}=fixture();
 const before=JSON.stringify(h.inventory.map(x=>x.uid));
 assert.match(reviewManagedEquipment(ctx,h,"lord_knight","clear",specFor("bash"),p,null),/頭下/);
 assert.equal(h.equipped.head_low,"good");
 assert.equal(JSON.stringify(h.inventory.map(x=>x.uid)),before);
 assert.deepEqual(h.inventory.find(x=>x.uid==="good").cards,[1,2]);
 assert.deepEqual(h.inventory.find(x=>x.uid==="old").cards,[null,null]);
 assert.deepEqual(h.inventory.find(x=>x.uid==="good").jewels,["o.crit.4","o.cd.4"]);
});
test("explicitly locked or mismatched deity loadout remains untouched",()=>{
 const {h,ctx}=fixture(true),before=JSON.stringify(h);
 assert.equal(reviewManagedEquipment(ctx,h,"lord_knight","clear",specFor("bash"),p,null),"");
 assert.equal(JSON.stringify(h),before);
 const f=fixture();const s={...specFor("bash"),deity:"storm_gust"};
 assert.equal(reviewManagedEquipment(f.ctx,f.h,"lord_knight","clear",s,p,null),"");
});

test("automatic gear socket transfer respects every donor and recipient lock",()=>{
 for(const lock of ["locked","cardLocked","jewelLocked","socketLocked"])for(const uid of ["old","good"]){
  const {h,ctx}=fixture();h.inventory.find(x=>x.uid===uid)[lock]=true;const before=structuredClone(h);
  assert.equal(reviewManagedEquipment(ctx,h,"lord_knight","clear",specFor("bash"),p,null),"",uid+" "+lock);
  assert.deepEqual(h,before,uid+" "+lock+" preserves all gear, cards and jewels");
 }
});
test("automatic gear socket transfer excludes owner, native reservation and foreign-holder UIDs",()=>{
 for(const uid of ["old","good"])for(const kind of ["owner","reservation"]){
  const {h,ctx}=fixture();if(kind==="owner")h.inventory.find(x=>x.uid===uid).owner="other-character";else ctx.bagBlocked=()=>new Set([uid]);
  const before=structuredClone(h);assert.equal(reviewManagedEquipment(ctx,h,"lord_knight","clear",specFor("bash"),p,null),"");assert.deepEqual(h,before,kind+" "+uid);
 }
 for(const fail of [()=>null,()=>{throw new Error("reservation unavailable")}]){
  const {h,ctx}=fixture();ctx.bagBlocked=fail;const before=structuredClone(h);assert.equal(reviewManagedEquipment(ctx,h,"lord_knight","clear",specFor("bash"),p,null),"");assert.deepEqual(h,before);
 }
 const foreign=fixture();foreign.ctx.unequipHolder=(_,uid)=>uid==="good";const before=structuredClone(foreign.h);assert.equal(reviewManagedEquipment(foreign.ctx,foreign.h,"lord_knight","clear",specFor("bash"),p,null),"");assert.deepEqual(foreign.h,before);
 const own=fixture();own.h.inventory.find(x=>x.uid==="good").owner=own.h.id;own.ctx.bagBlocked=()=>new Set();assert.notEqual(reviewManagedEquipment(own.ctx,own.h,"lord_knight","clear",specFor("bash"),p,null),"");assert.equal(own.h.equipped.head_low,"good");
});
